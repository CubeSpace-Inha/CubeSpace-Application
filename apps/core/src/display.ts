import {
  APP_ICON_KEY,
  ICON_ROWS,
  REG_ICONS,
  windowAppPic,
  aiCell,
  canChooseProgression,
  type Cube,
  type LedCommand,
  type LedPic,
  type Snapshot,
  type WinInfo,
} from "@cubespace/protocol";
import { NONE, pickable } from "./picker";
import { GLOW_TAIL, headAt, perimeter, shadeAt } from "./glow";

// 큐브 윗면 도안과 패드 LED 그림을 상태에서 계산한다(보내기는 padLink).

const COLS = 24;
const ROWS = 16;
const AI_COLOR = "#FFDC00";
// 일하는 중의 과정 번호는 하늘색: 쉬는 중의 프리셋 번호(노랑)와 같은 숫자여도 구별되게 한다
const RUN_COLOR = "#3DA5FF";
const WHITE = "#FFFFFF";
const DONE_COLOR = "#28D26E";
const HALT_COLOR = "#BEC3CD";

// AI 모드 큐브의 상태 표시. 끝남 · 멈춤은 끝난 뒤 SHOW_MS 동안만 보이고 그 뒤는 쉬는 중과 같다
export type AiLook = "idle" | "run" | "ask" | "done" | "halt" | "fail";
const SHOW_MS = 3000;
// 묻는 중: ✓와 ✗를 번갈아 보인다(박자 없이 평범하게)
const ASK_FLIP_MS = 900;
// 실패: 큐브 ✗도 패드(r · R, 1초 주기)처럼 숨쉰다. 큐브는 켜고 끄기뿐이라 FAIL_STEP_MS마다 색 밝기를 바꿔 다시 보낸다
const FAIL_STEP_MS = 250;
const FAIL_LEVELS = [0.35, 0.65, 1, 0.65];
export const AI_SHOW = { SHOW_MS, ASK_FLIP_MS, FAIL_STEP_MS };

function failColor(now: number): string {
  const k = FAIL_LEVELS[Math.floor(now / FAIL_STEP_MS) % FAIL_LEVELS.length]!;
  return (
    "#" +
    [0xff, 0x38, 0x3c]
      .map((v) =>
        Math.round(v * k)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}

export function aiLook(c: Cube, now: number): AiLook {
  const a = c.ai;
  if (!a) return "idle";
  if (a.phase === "run" || a.phase === "ask" || a.phase === "fail") return a.phase;
  if ((a.phase === "done" || a.phase === "halt") && a.endedAt !== undefined && now - a.endedAt < SHOW_MS)
    return a.phase;
  return "idle";
}

// 시간이 지나 표시가 바뀌는 다음 때까지 남은 ms. 바뀔 것이 없으면 null(그 사이 store가 바뀌면 다시 계산한다)
export function aiNextChange(s: Snapshot, now: number): number | null {
  let next = Infinity;
  for (const c of s.cubes) {
    if (c.mode !== "ai" || !c.ai) continue;
    const look = aiLook(c, now);
    if (look === "ask" && c.xy) next = Math.min(next, ASK_FLIP_MS - (now % ASK_FLIP_MS));
    if (look === "fail" && c.xy) next = Math.min(next, FAIL_STEP_MS - (now % FAIL_STEP_MS));
    const end = c.ai.endedAt;
    if (end === undefined) continue;
    if (look === "done" || look === "halt") next = Math.min(next, end + SHOW_MS - now);
  }
  return Number.isFinite(next) ? Math.max(next, 1) : null;
}

// 큐브 윗면 도안. # = 켬
const CHECK = [".......#", "......##", "#....##.", "##..##..", ".####...", "..##....", "........", "........"];
const CROSS = ["........", ".#....#.", "..#..#..", "...##...", "...##...", "..#..#..", ".#....#.", "........"];

type Geo = Pick<WinInfo, "hwnd" | "rect" | "z" | "minimized"> & { exe?: string };
// 알림 빛을 돌릴 앱(exe). until = 끝나는 시각(ms), null이면 배지가 있는 동안 계속(창 모드 큐브가 맡은 창에만 보인다)
export type AlertView = { exe: string; until: number | null };

// 생각 세기 막대: 세 막대(낮음 · 보통 · 높음 = 높이 3 · 5 · 7)가 아래에서 오르고, effort + 1개만 켠다
const BAR_H = [3, 5, 7];
const effortRows = (effort: number) =>
  Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, col) => {
      const bar = [0, 0, 0, 1, 1, 1, 2, 2][col]!;
      const gap = col === 2 || col === 5;
      return !gap && bar <= effort && r >= 8 - BAR_H[bar]! ? "#" : ".";
    }).join(""),
  );

// 창 모드 큐브 윗면이 보일 창. 돌려 고르는 중이면 가리키는 칸의 창(묶지 않음 칸은 없음), 아니면 묶인 창
function shownWindow(s: Snapshot, c: Cube) {
  const p = s.picker;
  const id = p?.kind === "window" && p.slot === c.slot ? p.items[p.index]?.id : c.window;
  return id === NONE ? undefined : s.windows.find((x) => x.id === id);
}

export function cubeLed(s: Snapshot, c: Cube, now = Date.now()): LedCommand {
  const led = (glyph: LedCommand["glyph"], color: string): LedCommand => ({
    cubeId: c.mac4,
    glyph,
    color,
    blink: false,
  });
  if (c.mode === "ai") {
    // 패드 위에서 고치는 중이면 막대. 상태: 일하는 중 = 과정 번호, 묻는 중 = ✓와 ✗를 번갈아 두드리는 박자로 반짝, 끝남 = 초록 ✓, 멈춤 = 회색 ✗, 실패 = 빨강 ✗ 숨쉬기
    if (c.xy && c.effortEdit) return led(effortRows(c.effort), AI_COLOR);
    const look = aiLook(c, now);
    if (c.xy && c.ai && look !== "idle") {
      if (look === "run") return led(String(Math.min(c.ai.at + 1, 9)), RUN_COLOR);
      if (look === "ask") return led(Math.floor(now / ASK_FLIP_MS) % 2 ? CROSS : CHECK, AI_COLOR);
      if (look === "done") return led(CHECK, DONE_COLOR);
      if (look === "halt") return led(CROSS, HALT_COLOR);
      return led(CROSS, failColor(now));
    }
    if (c.reviewPreset && canChooseProgression(s, c) && c.reviewPreset === c.settings[c.current]?.usage)
      return led("?", AI_COLOR);
    return led(String(Math.min(c.current + 1, 9)), AI_COLOR);
  }
  const w = shownWindow(s, c);
  // 안 묶인 큐브: 빈 도안을 보내면 큐브가 미지정 눈을 그린다
  if (!w) return led("none", WHITE);
  return led(
    (Object.hasOwn(APP_ICON_KEY, w.app) ? ICON_ROWS[APP_ICON_KEY[w.app]!] : undefined) ?? REG_ICONS[c.icon] ?? "?",
    WHITE,
  );
}

// 일하는 중 큐브 윗면: 하늘색 과정 번호(1~5행) + 맨 아랫줄(7행)에 과정 수만큼 점.
// 끝난 과정은 진한 하늘색, 지금 과정은 진한 · 중간 하늘색을 오가며 숨쉬고(큐브가 스스로 돌린다), 남은 과정은 옅은 하늘색이다.
// 숫자 글꼴은 pad-usb/src/glyph.ts의 3 × 5(가로 2~4칸 · 세로 1~5행)와 같다
const DIGIT_BITS = [0x7b6f, 0x2c97, 0x73e7, 0x73cf, 0x5bc9, 0x79cf, 0x79ef, 0x7249, 0x7bef, 0x7bcf];
const RUN_PALETTE = [RUN_COLOR, "#2A74B8", "#17405F"]; // 색 1 진함 · 2 중간 · 3 옅음
const RUN_BREATH = [1, 2, 2, 1]; // 지금 과정 점이 프레임마다 쓰는 색(300ms씩)
const RUN_MAX_DOTS = 8;

export function runPic(c: Cube): LedPic | null {
  if (!c.ai) return null;
  const n = Math.min(c.ai.stages.length, RUN_MAX_DOTS);
  const at = Math.min(Math.max(c.ai.at, 0), Math.max(n - 1, 0));
  const d = Math.min(c.ai.at + 1, 9);
  const x0 = Math.floor((8 - n) / 2);
  return {
    loop: true,
    palette: RUN_PALETTE,
    frames: RUN_BREATH.map((cur) => {
      const px = Array<number>(64).fill(0);
      for (let y = 0; y < 5; y++)
        for (let x = 0; x < 3; x++) if ((DIGIT_BITS[d]! >> (12 - y * 3)) & (4 >> x)) px[(1 + y) * 8 + 2 + x] = 1;
      for (let i = 0; i < n; i++) px[7 * 8 + x0 + i] = i < at ? 1 : i === at ? cur : 3;
      return { ms: 300, px };
    }),
  };
}

// 장면 0(지금 그림)에 올릴 컬러 그림. null이면 cubeLed 도안이 보인다.
// AI 모드는 일하는 중에는 과정 번호 · 진행 점 그림을, 묻는 중 · 끝남 · 멈춤 · 실패 · 생각 세기를 고치는 중에는 그림을 쓰지 않는다
export function scene0For(s: Snapshot, c: Cube, now = Date.now()): LedPic | null {
  if (c.mode === "ai") {
    const look = aiLook(c, now);
    if (look === "run" && c.xy && !c.effortEdit) return runPic(c); // 큐브 표시는 패드 위에서만(cubeLed와 같다)
    if (c.effortEdit || look !== "idle") return null;
    if (c.reviewPreset && canChooseProgression(s, c) && c.reviewPreset === c.settings[c.current]?.usage) return null;
    const id = c.settings[c.current]?.usage;
    return s.usages.find((u) => u.id === id)?.led ?? null;
  }
  const w = shownWindow(s, c);
  return w ? windowAppPic(s.led.apps, w, s.appIconCatalog) : null;
}

// 정규화 값 → 칸 번호. hi는 창 끝 칸(맥 pad_windows.py와 같은 올림), lo는 시작 칸. 선은 두 창이 마주한 칸을 모두 칠한다
const lo = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
const hi = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.ceil(v * n - 1e-6) - 1));

// 정규화 사각형 [x0, y0, x1, y1] → 패드 칸 사각형 [r0, c0, r1, c1](양 끝 포함). 주 모니터 밖이면 null
export function cellRect([x0, y0, x1, y1]: WinInfo["rect"]): [number, number, number, number] | null {
  const c0 = Math.max(0, Math.floor(x0 * COLS));
  const r0 = Math.max(0, Math.floor(y0 * ROWS));
  const c1 = Math.min(COLS - 1, Math.ceil(x1 * COLS - 1e-6) - 1);
  const r1 = Math.min(ROWS - 1, Math.ceil(y1 * ROWS - 1e-6) - 1);
  return c1 < c0 || r1 < r0 ? null : [r0, c0, r1, c1];
}

// 주 모니터를 24 × 16칸(행 우선, 첫 행 = 화면 위)에 늘려 그린다. wins = 창 자리 · 앞뒤(winLink)
// AI 칸 테두리 글자: 일하는 중 · 쉬는 중 · 끝남 · 멈춤 = 슬롯 숫자 고정, 묻는 중 = 빠른 숨쉬기(A~F), 실패 = 빨강 깜빡임(r)
function aiBorder(c: Cube, now: number): string {
  const look = c.mode === "ai" ? aiLook(c, now) : "idle";
  if (look === "ask" || look === "done") return String.fromCharCode(65 + Math.min(c.slot, 5)); // 끝남은 묻는 중과 같게
  return look === "fail" ? "r" : String(c.slot + 1);
}

// 창 안쪽 칸을 은은하게 채운다: 일하는 중 g~l(느리게 숨쉼), 묻는 중 · 끝남 G~L(빠르게 숨쉼), 실패 R(빨강 숨쉼), 멈춤 W(숨쉬지 않는 회색빛). 그 밖에는 비워 둔다
function aiInner(c: Cube, now: number): string {
  if (c.mode !== "ai") return ".";
  const look = aiLook(c, now);
  const slot = Math.min(c.slot, 5);
  if (look === "run") return String.fromCharCode(103 + slot);
  if (look === "ask" || look === "done") return String.fromCharCode(71 + slot);
  if (look === "halt") return "W";
  return look === "fail" ? "R" : ".";
}

// 알림 빛(#87): 알림 앱의 창 테두리(창 모드 · 안 묶인 창), AI 모드 큐브가 기억하는 창의 앱이면 그 큐브의 AI 칸, 그릴 창이 없으면 패드 둘레
function glow(
  s: Snapshot,
  front: Geo[],
  alerts: AlertView[],
  now: number,
  cell: string[][],
  rings: Map<string, { box: [number, number, number, number]; own: Set<string>; white: boolean }>,
) {
  const live = alerts.filter((a) => a.until === null || now < a.until);
  const ownedByWindowCube = (hwnd: string) => s.cubes.some((c) => c.window === hwnd && c.mode === "window");
  const paint = (key: string, until: number | null) => {
    const ring = rings.get(key);
    if (!ring) return false;
    const path = perimeter(ring.box);
    const head = headAt(path.length, now, until);
    path.forEach(([r, c], k) => {
      if (!ring.own.has(`${r},${c}`)) return;
      const shade = shadeAt(k, path.length, head, 1, GLOW_TAIL.window);
      // 흰 테두리(안 묶인 창)는 머리 · 꼬리가 구별되게 나머지를 가장 어두운 단계로 눌러 둔다
      if (shade) cell[r]![c] = shade;
      else if (ring.white) cell[r]![c] = "q";
    });
    return true;
  };
  for (const a of live) {
    let drawn = false;
    for (const g of front) {
      if (g.exe !== a.exe || !rings.has(g.hwnd)) continue;
      if (a.until === null && !ownedByWindowCube(g.hwnd)) continue; // 배지는 창 모드 큐브가 맡은 창에만
      drawn = paint(g.hwnd, a.until) || drawn;
    }
    if (a.until === null) continue; // 배지만 있을 때는 둘레를 돌리지 않는다
    for (const c of s.cubes) {
      const mine = c.mode === "ai" && c.window && front.find((g) => g.hwnd === c.window)?.exe === a.exe;
      if (mine) drawn = paint(`ai:${c.mac4}`, a.until) || drawn;
    }
    if (drawn) continue;
    const path = perimeter([0, 0, ROWS - 1, COLS - 1]);
    const head = headAt(path.length, now, a.until);
    path.forEach(([r, c], k) => {
      const shade = shadeAt(k, path.length, head, 2, GLOW_TAIL.pad);
      if (shade) cell[r]![c] = shade;
    });
  }
}

export function padCells(s: Snapshot, wins: Geo[], now = Date.now(), alerts: AlertView[] = []): string {
  const cell = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
  const taken = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const pick = s.picker?.kind === "window" ? s.picker : null;
  const lit = pick?.items[pick.index]?.id;
  // 앞에서부터 그려 앞이 덮은 칸은 뒤가 쓰지 않는다(안쪽 칸도 덮는다). letter가 null이면 테두리 · 안쪽은 그리지 않고 칸만 덮는다
  // 알림 빛이 돌 자리: key마다 그려진 사각형과 그 창이 직접 그린 테두리 칸(다른 창이 덮은 칸은 뺀다)
  const rings = new Map<string, { box: [number, number, number, number]; own: Set<string>; white: boolean }>();
  const draw = (rect: WinInfo["rect"], letter: string | null, inner = ".", key?: string) => {
    const box = cellRect(rect);
    if (!box) return; // 주 모니터 밖
    const [r0, c0, r1, c1] = box;
    const own = new Set<string>();
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (taken[r]![c]) continue;
        const edge = r === r0 || r === r1 || c === c0 || c === c1;
        if (letter) cell[r]![c] = edge ? letter : inner;
        if (letter && edge) own.add(`${r},${c}`);
        taken[r]![c] = true;
      }
    if (key && letter) rings.set(key, { box, own, white: letter === "w" });
  };
  // AI 칸은 창 어댑터가 모르는 앱의 AI 창 자리라 배치 사각형으로, 맨 앞에 그린다(앱이 그 칸에 띄운다)
  for (const c of s.cubes) {
    const p = s.layout.find((x) => x.window === aiCell(c.mac4));
    if (p) draw(p.rect, aiBorder(c, now), aiInner(c, now), `ai:${c.mac4}`);
  }
  const front = [...wins].sort((a, b) => a.z - b.z);
  for (const g of front) {
    const w = s.windows.find((x) => x.id === g.hwnd);
    if (!w || !g.rect || g.minimized || !pickable(s, w)) continue;
    // AI 모드 큐브가 기억하는 창도 주인 색으로: 안 묶인 창(w)으로 그리면 놓아 묶을 수 있는 것처럼 보인다
    const owner = s.cubes.find((c) => c.window === w.id);
    // 9칸을 고르는 중인 큐브의 창은 테두리를 지운다(패드의 9칸이 그 자리를 쓴다)
    if (owner?.pick === "choosing") draw(g.rect, null);
    else
      draw(
        g.rect,
        pick && lit !== NONE && lit === w.id
          ? String.fromCharCode(65 + pick.slot)
          : owner
            ? String(owner.slot + 1)
            : "w",
        ".",
        w.id,
      );
  }
  if (!s.picker && alerts.length) glow(s, front, alerts, now, cell, rings);
  const line = s.pushLimit && s.split?.lines[s.pushLimit.line];
  if (line) {
    // x = 세로선(위치는 칸 열, 구간은 행), y = 가로선
    const [nPos, nSpan] = line.axis === "x" ? [COLS, ROWS] : [ROWS, COLS];
    for (const p of new Set([hi(line.pos, nPos), lo(line.pos, nPos)]))
      for (let q = lo(line.span[0], nSpan); q <= hi(line.span[1], nSpan); q++)
        if (line.axis === "x") cell[q]![p] = "r";
        else cell[p]![q] = "r";
  }
  return cell.map((row) => row.join("")).join("");
}
