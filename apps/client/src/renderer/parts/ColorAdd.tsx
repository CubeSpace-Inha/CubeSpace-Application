import { useEffect, useRef, useState } from "react";
import { NEXT_COLORS } from "../model/picEdit";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { HsvPicker } from "./HsvPicker";
import { LedIcon } from "./LedIcon";
function hsv(h: number, [s, v]: [number, number]) {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return ("#" + [5, 3, 1].map(channel).join("")).toUpperCase();
}
export function ColorAdd({
  unavailable,
  onPick,
  onClose,
}: {
  unavailable: string[];
  onPick: (hex: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !ref.current?.parentElement?.contains(e.target)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [onClose]);
  const [custom, setCustom] = useState(false),
    [pending, setPending] = useState<string | null>(null),
    [hue, setHue] = useState(210),
    [sv, setSv] = useState<[number, number]>([0.8, 0.9]);
  return (
    <div className="ledColorAdd" ref={ref} role="dialog" aria-label="색 추가">
      <header>
        <b>색 추가</b>
        <button aria-label="닫기" onClick={onClose}>
          <LedIcon name="close" size={12} />
        </button>
      </header>
      <div className="ledSamples">
        {NEXT_COLORS.map((hex) => (
          <button
            key={hex}
            aria-label={hex}
            style={{ background: hex }}
            aria-pressed={pending === hex}
            disabled={unavailable.some((c) => c.toUpperCase() === hex)}
            onClick={() => setPending(hex)}
          />
        ))}
      </div>
      <button className="ledCustomColor" aria-expanded={custom} onClick={() => setCustom(!custom)}>
        <i />
        직접 고르기
        <LedIcon name="chevronDown" size={11} />
      </button>
      {custom && (
        <HsvPicker
          hue={hue}
          sv={sv}
          onChange={(h, v) => {
            setHue(h);
            setSv(v);
            setPending(hsv(h, v));
          }}
        />
      )}
      <footer>
        <i style={{ background: pending ?? "var(--sunk)" }} />
        <span>{pending ?? "—"}</span>
        <button
          disabled={!pending}
          onClick={() => {
            if (pending) onPick(pending);
          }}
        >
          선택
        </button>
      </footer>
    </div>
  );
}
