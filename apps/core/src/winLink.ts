import type { Conn } from "@cubespace/protocol/pipe";
import type {
  AppWindow,
  ItemResult,
  LayoutItem,
  MonitorInfo,
  Snapshot,
  WinInfo,
  WindowId,
  WindowCommand,
  WinToCore,
} from "@cubespace/protocol";
import { SELF_EXES, appOf } from "./apps";
import { notify } from "./notice";
import { prune } from "./picker";
import { relayout, type Store } from "./store";

const POLL_MS = 250;

// 창 프로그램(win-driver) 연결. 창 목록을 상태에 옮기고, 배치가 바뀌면 창을 옮기게 시킨다.
// 창이 닫히거나 상태가 바뀌면 고르기 목록에서도 그 줄을 뺀다(prune).
export function createWinLink(store: Store, log: (m: string) => void = () => {}) {
  let conn: Conn | null = null;
  let latest: WinInfo[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const geoListeners: (() => void)[] = []; // 창 자리 · 앞뒤를 새로 읽을 때마다 부른다(패드 그림)
  const geoChanged = () => geoListeners.forEach((f) => f());

  const toWindow = (s: Snapshot, w: WinInfo): AppWindow => ({
    id: w.hwnd,
    app: appOf(w.exe),
    title: w.title,
    owner: s.cubes.find((c) => c.window === w.hwnd)?.name ?? null,
    status: w.elevated ? "excluded" : w.minimized ? "minimized" : "linked",
    top: w.top,
  });

  const isSelf = (w: WinInfo) => SELF_EXES.includes(w.exe.toLowerCase());

  // 배치 결과를 창 상태로 옮긴다. 관리자 권한 창은 excluded, 그 밖의 실패는 noResponse, 성공하면 noResponse를 푼다
  function applyResults(results: ItemResult[]) {
    store.change((s) => {
      for (const r of results) {
        const w = s.windows.find((x) => x.id === r.hwnd);
        if (!w) continue;
        if (r.ok) {
          if (w.status === "noResponse") w.status = "linked";
        } else {
          const was = w.status;
          w.status = r.error === "관리자 권한 창" ? "excluded" : "noResponse";
          const owner = s.cubes.find((c) => c.name === w.owner);
          if (owner && w.status !== was) notify(s, owner.slot, "cantMove", Date.now());
          if (w.status !== was) relayout(s); // 옮기지 못한 창을 빼고 이번 배치를 마저 맞춘다
          log(`배치 안 됨 ${r.hwnd}: ${r.error ?? ""}`);
        }
      }
      prune(s);
    });
  }

  function applyLayout(s: Snapshot) {
    if (!conn || !s.monitor.count) return;
    const items: LayoutItem[] = s.layout.map((p) => ({ hwnd: p.window, rect: p.rect }));
    conn
      .request<ItemResult[]>("applyLayout", { monitor: s.monitor.no, items })
      .then((results) => applyResults(results))
      .catch((e: Error) => log(`배치 실패: ${e.message}`));
  }

  // 배치나 모니터가 바뀌면 다시 옮긴다
  store.subscribe((s, prev) => {
    if (JSON.stringify(s.layout) !== JSON.stringify(prev.layout) || s.monitor.no !== prev.monitor.no) applyLayout(s);
  });

  // 창 자리 · 앞뒤는 이벤트가 없어 주기로 읽는다. 한 번이 2 ms를 넘으면 주기를 늘려 부담을 줄인다
  function poll(c: Conn, wait = POLL_MS) {
    timer = setTimeout(() => {
      const t0 = performance.now();
      c.request<WinInfo[]>("listWindows", {})
        .then((list) => {
          if (conn !== c) return;
          latest = list.filter((w) => !isSelf(w));
          geoChanged();
          poll(c, performance.now() - t0 > 2 ? Math.min(wait * 2, 1000) : POLL_MS);
        })
        .catch((e: Error) => {
          log(`창 자리 읽기 실패: ${e.message}`);
          if (conn === c) poll(c, wait);
        });
    }, wait);
    timer.unref?.();
  }

  async function attach(c: Conn) {
    clearTimeout(timer);
    conn = c;
    c.onClose(() => {
      if (conn === c) {
        conn = null;
        latest = []; // 죽은 드라이버의 옛 자리를 남기지 않는다
        geoChanged();
        clearTimeout(timer);
      }
    });
    c.onMessage((raw) => {
      const e = raw as WinToCore;
      if (e.type === "windowOpened") {
        const w = e.payload;
        if (isSelf(w)) return;
        store.change((s) => {
          if (!s.windows.some((x) => x.id === w.hwnd)) s.windows.push(toWindow(s, w));
        });
      }
      if (e.type === "windowClosed")
        store.change((s) => {
          s.windows = s.windows.filter((x) => x.id !== e.payload.hwnd);
          for (const cube of s.cubes)
            if (cube.window === e.payload.hwnd) {
              cube.window = null;
              relayout(s); // 맡은 창이 닫히면 묶임이 풀린다
            }
          prune(s);
        });
    });
    try {
      const monitors = await c.request<MonitorInfo[]>("listMonitors", {});
      const list = (await c.request<WinInfo[]>("listWindows", {})).filter((w) => !isSelf(w));
      latest = list;
      store.change((s) => {
        s.monitor = { no: s.monitor.no <= monitors.length ? s.monitor.no : 1, count: monitors.length };
        // 사라진 창을 맡던 큐브는 빈다. 같은 번호를 다른 앱 창이 쓰면(다시 켠 PC) 다른 창이라 역시 푼다
        const before = new Map(s.windows.map((w) => [w.id, w.app]));
        for (const cube of s.cubes) {
          if (!cube.window) continue;
          const w = list.find((x) => x.hwnd === cube.window);
          const was = before.get(cube.window);
          if (w && (was === undefined || was === appOf(w.exe))) continue;
          cube.window = null;
          if (cube.state === "run") cube.state = "idle";
        }
        s.windows = list.map((w) => toWindow(s, w));
        relayout(s); // 창 프로그램이 (다시) 붙으면 시작처럼 배치한다
        prune(s);
      });
      geoChanged(); // 창 목록이 상태에 들어간 뒤에 그려야 중간 그림이 안 나간다
      applyLayout(store.get());
    } catch (e) {
      log(`창 목록 실패: ${(e as Error).message}`);
    }
    if (conn === c) poll(c);
  }

  const send = (type: string, payload: unknown) =>
    conn?.request(type, payload).catch((e: Error) => log(`${type} 실패: ${e.message}`));

  return {
    attach,
    onGeometry: (f: () => void) => void geoListeners.push(f),
    geometry: (): Map<WindowId, { rect: WinInfo["rect"]; z: number; minimized: boolean }> =>
      new Map(latest.map((w) => [w.hwnd, { rect: w.rect, z: w.z, minimized: w.minimized }])),
    command(hwnd: string, cmd: WindowCommand) {
      void send("command", { hwnd, cmd, monitor: store.get().monitor.no });
    },
  };
}
