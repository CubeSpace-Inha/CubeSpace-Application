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

export function cubeLed(s: Snapshot, c: Cube): LedCommand {
  const led = (glyph: LedCommand["glyph"], color: string): LedCommand => ({
    cubeId: c.mac4,
    glyph,
    color,
    blink: false,
  });
  if (c.mode === "ai") {
    // 패드 위에서 고치는 중이면 막대, AI가 묻는 중이면 깜빡이는 물음표
    if (c.xy && c.effortEdit) return led(effortRows(c.effort), AI_COLOR);
    if (c.xy && c.ai && (c.ai.phase === "ask" || c.ai.phase === "run")) {
      const asking = c.ai.phase === "ask";
      const glyph = asking && c.ai.ask?.kind !== "stage" ? "?" : String(Math.min(c.ai.at + 1, 9));
      return { ...led(glyph, AI_COLOR), blink: asking };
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
export function scene0For(s: Snapshot, c: Cube): LedPic | null {
  if (c.mode === "ai") {
    if (c.effortEdit || c.ai?.phase === "run" || c.ai?.phase === "ask") return null;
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

// 정규화 사각형 [x0, y0, x1, y1] → 패드 칸 사각형 [r0, c0, r1, c1](양 끝 포함). 주 모니터 밖이면 null
export function cellRect([x0, y0, x1, y1]: WinInfo["rect"]): [number, number, number, number] | null {
  const c0 = Math.max(0, Math.floor(x0 * COLS));
  const r0 = Math.max(0, Math.floor(y0 * ROWS));
  const c1 = Math.min(COLS - 1, Math.ceil(x1 * COLS - 1e-6) - 1);
  const r1 = Math.min(ROWS - 1, Math.ceil(y1 * ROWS - 1e-6) - 1);
  return c1 < c0 || r1 < r0 ? null : [r0, c0, r1, c1];
}

// 주 모니터를 24 × 16칸(행 우선, 첫 행 = 화면 위)에 늘려 그린다. wins = 창 자리 · 앞뒤(winLink)
export function padCells(s: Snapshot, wins: Geo[]): string {
  const cell = Array.from({ length: ROWS }, () => Array<string>(COLS).fill("."));
  const taken = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const pick = s.picker?.kind === "window" ? s.picker : null;
  const lit = pick?.items[pick.index]?.id;
  // 앞에서부터 그려 앞이 덮은 칸은 뒤가 쓰지 않는다(안쪽 칸도 덮는다). letter가 null이면 테두리는 그리지 않고 칸만 덮는다
  const draw = (rect: WinInfo["rect"], letter: string | null) => {
    const box = cellRect(rect);
    if (!box) return; // 주 모니터 밖
    const [r0, c0, r1, c1] = box;
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (taken[r]![c]) continue;
        if (letter && (r === r0 || r === r1 || c === c0 || c === c1)) cell[r]![c] = letter;
        taken[r]![c] = true;
      }
  };
  // AI 칸은 창 어댑터가 모르는 앱의 AI 창 자리라 배치 사각형으로, 맨 앞에 그린다(앱이 그 칸에 띄운다)
  for (const c of s.cubes) {
    const p = s.layout.find((x) => x.window === aiCell(c.mac4));
    if (p) draw(p.rect, String(c.slot + 1));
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
