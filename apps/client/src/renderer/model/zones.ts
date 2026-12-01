import type { Cube, Snapshot } from "@cubespace/protocol";
import { PAD_COLS, PAD_ROWS } from "../cube/led";

// 패드 위 창 자리: layout 사각형 → LED 칸(24 × 16)

export type Zone = {
  cube: Cube;
  cells: [c0: number, c1: number, r0: number, r1: number];
  color: string;
  lifted: boolean;
};

export function zones(s: Snapshot): Zone[] {
  const out: Zone[] = [];
  s.layout.forEach((p, i) => {
    const w = s.windows.find((x) => x.id === p.window);
    const cube = w && s.cubes.find((c) => c.name === w.owner);
    // AI 모드 큐브와 패드 밖 큐브는 창 자리가 없다
    if (!cube || cube.mode !== "window" || !cube.xy) return;
    const [x0, y0, x1, y1] = p.rect;
    out.push({
      cube,
      cells: [
        Math.round(x0 * PAD_COLS),
        Math.round(x1 * PAD_COLS) - 1,
        Math.round(y0 * PAD_ROWS),
        Math.round(y1 * PAD_ROWS) - 1,
      ],
      color: `var(--z${(i % 4) + 1})`,
      lifted: cube.state === "lifted",
    });
  });
  return out;
}

export const zoneColor = (s: Snapshot, c: Cube): string | null =>
  zones(s).find((z) => z.cube.name === c.name)?.color ?? null;
