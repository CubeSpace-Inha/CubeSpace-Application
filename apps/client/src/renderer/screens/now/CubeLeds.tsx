import type { Snapshot, Cube } from "@cubespace/protocol";
import { usePicFrame } from "../../hooks/usePicFrame";
import { faceOf } from "../../model/held";
import { pixelsOf } from "../../parts/Face";
const round = (n: number) => Math.round(n * 100) / 100;
const cubeTop = [
  [160.5, 35.7],
  [291.9, 98],
  [187.4, 185],
  [53.1, 118.4],
] as const;
const [[rearX, rearY], [rightX, rightY], [frontX, frontY], [leftX, leftY]] = cubeTop;
// A projective transform keeps each LED row aligned with the rim's vanishing point.
const rightEdgeX = rightX - frontX,
  leftEdgeX = leftX - frontX;
const rightEdgeY = rightY - frontY,
  leftEdgeY = leftY - frontY;
const skewX = rearX - rightX + frontX - leftX;
const skewY = rearY - rightY + frontY - leftY;
const determinant = rightEdgeX * leftEdgeY - leftEdgeX * rightEdgeY;
const perspectiveU = (skewX * leftEdgeY - leftEdgeX * skewY) / determinant;
const perspectiveV = (rightEdgeX * skewY - skewX * rightEdgeY) / determinant;

export function CubeLeds({ snapshot, cube }: { snapshot: Snapshot; cube: Cube }) {
  const { icon, pic, dim, brightness } = faceOf(snapshot, cube);
  const frame = usePicFrame(dim ? null : pic);
  const pixels = dim ? [] : pixelsOf(icon, pic, frame);
  const point = (x: number, y: number) => {
    const margin = 0.14,
      span = 1 - 2 * margin;
    const u = margin + (span * x) / 8,
      v = margin + (span * y) / 8;
    const right = u * (1 + perspectiveU),
      left = v * (1 + perspectiveV);
    const w = 1 + perspectiveU * u + perspectiveV * v;
    return [
      round((rearX * (1 - u - v) + rightX * right + leftX * left) / w),
      round((rearY * (1 - u - v) + rightY * right + leftY * left) / w),
    ].join(",");
  };

  const shapes = pixels.flatMap((fill, index) => {
    if (!fill) return [];
    const x = index % 8,
      y = Math.floor(index / 8);
    const points = [
      point(x + 0.17, y + 0.17),
      point(x + 0.83, y + 0.17),
      point(x + 0.83, y + 0.83),
      point(x + 0.17, y + 0.83),
    ];
    return [<polygon key={index} points={points.join(" ")} fill={fill} />];
  });
  return (
    <svg className="cube-led-layer" viewBox="0 0 350 350" aria-hidden="true">
      <g opacity={brightness * 0.7} filter="url(#bloom)">
        {shapes}
      </g>
      <g opacity={brightness}>{shapes}</g>
    </svg>
  );
}
