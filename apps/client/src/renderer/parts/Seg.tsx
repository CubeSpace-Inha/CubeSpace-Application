import { useRef } from "react";
import { useGlide } from "../hooks/useGlide";

// 알약 모양 고르기(시안 .seg). 고른 것은 aria-pressed이고, 고른 조각이 미끄러져 옮겨 간다.
export function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string, number?])[];
  value: T;
  onChange: (v: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useGlide(ref, '[aria-pressed="true"]');
  return (
    <div ref={ref} className="seg" role="group" aria-label={label}>
      {options.map(([k, text, count]) => (
        <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>
          {text}
          {count !== undefined && <span className="segCount"> {count}</span>}
        </button>
      ))}
    </div>
  );
}
