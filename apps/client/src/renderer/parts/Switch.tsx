import { useEcho } from "../hooks/useEcho";

// 스위치(시안 .sw). 누르면 그 자리에서 바뀌고 손잡이가 미끄러진다
export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const [on, setOn] = useEcho(checked);
  return (
    <button
      type="button"
      className="sw"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        setOn(!on);
        onChange(!on);
      }}
    />
  );
}
