import { useState } from "react";
import type { LedPic } from "@cubespace/protocol";
import { recentColors, usedColors } from "../model/picEdit";
import { ColorAdd } from "./ColorAdd";
import { LedIcon } from "./LedIcon";
type Props = {
  pic: LedPic;
  color: number;
  colorHint: number;
  erasing: boolean;
  recent: string[];
  onPick: (n: number) => void;
  onChange: (index: number, hex: string) => void;
  onRemove: () => void;
  onAdd: (hex: string) => void;
};
export function LedPalette({ pic, color, colorHint, erasing, recent, onPick, onChange, onRemove, onAdd }: Props) {
  const [open, setOpen] = useState<number | "add" | null>(null);
  const editing = typeof open === "number";
  const hex = pic.palette[color - 1]?.toUpperCase(),
    used = usedColors(pic),
    extras = recentColors(pic, recent);
  return (
    <section className="ledPalette" aria-label="팔레트">
      <div className="ledCurrent" role="group" aria-label="고른 색">
        <button
          className="ledSwatch"
          style={{ background: hex }}
          data-empty={hex ? undefined : ""}
          aria-label="칠할 색 고르기"
          title="칠할 색 고르기"
          disabled={!!color && used.length === 15}
          aria-haspopup="dialog"
          aria-expanded={open === "add"}
          onClick={() => setOpen(open === "add" ? null : "add")}
        >
          {hex ? null : "+"}
          {!hex && colorHint > 0 && (
            <i key={colorHint} className="ledColorHint" aria-hidden="true">
              !
            </i>
          )}
        </button>
        <strong aria-live="polite">{hex ?? (colorHint ? "먼저 색을 선택하세요" : "색을 선택하세요")}</strong>
        {hex && (
          <button aria-label="이 색 빼기" onClick={onRemove}>
            <LedIcon name="trash" size={14} />
          </button>
        )}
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
              aria-pressed={!erasing && index > 0 && index === color}
              disabled={!index && used.length === 15}
              style={{ background: hex }}
              onClick={() => (index ? onPick(index) : onAdd(hex))}
            />
          ))}
        </div>
      </div>
      <button
        className="ledReplaceColor"
        aria-haspopup="dialog"
        aria-expanded={editing}
        disabled={used.length === 0}
        onClick={() => setOpen(editing ? null : used.includes(color) ? color : used[0])}
      >
        <LedIcon name="pen" size={14} />
        기존 색 교체
      </button>
      {open && (
        <ColorAdd
          key={editing ? "edit" : "add"}
          source={editing ? { palette: pic.palette, used, index: open, choose: setOpen } : undefined}
          choices={!editing && used.length === 15 ? used.map((n) => pic.palette[n - 1].toUpperCase()) : undefined}
          unavailable={
            editing || !color
              ? []
              : pic.palette.filter(
                  (_, i) => i + 1 === color || used.includes(i + 1) || extras.some((c) => c.index === i + 1),
                )
          }
          onClose={() => setOpen(null)}
          onPick={(hex) => {
            if (editing) onChange(open, hex);
            else onAdd(hex);
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}
