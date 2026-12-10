import { useId } from "react";
import { useEcho } from "../../hooks/useEcho";

// 실제로 달라지는 단계에만 서는 막대. 눈금(datalist)을 그리고, 끌면 가장 가까운 눈금으로 붙는다.
// 값은 단계(1 ~ steps)로 다루고 오른쪽에 "단계 / 전체"를 적는다
export function StepSlider({
  label,
  steps,
  value,
  onChange,
}: {
  label: string;
  steps: number;
  value: number;
  onChange: (step: number) => void;
}) {
  const [mine, setMine] = useEcho(value);
  const ticks = useId();
  return (
    <span className="stepslider">
      <input
        type="range"
        min={1}
        max={steps}
        step={1}
        list={ticks}
        value={mine}
        aria-label={label}
        aria-valuetext={`${mine} / ${steps}단계`}
        onChange={(e) => {
          const v = Number(e.target.value);
          setMine(v);
          onChange(v);
        }}
      />
      <datalist id={ticks}>
        {Array.from({ length: steps }, (_, i) => (
          <option key={i} value={i + 1} />
        ))}
      </datalist>
      <output>
        {mine} / {steps}
      </output>
    </span>
  );
}
