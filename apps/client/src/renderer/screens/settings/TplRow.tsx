import { useEffect, useRef } from "react";
import { useEcho } from "../../hooks/useEcho";
import { ease, from } from "../../parts/motion";
import { Row } from "./Row";

// 창 개수별 나누기 모양(시안 TPL · tplRow()). 모양은 [값, 글자, 사각형들의 [x, y, 너비, 높이]]. 고른 모양은 0.92배에서 튕기며 자리 잡는다
export function TplRow<T extends string>({
  title,
  shapes,
  value,
  onChange,
}: {
  title: string;
  shapes: readonly (readonly [T, string, readonly (readonly [number, number, number, number])[]])[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [mine, setMine] = useEcho(value);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else
      from(
        box.current?.querySelector('[aria-pressed="true"]') ?? null,
        { transform: "scale(.92)" },
        { duration: 400, easing: ease("back") },
      );
  }, [mine]);
  return (
    <Row title={title}>
      <div ref={box} className="tpl">
        {shapes.map(([k, text, rects]) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === mine}
            onClick={() => {
              setMine(k);
              onChange(k);
            }}
          >
            <svg viewBox="0 0 46 28" aria-hidden="true">
              {rects.map(([x, y, w, h]) => (
                <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} rx={2} />
              ))}
            </svg>
            {text}
          </button>
        ))}
      </div>
    </Row>
  );
}
