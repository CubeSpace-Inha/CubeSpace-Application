import {
  ALL_SCENES,
  APP_ICON_KEY,
  ICON_ROWS,
  LIVE_SCENE,
  PIC_CODE,
  type Cube,
  type LedPic,
  type LedSync,
  type Snapshot,
} from "@cubespace/protocol";

export type LedPick = { kind: "scene"; scene: number } | { kind: "app"; app: string };
// 진행 글을 볼 대상: LED 화면에서 고른 항목이나 프리셋 칸의 프리셋(id)
type SyncPick = LedPick | { kind: "preset"; usage: string };

// 앱 그림 목록: 기본 아이콘이 있는 앱 + 지금 창의 앱 + 그림을 넣어 둔 앱
export function appKeys(s: Snapshot): string[] {
  const all = new Set([...Object.keys(APP_ICON_KEY), ...s.windows.map((w) => w.app), ...Object.keys(s.led.apps)]);
  return [...all].sort((a, b) => a.localeCompare(b, "ko"));
}

// 그림을 받지 못하는 펌웨어의 패드(어느 줄이든 101)는 무엇을 골랐든 이 한 줄로 알린다
export function padText(s: Snapshot): string | null {
  return s.ledSync.some((r) => r.state === "failed" && r.code === PIC_CODE.unsupported)
    ? "패드 펌웨어가 그림을 받지 못해요"
    : null;
}

// 장면: 그 장면 줄 + 전부 지우기(255)가 실패한 큐브의 줄(core가 그 뒤 장면을 올리지 않는다).
// 앱: 지금 그 앱 창을 맡은 창 모드 큐브, 프리셋: 그 프리셋을 지금 세팅으로 둔 AI 모드 큐브의 장면 0 줄.
// 장면 0 줄은 큐브마다 하나라 지금 앱 · 프리셋의 것으로 본다
function rowsFor(s: Snapshot, pick: SyncPick): LedSync[] {
  if (pick.kind === "scene")
    return s.ledSync.filter((r) => r.scene === pick.scene || (r.scene === ALL_SCENES && r.state === "failed"));
  const shows = (c: Cube) =>
    pick.kind === "app"
      ? c.mode === "window" && s.windows.find((w) => w.id === c.window)?.app === pick.app
      : c.mode === "ai" && c.settings[c.current]?.usage === pick.usage;
  const cubes = s.cubes.filter(shows).map((c) => c.mac4);
  return s.ledSync.filter((r) => r.scene === LIVE_SCENE && cubes.includes(r.cubeId));
}

// 줄의 큐브 이름(중복 없이). 이름을 못 찾으면 줄의 cubeId
function cubeNames(s: Snapshot, rows: LedSync[]): string[] {
  const names = rows.map((r) => s.cubes.find((c) => c.mac4 === r.cubeId || c.name === r.cubeId)?.name ?? r.cubeId);
  return [...new Set(names)];
}

// 고른 항목을 큐브에 올리는 진행 글. 101은 padText가 알린다. 올릴 것이 없거나 모두 ok면 null
export function syncText(s: Snapshot, pick: SyncPick): string | null {
  const rows = rowsFor(s, pick).filter((r) => r.code !== PIC_CODE.unsupported);
  const failed = rows.filter((r) => r.state === "failed");
  if (failed.length) return `큐브 ${cubeNames(s, failed).join(", ")} 올리기 실패`;
  const sending = rows.filter((r) => r.state === "sending").length;
  return sending ? `큐브 ${sending}개에 올리는 중` : null;
}

export type ItemState = "mine" | "failed" | "default" | "noIcon";
export type StatusLine = { text: string; tone: "bad" | "busy" | "ok" | "plain"; retry: boolean };

// 앱 탭: 기본 도안이 있는 앱과 그 밖의 앱(순서 유지)
export function appGroups(s: Snapshot): { withIcon: string[]; others: string[] } {
  const keys = appKeys(s);
  return {
    withIcon: keys.filter((a) => Object.hasOwn(APP_ICON_KEY, a)),
    others: keys.filter((a) => !Object.hasOwn(APP_ICON_KEY, a)),
  };
}

// 기본 앱 도안 미리보기. core가 흰색으로 보내므로 팔레트는 흰색 한 색이다
export function defaultAppPic(app: string): LedPic | null {
  if (!Object.hasOwn(APP_ICON_KEY, app)) return null;
  const px = ICON_ROWS[APP_ICON_KEY[app]!].flatMap((row) => [...row].map((ch) => (ch === "." ? 0 : 1)));
  return { loop: true, palette: ["#FFFFFF"], frames: [{ ms: 100, px }] };
}

const picOf = (s: Snapshot, pick: LedPick): LedPic | undefined =>
  pick.kind === "scene" ? s.led.scenes[pick.scene] : s.led.apps[pick.app];

const failedRows = (s: Snapshot, pick: LedPick): LedSync[] =>
  rowsFor(s, pick).filter((r) => r.state === "failed" && r.code !== PIC_CODE.unsupported);

export function itemState(s: Snapshot, pick: LedPick): ItemState {
  if (failedRows(s, pick).length) return "failed";
  if (picOf(s, pick)) return "mine";
  return pick.kind === "app" && !Object.hasOwn(APP_ICON_KEY, pick.app) ? "noIcon" : "default";
}

// 상태 줄: 앞의 것이 있으면 그것 하나만 보인다
export function statusLine(s: Snapshot, pick: LedPick): StatusLine {
  const pad = padText(s);
  if (pad) return { text: pad, tone: "bad", retry: false };
  const sync = syncText(s, pick);
  if (sync) {
    const failed = failedRows(s, pick).length > 0;
    return { text: sync, tone: failed ? "bad" : "busy", retry: failed };
  }
  if (picOf(s, pick)) {
    const ok = rowsFor(s, pick).filter((r) => r.state === "ok");
    return ok.length
      ? { text: `큐브 ${cubeNames(s, ok).join(", ")}에 올렸어요`, tone: "ok", retry: false }
      : { text: "큐브가 붙으면 올려요", tone: "plain", retry: false };
  }
  const text =
    pick.kind === "scene"
      ? "바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요"
      : Object.hasOwn(APP_ICON_KEY, pick.app)
        ? "기본 아이콘을 쓰고 있어요"
        : "기본 아이콘이 없어 큐브 등록 아이콘이 떠요";
  return { text, tone: "plain", retry: false };
}
