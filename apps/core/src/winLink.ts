import type { Conn } from "@cubespace/protocol/pipe";
import type {
  AppWindow,
  ItemResult,
  LayoutItem,
  MonitorInfo,
  Slot,
  Snapshot,
  WinInfo,
  WindowCommand,
  WinToCore,
} from "@cubespace/protocol";
import { SELF_EXES, appOf, exeOf } from "./apps";
import { bindWindow } from "./bind";
import { prune } from "./picker";
import type { Store } from "./store";

// 창 프로그램(win-driver) 연결. 창 목록을 상태에 옮기고, 배치가 바뀌면 창을 옮기게 시킨다.
// 창이 닫히거나 상태가 바뀌면 고르기 목록에서도 그 줄을 뺀다(prune).
export function createWinLink(store: Store, log: (m: string) => void = () => {}) {
  let conn: Conn | null = null;
  const launching = new Map<string, Slot>(); // 실행 파일 → 열리면 묶을 큐브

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
          w.status = r.error === "관리자 권한 창" ? "excluded" : "noResponse";
          log(`배치 안 됨 ${r.hwnd}: ${r.error ?? ""}`);
        }
      }
      prune(s, Date.now());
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

  async function attach(c: Conn) {
    conn = c;
    c.onClose(() => {
      if (conn === c) conn = null;
    });
    c.onMessage((raw) => {
      const e = raw as WinToCore;
      if (e.type === "windowOpened") {
        const w = e.payload;
        if (isSelf(w)) return;
        const slot = launching.get(w.exe.toLowerCase());
        launching.delete(w.exe.toLowerCase());
        store.change((s) => {
          if (!s.windows.some((x) => x.id === w.hwnd)) s.windows.push(toWindow(s, w));
          const c = s.cubes.find((x) => x.slot === slot);
          if (c) bindWindow(s, c, w.hwnd);
        });
      }
      if (e.type === "windowClosed")
        store.change((s) => {
          s.windows = s.windows.filter((x) => x.id !== e.payload.hwnd);
          for (const cube of s.cubes) if (cube.window === e.payload.hwnd) cube.window = null;
          prune(s, Date.now());
        });
    });
    try {
      const monitors = await c.request<MonitorInfo[]>("listMonitors", {});
      const list = (await c.request<WinInfo[]>("listWindows", {})).filter((w) => !isSelf(w));
      store.change((s) => {
        s.monitor = { no: s.monitor.no <= monitors.length ? s.monitor.no : 1, count: monitors.length };
        s.windows = list.map((w) => toWindow(s, w));
        // 사라진 창을 맡던 큐브는 빈다
        for (const cube of s.cubes) if (cube.window && !list.some((w) => w.hwnd === cube.window)) cube.window = null;
        prune(s, Date.now());
      });
      applyLayout(store.get());
    } catch (e) {
      log(`창 목록 실패: ${(e as Error).message}`);
    }
  }

  const send = (type: string, payload: unknown) =>
    conn?.request(type, payload).catch((e: Error) => log(`${type} 실패: ${e.message}`));

  return {
    attach,
    command(hwnd: string, cmd: WindowCommand) {
      void send("command", { hwnd, cmd, monitor: store.get().monitor.no });
    },
    launch(app: string, slot: Slot) {
      const exe = exeOf(app);
      launching.set(exe, slot);
      void send("launch", { exe, args: [] });
    },
  };
}
