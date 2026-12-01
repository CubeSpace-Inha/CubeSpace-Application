import { Seg } from "../../parts/Seg";
import { useEcho } from "../../hooks/useEcho";

// 설정에 쓰는 알약 고르기: 방금 고른 것을 스냅샷이 따라올 때까지 지킨다
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [mine, setMine] = useEcho(value);
  return (
    <Seg
      label={label}
      options={options}
      value={mine}
      onChange={(v) => {
        setMine(v);
        onChange(v);
      }}
    />
  );
}
