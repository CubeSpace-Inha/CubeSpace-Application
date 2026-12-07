import { useId } from "react";
import type { Converted, FrameAdjust } from "../model/imageToPic";
import { LedIcon } from "./LedIcon";
type Props = {
  c: Converted;
  shown: number;
  scope: "all" | number;
  own: Record<number, Partial<FrameAdjust>>;
  open: boolean;
  onToggle: () => void;
  onPick: (n: number) => void;
  onAll: () => void;
};
export function ImportDrawer({ c, shown, scope, own, open, onToggle, onPick, onAll }: Props) {
  const id = useId();
  return (
    <div className="importDrawer">
      <div className="importThumbs" id={id} hidden={!open}>
        {c.px.map((px, i) => (
          <button
            key={i}
            aria-label={`${i + 1}장`}
            aria-pressed={i === scope}
            data-shown={i === shown}
            data-edited={own[i] ? true : undefined}
            onClick={() => onPick(i)}
          >
            <span className="importThumb">
              {px.map((v, k) => (
                <i key={k} style={v ? { background: c.palette[v - 1] } : undefined} />
              ))}
            </span>
            {i + 1}
          </button>
        ))}
        {scope !== "all" && (
          <button className="importAll" onClick={onAll}>
            모든 장
          </button>
        )}
      </div>
      <button className="importToggle" aria-label="장 목록" aria-controls={id} aria-expanded={open} onClick={onToggle}>
        <LedIcon name="chevronDown" size={14} />
      </button>
    </div>
  );
}
