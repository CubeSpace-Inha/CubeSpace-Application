import type { Conn } from "@cubespace/protocol/pipe";
import {
  cellOf,
  isAiCell,
  type AppWindow,
  type ItemResult,
  type LayoutItem,
  type MonitorInfo,
  type Snapshot,
  type WinInfo,
  type WinIssue,
  type WindowId,
  type WindowCommand,
  type WinToCore,
  WIN_ERR_ACCESS,
  WIN_ERR_NOID,
} from "@cubespace/protocol";
import { SELF_EXES, appOf } from "./apps";
import { createWindowIcons, type ResolveTab } from "./windowIcons";
import { notify } from "./notice";
import { prune } from "./picker";
import type { DiagStore } from "./diag";
import { hasCurrentSplit, relayout, type Store } from "./store";
import { GLOW_MS } from "./glow";
import type { AlertView } from "./display";

const POLL_MS = 250;

// 창 프로그램(win-driver) 연결. 창 목록을 상태에 옮기고, 배치가 바뀌면 창을 옮기게 시킨다.
// 창이 닫히거나 상태가 바뀌면 고르기 목록에서도 그 줄을 뺀다(prune).
export function createWinLink(
  store: Store,
  log: (m: string) => void = () => {},
  opts: { slowMs?: number; diag?: DiagStore; resolveTab?: ResolveTab } = {},
) {
  // 읽기 한 번이 이보다 오래 걸리면 주기를 늘린다. Windows도 파이프 왕복 · 창 훑기로 2 ms를 쉽게 넘어
  // 평소 읽기에도 주기가 500 · 1000 ms로 늘어 패드 그림이 늦었다(#44). Mac과 같은 20 ms로 둔다
  const slowMs = opts.slowMs ?? 20;
  let conn: Conn | null = null;
  let ready = false; // 새 연결의 창 목록을 확인한 뒤에만 배치를 보낸다
  let latest: WinInfo[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0; // 읽기 차례 번호: 모니터를 바꾸면 앞 모니터 기준으로 읽던 답을 버린다
  let chosen = false; // 처음 붙을 때만 주 모니터를 고른다(그 뒤는 사용자가 고른 것을 지킨다)
  let monitors: MonitorInfo[] = []; // 마지막으로 받은 모니터 목록(고른 모니터의 작업 영역을 스냅샷에 싣는다)
  const workOf = (no: number) => monitors.find((m) => m.no === no)?.work ?? null;
  const geoListeners: (() => void)[] = []; // 창 자리 · 앞뒤를 새로 읽을 때마다 부른다(패드 그림)
  let updateIcons = createWindowIcons(store, opts.resolveTab);
  const refreshIcons = () => updateIcons(latest);
  // 창별 OS 앱 아이콘 기억(진행 중 요청 포함). 창이 사라지거나 연결이 바뀌면 지운다
  const iconMemo = new Map<WindowId, Promise<string | null>>();
  const forgetGone = () => {
    for (const id of iconMemo.keys()) if (!latest.some((w) => w.hwnd === id)) iconMemo.delete(id);
  };
  const geoChanged = () => geoListeners.forEach((f) => f());
  // 알림(#87): 배지가 있는 앱(개수)과 새로 뜬 알림(끝나는 시각). 배지 개수가 늘면 새 알림으로 본다
  const alertListeners: (() => void)[] = [];
  let badges = new Map<string, number>();
  let badgesKnown = false; // 이 연결에서 첫 목록을 받았다(이미 있던 배지는 새 알림이 아니다)
  const banners = new Map<string, number>();
  const alertsChanged = () => alertListeners.forEach((f) => f());
  const alerts = (now = Date.now()): AlertView[] => {
    const out: AlertView[] = [];
    for (const [exe, until] of banners) if (until > now) out.push({ exe, until });
    for (const exe of badges.keys()) if (!out.some((a) => a.exe === exe)) out.push({ exe, until: null });
    return out;
  };

  const toWindow = (s: Snapshot, w: WinInfo): AppWindow => ({
    id: w.hwnd,
    app: appOf(w.exe, w.app),
    title: w.title,
    owner: s.cubes.find((c) => c.window === w.hwnd)?.name ?? null,
    status: w.elevated ? "excluded" : w.minimized ? "minimized" : "linked",
    top: w.top,
  });

  // 창 프로그램의 오류 글을 스냅샷 winIssue로 옮긴다. 모르는 오류 글은 표지를 그대로 둔다
  const setIssue = (issue: WinIssue | null) => {
    if (store.get().winIssue !== issue) store.change((s) => void (s.winIssue = issue));
  };
  const noteIssue = (e: Error) => {
    if (e.message === WIN_ERR_ACCESS) setIssue("access");
    else if (e.message === WIN_ERR_NOID) setIssue("unsupported");
  };

  const isSelf = (w: WinInfo) => SELF_EXES.includes(w.exe.toLowerCase());

  // 저전압·무선 소실은 마지막 배치 그림을 보존해도 그 큐브의 창을 더 옮기지는 않는다.
  function stillControls(s: Snapshot, hwnd: WindowId): boolean {
    const owner = s.split?.owner[hwnd];
    return !owner || s.cubes.some((c) => c.mac4 === owner && c.window === hwnd && c.xy && c.mode === "window");
  }

  // 배치 결과를 창 상태로 옮긴다. 관리자 권한 창은 excluded, 그 밖의 실패는 noResponse, 성공하면 noResponse를 푼다
  function applyResults(results: ItemResult[]) {
    if (!results.some((r) => !r.ok || store.get().windows.some((w) => w.id === r.hwnd && w.status === "noResponse")))
      return;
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

  // 배치 요청은 한 번에 하나만 보낸다. 창 프로그램은 요청을 차례로 처리해, 끄는 동안 쌓이면 ping이 밀려 연결이 끊긴다.
  // 답을 기다리는 동안 바뀐 배치는 마지막 것만 두었다가 답(성공 · 실패)이 오면 보낸다
  let busy: Conn | null = null; // 답을 기다리는 요청을 보낸 연결
  let queued = false;
  const toRaise = new Set<WindowId>(); // 배치에 새로 들어온 창. 다음에 나가는 배치에서 옮긴 뒤 앞으로 올린다
  function applyLayout(s: Snapshot) {
    if (!conn || !ready || !s.monitor.count) return;
    if (busy === conn) {
      queued = true;
      return;
    }
    const c = conn;
    busy = c;
    // AI 칸은 앱이 AI 창을 띄우는 자리라 창 어댑터로 보내지 않는다
    const items: LayoutItem[] = s.layout
      .filter((p) => !isAiCell(p.window) && stillControls(s, p.window))
      .map((p) => ({ hwnd: p.window, rect: p.rect }));
    // 1/9에 둔 큐브의 창은 늘 위다: 새로 올리는 창이 있으면 그 뒤에 1/9 창을 다시 올린다
    const ninth = new Set(s.cubes.filter((c) => c.pick === "placed").map((c) => cellOf(c)));
    const fresh = items.filter((i) => toRaise.has(i.hwnd) && !ninth.has(i.hwnd)).map((i) => i.hwnd);
    const top = items.filter((i) => ninth.has(i.hwnd) && (toRaise.has(i.hwnd) || fresh.length)).map((i) => i.hwnd);
    const raise = [...fresh, ...top];
    toRaise.clear();
    opts.diag?.layoutSent();
    const t0 = performance.now();
    const req = c.request<ItemResult[]>("applyLayout", {
      monitor: s.monitor.no,
      items,
      ...(raise.length ? { raise } : {}),
    });
    req
      .then((results) => {
        opts.diag?.add("layout", performance.now() - t0);
        opts.diag?.layoutDone();
        // 옮긴 창 자리를 다음 주기(최대 250 ms · 늘어나면 1 s)까지 기다리지 않고 곧바로 읽어 패드 그림을 바꾼다(#44).
        // 읽는 중이던 것은 gen을 올려 버린다(그 답은 주기를 다시 잡지 않는다)
        if (conn === c) {
          clearTimeout(timer);
          poll(c, 0, ++gen);
        }
        // 기다리는 동안 창을 빼거나 경계를 옮겼으면 최신 배치의 결과로 상태를 정한다.
        if (conn !== c || queued) return;
        const current = store.get();
        applyResults(
          results?.filter((r) => items.some((i) => i.hwnd === r.hwnd) && stillControls(current, r.hwnd)) ?? [],
        );
      })
      .catch((e: Error) => log(`배치 실패: ${e.message}`));
    const done = () => {
      if (conn !== c || busy !== c) return; // 그새 새로 붙었으면 옛 대기는 버렸다
      busy = null;
      if (queued) {
        queued = false;
        applyLayout(store.get());
      }
    };
    req.then(done, done); // 결과를 옮긴 바로 뒤(같은 차례)에 다음 것을 보낸다
  }

  // 배치나 모니터가 바뀌면 다시 옮긴다. 모니터가 바뀌면 창 자리도 그 모니터 기준으로 곧바로 다시 읽는다
  store.subscribe((s, prev) => {
    const changed = JSON.stringify(s.layout) !== JSON.stringify(prev.layout) || s.monitor.no !== prev.monitor.no;
    // 전체 배치가 지금 나가지 않으면 보정 시간 안에 풀린 창만 따로 취소한다.
    if (ready && conn && (!changed || busy === conn)) {
      const released = prev.layout
        .map((p) => p.window)
        .filter((hwnd) => !isAiCell(hwnd) && stillControls(prev, hwnd))
        .filter((hwnd) => !s.layout.some((p) => p.window === hwnd) || !stillControls(s, hwnd));
      if (released.length) void send("cancelPlacement", { hwnds: released });
    }
    if (changed) {
      // 큐브에 처음 배정되거나 다른 창으로 바뀌어 배치에 새로 들어온 창은 옮긴 뒤 앞으로 올린다(#39)
      for (const p of s.layout)
        if (!isAiCell(p.window) && !prev.layout.some((q) => q.window === p.window)) toRaise.add(p.window);
      applyLayout(s);
    }
    if (s.monitor.no !== prev.monitor.no && conn) {
      clearTimeout(timer);
      poll(conn, 0, ++gen);
    }
    // 모니터 번호는 화면 API · 패드 옆 버튼이 바꾸므로 작업 영역은 여기서 그 모니터 것으로 맞춘다
    const work = workOf(s.monitor.no);
    if (s.monitor.no !== prev.monitor.no && JSON.stringify(work) !== JSON.stringify(s.monitor.work))
      store.change((d) => void (d.monitor.work = work));
  });

  // 창 자리 · 앞뒤는 이벤트가 없어 주기로 읽는다(고른 모니터 작업 영역 기준). 한 번이 slowMs를 넘으면 주기를 늘려 부담을 줄인다
  function poll(c: Conn, wait = POLL_MS, g = gen) {
    timer = setTimeout(() => {
      const t0 = performance.now();
      c.request<WinInfo[]>("listWindows", { monitor: store.get().monitor.no })
        .then((list) => {
          if (conn !== c || g !== gen) return;
          latest = list.filter((w) => !isSelf(w));
          forgetGone();
          refreshIcons();
          geoChanged();
          // 곧바로 읽기(wait 0) 뒤에 느렸으면 0 × 2 = 0이 되어 쉬지 않고 읽으므로 늘리기는 250 ms부터 센다
          poll(c, performance.now() - t0 > slowMs ? Math.min(Math.max(wait, POLL_MS) * 2, 1000) : POLL_MS, g);
        })
        .catch((e: Error) => {
          log(`창 자리 읽기 실패: ${e.message}`);
          noteIssue(e);
          if (conn === c && g === gen) poll(c, wait, g);
        });
    }, wait);
    timer.unref?.();
  }

  function resetAlerts() {
    const had = badges.size || banners.size;
    badges = new Map();
    banners.clear();
    badgesKnown = false;
    if (had) alertsChanged();
  }

  // 새 알림: 끝나는 시각을 GLOW_MS 뒤로 잡는다. 같은 앱에 또 오면 다시 센다
  function newAlert(exe: string) {
    banners.set(exe, Date.now() + GLOW_MS);
    alertsChanged();
  }

  async function attach(c: Conn) {
    clearTimeout(timer);
    gen++;
    conn = c;
    ready = false;
    latest = [];
    iconMemo.clear();
    resetAlerts();
    busy = null; // 옛 연결의 답을 기다리던 배치는 버리고 새 연결 기준으로 보낸다
    queued = false;
    c.onClose(() => {
      if (conn === c) {
        conn = null;
        latest = []; // 죽은 드라이버의 옛 자리를 남기지 않는다
        refreshIcons();
        geoChanged();
        resetAlerts();
        clearTimeout(timer);
      }
    });
    c.onMessage((raw) => {
      if (conn !== c) return;
      const e = raw as WinToCore;
      if (e.type === "windowOpened") {
        const w = e.payload;
        if (isSelf(w)) return;
        latest = [...latest.filter((old) => old.hwnd !== w.hwnd), w];
        store.change((s) => {
          if (!s.windows.some((x) => x.id === w.hwnd)) s.windows.push(toWindow(s, w));
        });
        refreshIcons();
      }
      if (e.type === "attention") {
        const next = new Map(e.payload.apps.map((a) => [a.exe, a.badge]));
        let changed = next.size !== badges.size || [...next].some(([k, v]) => badges.get(k) !== v);
        if (badgesKnown)
          for (const [exe, n] of next)
            if (n > (badges.get(exe) ?? 0)) {
              banners.set(exe, Date.now() + GLOW_MS);
              changed = true;
            }
        badges = next;
        badgesKnown = true;
        if (changed) alertsChanged();
      }
      if (e.type === "banner") newAlert(e.payload.exe);
      if (e.type === "windowClosed") {
        latest = latest.filter((w) => w.hwnd !== e.payload.hwnd);
        iconMemo.delete(e.payload.hwnd);
        store.change((s) => {
          s.windows = s.windows.filter((x) => x.id !== e.payload.hwnd);
          for (const cube of s.cubes)
            if (cube.window === e.payload.hwnd) {
              cube.window = null;
              if (cube.state === "run") cube.state = "idle";
              relayout(s); // 맡은 창이 닫히면 묶임이 풀린다
            }
          prune(s);
        });
        refreshIcons();
      }
    });
    try {
      const found = await c.request<MonitorInfo[]>("listMonitors", {});
      if (conn !== c) return;
      // 처음엔 주 모니터, 그 뒤는 고른 모니터를 지킨다(없어졌으면 주 모니터). 창 자리 · 배치 · 패드 그림이 모두 이 모니터 기준이다
      const primary = found.find((m) => m.primary)?.no ?? 1;
      const cur = store.get().monitor.no;
      const no = chosen && cur <= found.length ? cur : primary;
      const list = (await c.request<WinInfo[]>("listWindows", { monitor: no })).filter((w) => !isSelf(w));
      if (conn !== c) return;
      monitors = found;
      chosen = true;
      latest = list;
      setIssue(null);
      store.change((s) => {
        s.monitor = { no, count: monitors.length, work: workOf(no) };
        // 사라진 창을 맡던 큐브는 빈다. 같은 번호를 다른 앱 창이 쓰면(다시 켠 PC) 다른 창이라 역시 푼다
        const before = new Map(s.windows.map((w) => [w.id, w.app]));
        for (const cube of s.cubes) {
          if (!cube.window) continue;
          const w = list.find((x) => x.hwnd === cube.window);
          const was = before.get(cube.window);
          if (w && (was === undefined || was === appOf(w.exe, w.app))) continue;
          cube.window = null;
          if (cube.state === "run") cube.state = "idle";
        }
        s.windows = list.map((w) => toWindow(s, w));
        if (!hasCurrentSplit(s)) relayout(s);
        prune(s);
      });
      // 첫 목록보다 먼저 온 windowOpened에서 채운 그림도 새 스냅샷에 다시 반영한다.
      updateIcons = createWindowIcons(store, opts.resolveTab);
      refreshIcons();
      geoChanged(); // 창 목록이 상태에 들어간 뒤에 그려야 중간 그림이 안 나간다
      ready = true;
      applyLayout(store.get());
    } catch (e) {
      if (conn !== c) return;
      log(`창 목록 실패: ${(e as Error).message}`);
      noteIssue(e as Error);
    }
    // 붙는 동안 모니터가 바뀌며 걸린 읽기가 있으면 거두고 하나만 돈다
    if (conn === c) {
      clearTimeout(timer);
      poll(c, POLL_MS, ++gen);
    }
  }

  const send = (type: string, payload: unknown) =>
    conn?.request(type, payload).catch((e: Error) => log(`${type} 실패: ${e.message}`));

  return {
    attach,
    refreshIcons,
    // 창 앱 아이콘(base64 PNG 데이터 URL). 창마다 한 번만 묻고 null(없음 · 오류)도 기억한다
    appIcon(window: WindowId): Promise<string | null> {
      // 드라이버 목록에서 빠진 창은 묻지도 기억하지도 않는다(그때의 null이 다시 나타난 창에 남지 않게)
      if (!conn || !latest.some((w) => w.hwnd === window) || !store.get().windows.some((w) => w.id === window))
        return Promise.resolve(null);
      const known = iconMemo.get(window);
      if (known) return known;
      const p = conn
        .request<string | null>("appIcon", { hwnd: window })
        .then((b64) => (b64 ? `data:image/png;base64,${b64}` : null))
        .catch(() => null);
      iconMemo.set(window, p);
      return p;
    },
    onGeometry: (f: () => void) => void geoListeners.push(f),
    onAlert: (f: () => void) => void alertListeners.push(f),
    alerts,
    geometry: (): Map<WindowId, { rect: WinInfo["rect"]; z: number; minimized: boolean; exe: string }> =>
      new Map(latest.map((w) => [w.hwnd, { rect: w.rect, z: w.z, minimized: w.minimized, exe: w.exe }])),
    command(hwnd: string, cmd: WindowCommand) {
      void send("command", { hwnd, cmd, monitor: store.get().monitor.no });
    },
  };
}
