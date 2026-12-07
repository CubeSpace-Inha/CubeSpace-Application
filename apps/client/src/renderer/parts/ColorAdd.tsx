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
function toHsv(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b),
    delta = v - Math.min(r, g, b);
  let h = 0;
  if (delta) {
    if (v === r) h = (g - b) / delta;
    else if (v === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  return { h: (h * 60 + 360) % 360, sv: [v ? delta / v : 0, v] as [number, number] };
}
export function ColorAdd({
  initial,
  unavailable,
  onPick,
  onClose,
}: {
  initial?: string;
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
  const title = initial ? "기존 색 교체" : "칠할 색 고르기";
  const [custom, setCustom] = useState(false),
    [pending, setPending] = useState<string | null>(null),
    [picker, setPicker] = useState(() => (initial ? toHsv(initial) : { h: 210, sv: [0.8, 0.9] as [number, number] }));
  return (
    <div className="ledColorAdd" ref={ref} role="dialog" aria-label={title}>
      <header>
        <b>{title}</b>
        <button aria-label="닫기" onClick={onClose}>
          <LedIcon name="close" size={12} />
        </button>
      </header>
      {initial && (
        <div className="ledReplacePreview">
          <div>
            <span>기존 색</span>
            <i role="img" aria-label={`기존 색 ${initial}`} style={{ backgroundColor: initial }} />
            <code>{initial}</code>
          </div>
          <LedIcon name="arrowRight" size={16} />
          <div>
            <span>새 색</span>
            <i
              role="img"
              aria-label={`새 색 ${pending ?? "미선택"}`}
              style={{ backgroundColor: pending ?? undefined }}
              data-empty={!pending || undefined}
            />
            <code>{pending ?? "미선택"}</code>
          </div>
        </div>
      )}
      <div className="ledSamples">
        {NEXT_COLORS.map((hex) => (
          <button
            key={hex}
            aria-label={hex}
            style={{ background: hex }}
            aria-pressed={pending === hex}
            disabled={unavailable.some((c) => c.toUpperCase() === hex)}
            onClick={() => {
              setPending(hex);
              setPicker(toHsv(hex));
            }}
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
          hue={picker.h}
          sv={picker.sv}
          onChange={(h, v) => {
            setPicker({ h, sv: v });
            setPending(hsv(h, v));
          }}
        />
      )}
      <footer>
        {!initial && (
          <>
            <i style={{ background: pending ?? "var(--sunk)" }} />
            <span>{pending ?? "—"}</span>
          </>
        )}
        <button
          disabled={!pending || pending === initial}
          onClick={() => {
            if (pending) onPick(pending);
          }}
        >
          {initial ? "교체" : "선택"}
        </button>
      </footer>
    </div>
  );
}
