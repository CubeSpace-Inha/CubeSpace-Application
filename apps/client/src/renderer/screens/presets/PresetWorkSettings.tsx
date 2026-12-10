import { useEffect, useState } from "react";
import { useOutletContext } from "react-router";
import { DEFAULT_STAGE_MINUTES, MAX_STAGE_MINUTES, type AiModel, type PresetSettings } from "@cubespace/protocol";
import type { LayoutContext } from "../../layout/AppLayout";
import { effortName } from "../../model/effort";
import { useAiModels } from "../../hooks/useAiModels";
import { errText } from "../../model/errText";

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
  const known = useAiModels(api);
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
  // 기본이 아닌 값만 한 줄로 모은다
  const others = [
    value.stageMinutes !== undefined && `제한 시간 ${value.stageMinutes}분`,
    value.readOnly && "읽기 전용",
    value.webSearch !== undefined && (value.webSearch ? "웹 검색 켬" : "웹 검색 끔"),
    value.autoSkills === false && "스킬 직접 선택",
  ].filter((x): x is string => !!x);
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
      <div className="presetWorkHead">
        <h4>작업 설정</h4>
        {editable && (
          <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            바꾸기
          </button>
        )}
      </div>
      <dl className="workSummary">
        <dt>모델</dt>
        <dd>
          {value.model ? ([...models, ...known].find((m) => m.model === value.model)?.name ?? value.model) : "자동"}
          {!value.model && <span className="dim"> 단계마다 골라요</span>}
        </dd>
        <dt>생각 세기</dt>
        <dd>
          {value.effort ? effortName(value.effort) : "자동"}
          {!value.effort && <span className="dim"> 단계마다 골라요</span>}
        </dd>
        <dt>작업 폴더</dt>
        <dd>{value.workDir ?? "자동"}</dd>
        <dt>그 밖</dt>
        <dd>
          {others.length ? others.join(" · ") : "자동"}
          {!others.length && <span className="dim"> 제한 시간 · 웹 검색 · 스킬 연결</span>}
        </dd>
      </dl>
      {open && editable && (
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
                  {effortName(e)}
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
