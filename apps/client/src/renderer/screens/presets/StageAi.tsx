import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AiModel, PresetSettings } from "@cubespace/protocol";
import { effortName, effortStops, nearestStop, resolveStageAi } from "../../model/effort";

const CHECK = (
  <svg className="stageCheck" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M5 10.5l3.2 3L15 7" />
  </svg>
);

const PREVIEW = 3; // 목록에 먼저 보이는 모델 수. 나머지는 "이전 모델"을 눌러야 보인다

// 단계의 모델 줄과 생각 세기 막대. 고른 값이 없는 칸은 프리셋 값, 그다음 기본 모델의 값을 보여 준다.
export function StageAi({
  stage,
  models,
  base,
  locked,
  onChange,
}: {
  stage: { model?: string; effort?: string };
  models: AiModel[];
  base?: PresetSettings;
  locked: boolean;
  onChange: (patch: { model?: string; effort?: string }) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const now = resolveStageAi(stage, base, models);
  const stops = effortStops(now.model?.efforts ?? []);
  const at = nearestStop(stops, now.effort);
  // 막대에 없는 세기도 실제 이름을 보인다. 손잡이만 가까운 칸에 놓고, 끌기 전에는 값을 바꾸지 않는다
  const label = effortName(now.effort ?? stops[at] ?? "");
  const picked = models.findIndex((m) => m.model === now.modelId);
  const shown = more || picked >= PREVIEW ? models : models.slice(0, PREVIEW);
  const menu = open && !locked && models.length > 0;

  const close = () => {
    setOpen(false);
    setMore(false);
  };
  useEffect(() => {
    if (!menu) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const choose = (m: AiModel) => {
    const keep = now.effort;
    const supported = keep !== undefined && effortStops(m.efforts).includes(keep) ? keep : m.defaultEffort;
    onChange({ model: m.model, ...(supported !== undefined && { effort: supported }) });
    close();
  };

  return (
    <div ref={root} className={menu ? "stageAi stageAiOpen" : "stageAi"}>
      <button
        type="button"
        className="stageModel"
        aria-haspopup="listbox"
        aria-expanded={menu}
        disabled={locked || models.length === 0}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="stageModelName">{now.model?.name ?? now.modelId ?? "기본 모델"}</span>
        <span className="stageEffort">{label}</span>
        {!locked && models.length > 0 && (
          <svg className="stageGt" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M8 5.5l4.5 4.5L8 14.5" />
          </svg>
        )}
      </button>
      {menu && (
        <div className="pick stageMenu" role="listbox" aria-label="모델">
          {shown.map((m) => (
            <button
              key={m.model}
              type="button"
              role="option"
              aria-selected={m.model === now.modelId}
              className={m.model === now.modelId ? "on" : undefined}
              onClick={() => choose(m)}
            >
              {m.model === now.modelId ? CHECK : <i />}
              <span>{m.name}</span>
            </button>
          ))}
          {shown.length < models.length && (
            <>
              <hr />
              <button type="button" className="sub" onClick={() => setMore(true)}>
                <i />
                <span>이전 모델</span>
                <svg className="stageGt" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M8 5.5l4.5 4.5L8 14.5" />
                </svg>
              </button>
            </>
          )}
        </div>
      )}
      {stops.length > 1 && (
        <div className="stageBar" style={{ "--i": at, "--n": stops.length - 1 } as CSSProperties}>
          <b />
          {stops.map((e, k) => (
            <i key={e} className={k <= at ? "on" : undefined} style={{ "--k": k } as CSSProperties} />
          ))}
          <u />
          <input
            type="range"
            min={0}
            max={stops.length - 1}
            step={1}
            value={at}
            disabled={locked}
            aria-label="생각 세기"
            aria-valuetext={label}
            onChange={(e) => onChange({ effort: stops[Number(e.target.value)] })}
          />
        </div>
      )}
    </div>
  );
}
