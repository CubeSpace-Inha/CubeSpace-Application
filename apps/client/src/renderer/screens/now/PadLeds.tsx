import { cellOf, type Snapshot } from "@cubespace/protocol";
import { outlineLeds, PAD_COLS, PAD_ROWS } from "../../cube/led";

const slotColors = ["#7c5cff", "#12b5d6", "#f0457a", "#ff8a1f", "#22c55e", "#eab308"];

// 사진 속 LED 면의 네 꼭짓점 사이에 칸을 놓아, 그림이 작아져도 모서리를 따라간다.
function point(col: number, row: number) {
  const u = col / PAD_COLS;
  const v = row / PAD_ROWS;
  const x = (33 + 354 * u) * (1 - v) + (163 + 393 * u) * v;
  const y = (144 - 90 * u) * (1 - v) + (334 - 109 * u) * v;
  return `${x.toFixed(1)},${y.toFixed(1)}`;
}

const dots = Array.from({ length: PAD_COLS * PAD_ROWS }, (_, i) => {
  const x = i % PAD_COLS;
  const y = Math.floor(i / PAD_COLS);
  return `M${point(x + 0.2, y + 0.2)}L${point(x + 0.8, y + 0.2)} ${point(x + 0.8, y + 0.8)} ${point(x + 0.2, y + 0.8)}Z`;
});
const unlit = dots.join("");

// 미리보기나 이전 코어의 스냅샷에는 실물 프레임이 없어 현재 배치의 윤곽을 쓴다.
function layoutCells(s: Snapshot) {
  const cells = Array<string>(dots.length).fill(".");
  for (const { window, rect } of s.layout) {
    const cube = s.cubes.find((c) => c.xy && cellOf(c) === window);
    if (cube) {
      const code = String(cube.slot + 1);
      for (const { i } of outlineLeds(rect, code, 1)) cells[i] = code;
    }
  }
  return cells.join("");
}

export function PadLeds({ snapshot }: { snapshot: Snapshot }) {
  const { pad } = snapshot;
  const frame = pad.session === "up" ? (pad.cells ?? layoutCells(snapshot)) : "";
  const paths = new Map<string, string>();
  for (let i = 0; i < dots.length; i++) {
    const code = frame[i];
    if (!code || code === ".") continue;
    paths.set(code, (paths.get(code) ?? "") + dots[i]);
  }
  return (
    <svg className="pad-led-layer" viewBox="0 0 600 400" aria-hidden="true">
      <path d="M33 144 387 54 556 225 163 334Z" fill="#202024" />
      <path d={unlit} fill="#303035" />
      <g opacity={snapshot.settings.prefs.padLed / 100}>
        {Array.from(paths, ([code, d]) => {
          const selected = code >= "A" && code <= "F";
          const color = selected ? slotColors[code.charCodeAt(0) - 65] : slotColors[Number(code) - 1];
          return (
            <path
              key={code}
              d={d}
              fill={color ?? (code === "r" ? "#ff383c" : "#ddd")}
              stroke={selected ? "#fff" : "none"}
              strokeWidth="2"
            />
          );
        })}
      </g>
    </svg>
  );
}
