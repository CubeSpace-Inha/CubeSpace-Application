type Props = {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  display: string;
  changed: boolean;
  disabled?: boolean;
  onChange: (v: number) => void;
  onReset: () => void;
};
export function ThinSlider({
  id,
  label,
  min,
  max,
  value,
  step = 1,
  display,
  changed,
  disabled,
  onChange,
  onReset,
}: Props) {
  const percent = (100 * (Math.max(min, Math.min(value, max)) - min)) / (max - min || 1) + "%";
  return (
    <div className="thin" onDoubleClick={() => !disabled && onReset()}>
      <label htmlFor={id}>{label}</label>
      <div className="thinTrack">
        <i />
        <i style={{ width: percent }} />
        <input
          type="range"
          id={id}
          min={min}
          max={max}
          value={value}
          step={step}
          disabled={disabled}
          aria-valuetext={display}
          onChange={(e) => onChange(e.target.valueAsNumber)}
        />
        <b style={{ left: `calc(${percent} - 2px)` }} />
      </div>
      <span data-changed={changed}>{display}</span>
    </div>
  );
}
