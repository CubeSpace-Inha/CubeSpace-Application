import { useEffect, useState } from "react";
import { useOutletContext } from "react-router";
import { DEFAULT_STAGE_MINUTES, MAX_STAGE_MINUTES, type AiModel, type PresetSettings } from "@cubespace/protocol";
import type { LayoutContext } from "../../layout/AppLayout";
import { errText } from "../../model/errText";

const effortLabel: Record<string, string> = {
  none: "없음",
  minimal: "최소",
  low: "낮음",
  medium: "보통",
  high: "높음",
  xhigh: "매우 높음",
  max: "최대",
};

export function PresetWorkSettings({
  value = {},
  disabled,
  onChange,
}: {
  value?: PresetSettings;
  disabled?: boolean;
  onChange?: (patch: Partial<PresetSettings>) => void;
}) {
  const { api, shell, snapshot } = useOutletContext<LayoutContext>();
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<AiModel[]>([]);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const editable = !!onChange;
  useEffect(() => {
    if (!open || !editable) return;
    let active = true;
    api.listAiModels().then(
      (rows) => {
        if (active) {
          setModels(rows);
          setError("");
        }
      },
      (e: unknown) => {
        if (active) setError(errText(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, open, editable, retry]);
  const model = models.find((m) => (value.model ? m.model === value.model : m.isDefault));
  const pickFolder = async () => {
    try {
      const path = await shell?.pickFolder();
      if (path) onChange?.({ workDir: path });
    } catch (e) {
      setError(errText(e));
    }
  };
  return (
    <div className="presetWork">
      <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        작업 설정
      </button>
      {open && (
        <fieldset aria-label="Codex 작업 설정" disabled={disabled || !editable}>
          <label>
            모델
            <select
              value={value.model ?? ""}
              onChange={(e) => onChange?.({ model: e.target.value || undefined, effort: undefined })}
            >
              <option value="">Codex 기본 모델</option>
              {value.model && !models.some((m) => m.model === value.model) && <option>{value.model}</option>}
              {models.map((m) => (
                <option key={m.model} value={m.model}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            생각 세기
            <select value={value.effort ?? ""} onChange={(e) => onChange?.({ effort: e.target.value || undefined })}>
              <option value="">기본값 · 실행 시 큐브 설정</option>
              {Array.from(new Set([...(model?.efforts ?? []), ...(value.effort ? [value.effort] : [])])).map((e) => (
                <option key={e} value={e}>
                  {effortLabel[e] ?? e}
                </option>
              ))}
            </select>
          </label>
          <small>모델과 생각 세기는 실제 작업 실행에만 쓰여요.</small>
          {error && (
            <div role="alert">
              {error}{" "}
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setError("");
                  setRetry(retry + 1);
                }}
              >
                다시 시도
              </button>
            </div>
          )}
          <div className="workFolder">
            <label>
              작업 폴더
              <input
                value={value.workDir ?? ""}
                placeholder={snapshot.settings.prefs.workDir || "앱 기본 폴더"}
                onChange={(e) => onChange?.({ workDir: e.target.value || undefined })}
              />
            </label>
            {shell && editable && (
              <button type="button" className="btn sm" onClick={() => void pickFolder()}>
                폴더 선택
              </button>
            )}
          </div>
          <label>
            단계 제한 시간(분)
            <input
              type="number"
              min={1}
              max={MAX_STAGE_MINUTES}
              step={1}
              placeholder={String(DEFAULT_STAGE_MINUTES)}
              value={value.stageMinutes ?? ""}
              onChange={(e) => onChange?.({ stageMinutes: e.target.value === "" ? undefined : e.target.valueAsNumber })}
            />
          </label>
          <label>
            파일 권한
            <select
              value={value.readOnly ? "read" : "stage"}
              onChange={(e) => onChange?.({ readOnly: e.target.value === "read" || undefined })}
            >
              <option value="stage">단계별로 설정</option>
              <option value="read">모든 단계 읽기 전용</option>
            </select>
          </label>
          <label>
            실행 중 웹 검색
            <select
              value={value.webSearch === undefined ? "" : value.webSearch ? "on" : "off"}
              onChange={(e) => onChange?.({ webSearch: e.target.value === "" ? undefined : e.target.value === "on" })}
            >
              <option value="">앱 설정 따름</option>
              <option value="on">캐시된 자료 검색</option>
              <option value="off">끄기</option>
            </select>
          </label>
          <label>
            스킬 연결
            <select
              value={value.autoSkills === false ? "manual" : "auto"}
              onChange={(e) => onChange?.({ autoSkills: e.target.value === "manual" ? false : undefined })}
            >
              <option value="auto">단계에 맞게 자동 연결</option>
              <option value="manual">직접 선택</option>
            </select>
          </label>
        </fieldset>
      )}
    </div>
  );
}
