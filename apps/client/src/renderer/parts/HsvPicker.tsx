type Props = { hue: number; sv: [number, number]; onChange: (h: number, sv: [number, number]) => void };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function HsvPicker({ hue, sv, onChange }: Props) {
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onChange(hue, [clamp((e.clientX - r.left) / r.width), clamp(1 - (e.clientY - r.top) / r.height)]);
  };
  return (
    <div className="ledHsv">
      <div
        aria-label="채도와 밝기"
        role="group"
        aria-description="좌우 화살표로 채도, 위아래 화살표로 밝기 조절"
        tabIndex={0}
        className="ledSv"
        style={{ backgroundColor: `hsl(${hue} 100% 50%)` }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
        }}
        onKeyDown={(e) => {
          const x = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
            y = Number(e.key === "ArrowUp") - Number(e.key === "ArrowDown");
          if (x || y) {
            e.preventDefault();
            onChange(hue, [clamp(sv[0] + x / 50), clamp(sv[1] + y / 50)]);
          }
        }}
      >
        <i style={{ left: sv[0] * 100 + "%", top: (1 - sv[1]) * 100 + "%" }} />
      </div>
      <input
        className="ledHue"
        aria-label="색상"
        type="range"
        min={0}
        max={360}
        value={hue}
        onChange={(e) => onChange(e.target.valueAsNumber, sv)}
      />
    </div>
  );
}
