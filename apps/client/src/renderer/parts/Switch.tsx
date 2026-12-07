import { useEcho } from "../hooks/useEcho";

// 스위치(시안 .sw). 누르면 그 자리에서 바뀌고 손잡이가 미끄러진다
export function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const [on, setOn] = useEcho(checked);
  return (
    <button
      type="button"
      className="sw"
      disabled={disabled}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        setOn(!on);
        onChange(!on);
      }}
    />
  );
}
