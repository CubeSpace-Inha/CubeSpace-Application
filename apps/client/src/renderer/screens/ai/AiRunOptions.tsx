import { useEffect, useState } from "react";
import { cubeModelEffort, type AiModel, type AiRunOptions as Options, type CubeSpaceApi } from "@cubespace/protocol";
import type { AiView } from "../../model/aiWindow";
import { effortName } from "../../model/effort";
import { errText } from "../../model/errText";

export function AiRunOptions({
  api,
  view,
  value,
  disabled,
  onChange,
}: {
  api: CubeSpaceApi;
  view: AiView;
  value?: Options;
  disabled: boolean;
  onChange: (options: Options) => void;
}) {
  const [models, setModels] = useState<AiModel[]>([]);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    api.listAiModels(retry > 0).then(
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
  }, [api, retry]);
  // 실제로 돌 값: 이번에 고른 것 → 지금 과정의 값 → 프리셋 값
  const stage = view.input;
  const running = view.ai?.phase === "run" || view.ai?.phase === "ask";
  const picked = value ?? (running ? view.ai?.override : undefined);
  const modelId = picked?.model ?? stage?.model ?? view.runSettings?.model ?? "";
  const model = models.find((m) => (modelId ? m.model === modelId : m.isDefault));
  const inherited = cubeModelEffort(model, view.effort) ?? model?.defaultEffort;
  const dialLabel = effortName(["low", "medium", "high"][view.effort]!);
  const effort = picked?.effort ?? stage?.effort ?? view.runSettings?.effort ?? "";
  const defaultModel = models.find((m) => m.isDefault);
  return (
    <>
      <select
        className="tag"
        aria-label="이번 작업 모델"
        value={modelId}
        disabled={disabled}
        onChange={(e) => onChange({ model: e.target.value || undefined })}
      >
        <option value="">{defaultModel?.name ?? "Codex 기본 모델"} · 기본</option>
        {modelId && !model && <option value={modelId}>{modelId}</option>}
        {models.map((m) => (
          <option key={m.model} value={m.model}>
            {m.name}
          </option>
        ))}
      </select>
      <select
        className="tag"
        aria-label="이번 작업 생각 세기"
        aria-current={view.effortEdit || undefined}
        disabled={disabled}
        value={effort}
        onChange={(e) => onChange({ model: modelId || undefined, effort: e.target.value || undefined })}
      >
        <option value="">생각 세기 {inherited ? effortName(inherited) : dialLabel} · 기본</option>
        {effort && !model?.efforts.includes(effort) && (
          <option disabled value={effort}>
            {effortName(effort)}
          </option>
        )}
        {model?.efforts.map((e) => (
          <option value={e} key={e}>
            생각 세기 {effortName(e)}
          </option>
        ))}
      </select>
      {view.effortEdit && <span className="tag">다이얼로 바꿔요</span>}
      {error && (
        <button type="button" className="tag" title={error} onClick={() => setRetry((i) => i + 1)}>
          모델 목록 다시 시도
        </button>
      )}
    </>
  );
}
