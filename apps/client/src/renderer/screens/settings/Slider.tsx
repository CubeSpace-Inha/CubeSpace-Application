import { useEcho } from "../../hooks/useEcho";

// 밝기 막대(시안 input[type=range]). 끄는 동안 값은 이 막대가 쥔다
export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [mine, setMine] = useEcho(value);
  return (
    <input
      type="range"
      min={5}
      max={100}
      value={mine}
      aria-label={label}
      onChange={(e) => {
        const v = Number(e.target.value);
        setMine(v);
        onChange(v);
      }}
    />
  );
}
