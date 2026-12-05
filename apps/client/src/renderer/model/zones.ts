import { cellOf, isAiCell, type Cube, type Snapshot } from "@cubespace/protocol";
import { PAD_COLS, PAD_ROWS } from "../cube/led";

// 패드 위 칸 자리: layout 사각형 → LED 칸(24 × 16). 창 칸은 배치 차례 색, AI 칸(ai:<mac4>)은 늘 --z4(시안 zcol)

export type Zone = {
  cube: Cube;
  cells: [c0: number, c1: number, r0: number, r1: number];
  color: string;
  lifted: boolean;
};

export function zones(s: Snapshot): Zone[] {
  const out: Zone[] = [];
  s.layout.forEach((p, i) => {
    // 칸 열쇠가 큐브의 것(창 모드는 맡은 창, AI 모드는 ai:<mac4>)인 큐브. 패드 밖 큐브는 칸이 없다
    const cube = s.cubes.find((c) => cellOf(c) === p.window);
    if (!cube?.xy) return;
    const [x0, y0, x1, y1] = p.rect;
    out.push({
      cube,
      cells: [
        Math.round(x0 * PAD_COLS),
        Math.round(x1 * PAD_COLS) - 1,
        Math.round(y0 * PAD_ROWS),
        Math.round(y1 * PAD_ROWS) - 1,
      ],
      color: isAiCell(p.window) ? "var(--z4)" : `var(--z${(i % 4) + 1})`,
      lifted: cube.state === "lifted",
    });
  });
  return out;
}

export const zoneColor = (s: Snapshot, c: Cube): string | null =>
  zones(s).find((z) => z.cube.name === c.name)?.color ?? null;
