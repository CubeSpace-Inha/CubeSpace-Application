import { useState } from "react";
import type { LedPic } from "@cubespace/protocol";
import { recentColors, usedColors } from "../model/picEdit";
import { ColorAdd } from "./ColorAdd";
import { LedIcon } from "./LedIcon";
type Props = {
  pic: LedPic;
  color: number;
  erasing: boolean;
  recent: string[];
  onPick: (n: number) => void;
  onChange: (hex: string) => void;
  onColorFocus: () => void;
  onColorBlur: () => void;
  onRemove: () => void;
  onAdd: (hex: string) => void;
};
export function LedPalette({
  pic,
  color,
  erasing,
  recent,
  onPick,
  onChange,
  onColorFocus,
  onColorBlur,
  onRemove,
  onAdd,
}: Props) {
  const [open, setOpen] = useState(false);
  const hex = pic.palette[color - 1].toUpperCase(),
    used = usedColors(pic),
    extras = recentColors(pic, recent);
  return (
    <section className="ledPalette" aria-label="팔레트">
      <div className="ledCurrent" role="group" aria-label="고른 색">
        <label style={{ background: hex }}>
          <input
            type="color"
            value={hex.toLowerCase()}
            aria-label="고른 색 바꾸기"
            onFocus={onColorFocus}
            onBlur={onColorBlur}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
        <span>
          고른 색<strong>{hex}</strong>
        </span>
        <button aria-label="이 색 빼기" disabled={pic.palette.length <= 1} onClick={onRemove}>
          <LedIcon name="trash" size={14} />
        </button>
      </div>
      <div className="ledColorSection">
        <header>
          사용 중<span>{used.length} / 15</span>
        </header>
        <div className="ledSamples">
          {used.map((n, i) => (
            <button
              key={n}
              aria-label={`색 ${n}`}
              title={`색 ${n}${i < 9 ? ` (${i + 1})` : ""}`}
              aria-pressed={!erasing && n === color}
              style={{ background: pic.palette[n - 1] }}
              onClick={() => onPick(n)}
            />
          ))}
        </div>
      </div>
      <div className="ledColorSection">
        <header>최근</header>
        <div className="ledSamples">
          {extras.map(({ hex, index }) => (
            <button
              key={hex + index}
              aria-label={index ? `색 ${hex}` : `최근 색 ${hex} 쓰기`}
              aria-pressed={!erasing && index === color}
              disabled={!index && used.length === 15}
              style={{ background: hex }}
              onClick={() => (index ? onPick(index) : onAdd(hex))}
            />
          ))}
        </div>
      </div>
      <button
        className="ledColorPlus"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={used.length === 15}
        onClick={() => setOpen(!open)}
      >
        <LedIcon name="plus" size={12} />색 추가
      </button>
      {open && (
        <ColorAdd
          unavailable={pic.palette.filter(
            (_, i) => i + 1 === color || used.includes(i + 1) || extras.some((c) => c.index === i + 1),
          )}
          onClose={() => setOpen(false)}
          onPick={(hex) => {
            onAdd(hex);
            setOpen(false);
          }}
        />
      )}
    </section>
  );
}
