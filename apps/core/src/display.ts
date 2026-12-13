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

// 큐브 윗면 도안과 패드 LED 그림을 상태에서 계산한다(보내기는 padLink).

const COLS = 24;
const ROWS = 16;
const AI_COLOR = "#FFDC00";
const WHITE = "#FFFFFF";
const DONE_COLOR = "#28D26E";
const HALT_COLOR = "#BEC3CD";
const FAIL_COLOR = "#FF383C";

// AI 모드 큐브의 상태 표시. 끝남 · 멈춤은 끝난 뒤 SHOW_MS 동안만 보이고 그 뒤는 쉬는 중과 같다
export type AiLook = "idle" | "run" | "ask" | "done" | "halt" | "fail";
const SHOW_MS = 3000;
const HALT_DARK_MS = 600; // 멈춤 직후 패드 AI 칸 테두리가 꺼져 있는 시간
const ASK_FLIP_MS = 900; // 묻는 중에 ✓와 ✗가 바뀌는 간격
export const AI_SHOW = { SHOW_MS, HALT_DARK_MS, ASK_FLIP_MS };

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
    const end = c.ai.endedAt;
    if (end === undefined) continue;
    if (look === "done" || look === "halt") next = Math.min(next, end + SHOW_MS - now);
    if (look === "halt" && now - end < HALT_DARK_MS) next = Math.min(next, end + HALT_DARK_MS - now);
  }
  return Number.isFinite(next) ? Math.max(next, 1) : null;
}

// 큐브 윗면 도안. # = 켬
const CHECK = [".......#", "......##", "#....##.", "##..##..", ".####...", "..##....", "........", "........"];
const CROSS = ["........", ".#....#.", "..#..#..", "...##...", "...##...", "..#..#..", ".#....#.", "........"];

type Geo = Pick<WinInfo, "hwnd" | "rect" | "z" | "minimized">;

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

export function cubeLed(s: Snapshot, c: Cube, now = Date.now()): LedCommand {
  const led = (glyph: LedCommand["glyph"], color: string): LedCommand => ({
    cubeId: c.mac4,
    glyph,
    color,
    blink: false,
  });
  if (c.mode === "ai") {
    // 패드 위에서 고치는 중이면 막대. 상태: 일하는 중 = 과정 번호, 묻는 중 = ✓와 ✗ 번갈아, 끝남 = 초록 ✓, 멈춤 = 회색 ✗, 실패 = 빨강 ✗ 깜빡임
    if (c.xy && c.effortEdit) return led(effortRows(c.effort), AI_COLOR);
    const look = aiLook(c, now);
    if (c.xy && c.ai && look !== "idle") {
      if (look === "run") return led(String(Math.min(c.ai.at + 1, 9)), AI_COLOR);
      if (look === "ask") return led(Math.floor(now / ASK_FLIP_MS) % 2 ? CROSS : CHECK, AI_COLOR);
      if (look === "done") return led(CHECK, DONE_COLOR);
      if (look === "halt") return led(CROSS, HALT_COLOR);
      return { ...led(CROSS, FAIL_COLOR), blink: true };
    }
    if (c.reviewPreset && canChooseProgression(s, c) && c.reviewPreset === c.settings[c.current]?.usage)
      return led("?", AI_COLOR);
    return led(String(Math.min(c.current + 1, 9)), AI_COLOR);
  }
  const w = s.windows.find((x) => x.id === c.window);
  // 안 묶인 큐브: 빈 도안을 보내면 큐브가 미지정 눈을 그린다
  if (!w) return led("none", WHITE);
  return led(
    (Object.hasOwn(APP_ICON_KEY, w.app) ? ICON_ROWS[APP_ICON_KEY[w.app]!] : undefined) ?? REG_ICONS[c.icon] ?? "?",
    WHITE,
  );
}

// 장면 0(지금 그림)에 올릴 컬러 그림. null이면 cubeLed 도안이 보인다.
// AI 모드는 일하는 중(단계 숫자 · 물음표) · 생각 세기를 고치는 중에는 그림을 쓰지 않는다
export function scene0For(s: Snapshot, c: Cube, now = Date.now()): LedPic | null {
  if (c.mode === "ai") {
    if (c.effortEdit || aiLook(c, now) !== "idle") return null;
    if (c.reviewPreset && canChooseProgression(s, c) && c.reviewPreset === c.settings[c.current]?.usage) return null;
    const id = c.settings[c.current]?.usage;
    return s.usages.find((u) => u.id === id)?.led ?? null;
  }
  const w = s.windows.find((x) => x.id === c.window);
  return w ? windowAppPic(s.led.apps, w, s.appIconCatalog) : null;
}

// 정규화 값 → 칸 번호. hi는 창 끝 칸(맥 pad_windows.py와 같은 올림), lo는 시작 칸. 선은 두 창이 마주한 칸을 모두 칠한다
const lo = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
const hi = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.ceil(v * n - 1e-6) - 1));

// 주 모니터를 24 × 16칸(행 우선, 첫 행 = 화면 위)에 늘려 그린다. wins = 창 자리 · 앞뒤(winLink)
// AI 칸 테두리 글자: 쉬는 중 · 끝남 = 슬롯 숫자 고정, 일하는 중 = 느린 숨쉬기(a~f) + 안쪽 은은한 채움(g~l), 묻는 중 = 빠른 숨쉬기(A~F), 실패 = 빨강(r),
// 멈춤 = 처음 HALT_DARK_MS 동안 꺼짐(.)
function aiBorder(c: Cube, now: number): string {
  const slot = Math.min(c.slot, 5);
  const look = c.mode === "ai" ? aiLook(c, now) : "idle";
  if (look === "run") return String.fromCharCode(97 + slot);
  if (look === "ask") return String.fromCharCode(65 + slot);
  if (look === "fail") return "r";
  if (look === "halt" && c.ai?.endedAt !== undefined && now - c.ai.endedAt < HALT_DARK_MS) return ".";
  return String(c.slot + 1);
}

// 숨쉬는 상태에서는 창 안쪽 칸도 같은 색으로 은은하게 숨쉰다: 일하는 중 g~l(느림), 묻는 중 G~L(빠름), 실패 R(빨강). 그 밖에는 비워 둔다
function aiInner(c: Cube, now: number): string {
  if (c.mode !== "ai") return ".";
  const look = aiLook(c, now);
  const slot = Math.min(c.slot, 5);
  if (look === "run") return String.fromCharCode(103 + slot);
  if (look === "ask") return String.fromCharCode(71 + slot);
  return look === "fail" ? "R" : ".";
}

export function padCells(s: Snapshot, wins: Geo[], now = Date.now()): string {
  const cell = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
  const taken = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const pick = s.picker?.kind === "window" ? s.picker : null;
  const lit = pick?.items[pick.index]?.id;
  // 앞에서부터 그려 앞이 덮은 칸은 뒤가 쓰지 않는다(안쪽 칸도 덮는다)
  const draw = ([x0, y0, x1, y1]: WinInfo["rect"], letter: string, inner = ".") => {
    const c0 = Math.max(0, Math.floor(x0 * COLS));
    const r0 = Math.max(0, Math.floor(y0 * ROWS));
    const c1 = Math.min(COLS - 1, Math.ceil(x1 * COLS - 1e-6) - 1);
    const r1 = Math.min(ROWS - 1, Math.ceil(y1 * ROWS - 1e-6) - 1);
    if (c1 < c0 || r1 < r0) return; // 주 모니터 밖
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (taken[r]![c]) continue;
        cell[r]![c] = r === r0 || r === r1 || c === c0 || c === c1 ? letter : inner;
        taken[r]![c] = true;
      }
  };
  // AI 칸은 창 어댑터가 모르는 앱의 AI 창 자리라 배치 사각형으로, 맨 앞에 그린다(앱이 그 칸에 띄운다)
  for (const c of s.cubes) {
    const p = s.layout.find((x) => x.window === aiCell(c.mac4));
    if (p) draw(p.rect, aiBorder(c, now), aiInner(c, now));
  }
  const front = [...wins].sort((a, b) => a.z - b.z);
  for (const g of front) {
    const w = s.windows.find((x) => x.id === g.hwnd);
    if (!w || !g.rect || g.minimized || !pickable(s, w)) continue;
    // AI 모드 큐브가 기억하는 창도 주인 색으로: 안 묶인 창(w)으로 그리면 놓아 묶을 수 있는 것처럼 보인다
    const owner = s.cubes.find((c) => c.window === w.id);
    draw(
      g.rect,
      pick && lit !== NONE && lit === w.id ? String.fromCharCode(65 + pick.slot) : owner ? String(owner.slot + 1) : "w",
    );
  }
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
