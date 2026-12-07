import { useLayoutEffect, useEffect, useRef, useState } from "react";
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
  source,
  choices,
  unavailable,
  onPick,
  onClose,
}: {
  source?: { palette: string[]; used: number[]; index: number; choose: (index: number) => void };
  choices?: string[];
  unavailable: string[];
  onPick: (hex: string) => void;
  onClose: () => void;
}) {
  const initial = source?.palette[source.index - 1]?.toUpperCase();
  const [choosingSource, setChoosingSource] = useState(false);
  const target = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const popup = ref.current;
    const palette = popup?.parentElement;
    const anchor = palette?.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded="true"]');
    if (!popup || !palette || !anchor) return;
    const containers: HTMLElement[] = [];
    for (let el = palette.parentElement; el; el = el.parentElement) {
      containers.push(el);
    }
    const place = () => {
      const bounds = palette.getBoundingClientRect();
      const button = anchor.getBoundingClientRect();
      let left = 0,
        right = window.innerWidth,
        upper = 0,
        lower = window.innerHeight;
      for (const el of containers) {
        const style = getComputedStyle(el);
        if (style.overflowX === "visible" && style.overflowY === "visible") continue;
        const box = el.getBoundingClientRect();
        if (style.overflowX !== "visible") {
          left = Math.max(left, box.left + el.clientLeft);
          right = Math.min(right, box.left + el.clientLeft + el.clientWidth);
        }
        if (style.overflowY !== "visible") {
          upper = Math.max(upper, box.top + el.clientTop);
          lower = Math.min(lower, box.top + el.clientTop + el.clientHeight);
        }
      }
      const width = 188,
        gap = 12,
        edge = 4;
      const side =
        bounds.left - left >= width + gap + edge
          ? "left"
          : right - bounds.right >= width + gap + edge
            ? "right"
            : "below";
      popup.dataset.side = side;
      const mid = button.top + button.height / 2;
      const top = Math.max(upper + edge, Math.min(mid - popup.offsetHeight / 2, lower - popup.offsetHeight - edge));
      popup.style.setProperty("--popup-top", top - bounds.top + "px");
      popup.style.setProperty("--tail-y", mid - top + "px");
      popup.style.setProperty("--tail-x", button.left + button.width / 2 - bounds.left + "px");
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(popup);
    observer?.observe(palette);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, []);
  useDialogFocus(ref, onClose);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || ref.current?.contains(e.target)) return;
      const trigger = e.target.closest('button[aria-haspopup="dialog"]');
      if (!trigger || !ref.current?.parentElement?.contains(trigger)) onClose();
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
          <button
            type="button"
            aria-label="기존 색 고르기"
            aria-pressed={choosingSource}
            onClick={() => setChoosingSource(true)}
          >
            <span>기존 색</span>
            <i role="img" aria-label={`기존 색 ${initial}`} style={{ backgroundColor: initial }} />
            <code>{initial}</code>
          </button>
          <LedIcon name="arrowRight" size={16} />
          <button
            ref={target}
            type="button"
            aria-label="새 색 고르기"
            aria-pressed={!choosingSource}
            onClick={() => setChoosingSource(false)}
          >
            <span>새 색</span>
            <i
              role="img"
              aria-label={`새 색 ${pending ?? "미선택"}`}
              style={{ backgroundColor: pending ?? undefined }}
              data-empty={!pending || undefined}
            />
            <code>{pending ?? "미선택"}</code>
          </button>
        </div>
      )}
      {choosingSource && source ? (
        <div className="ledSamples" role="group" aria-label="그림의 팔레트">
          {source.used.map((index) => {
            const hex = source.palette[index - 1];
            return (
              <button
                key={index}
                aria-label={`기존 색 ${index}, ${hex.toUpperCase()}`}
                aria-pressed={source.index === index}
                style={{ background: hex }}
                onClick={() => {
                  source.choose(index);
                  if (!pending) setPicker(toHsv(hex));
                  setChoosingSource(false);
                  target.current?.focus();
                }}
              />
            );
          })}
        </div>
      ) : (
        <>
          <div className="ledSamples">
            {(choices ?? NEXT_COLORS).map((hex) => (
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
          {!choices && (
            <button className="ledCustomColor" aria-expanded={custom} onClick={() => setCustom(!custom)}>
              <i />
              직접 고르기
              <LedIcon name="chevronDown" size={11} />
            </button>
          )}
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
        </>
      )}
      <footer>
        {!initial && (
          <>
            <i style={{ background: pending ?? "var(--sunk)" }} />
            <span>{pending ?? "—"}</span>
          </>
        )}
        <button
          disabled={choosingSource || !pending || pending === initial}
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
