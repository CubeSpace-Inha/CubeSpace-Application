import type { ShellApi } from "../../../shell";
import type { AiState } from "../../model/aiWindow";

type Kind = "noCodex" | "noAccount" | "noPreset";

const TEXT: Record<Kind, { h: string; p: string; btn: string; path: "/settings?group=ai" | "/presets" }> = {
  noCodex: {
    h: "이 PC에 Codex가 없어요",
    p: "Codex를 깐 뒤 앱을 다시 열면 이 창에서 GPT가 일해요.",
    btn: "설정 열기",
    path: "/settings?group=ai",
  },
  noAccount: {
    h: "ChatGPT 계정을 연결해 주세요",
    p: "계정을 연결하면 이 창에서 GPT가 프리셋대로 일해요.",
    btn: "설정 열기",
    path: "/settings?group=ai",
  },
  noPreset: {
    h: "큐브에 담은 프리셋이 없어요",
    p: "프리셋을 담으면 AI 모드에서 이 창이 그 프리셋으로 일해요.",
    btn: "프리셋 열기",
    path: "/presets",
  },
};

export const isEmptyState = (s: AiState): s is Kind => s === "noCodex" || s === "noAccount" || s === "noPreset";

// 쓸 수 없는 상태의 안내와 본 창으로 보내는 단추
export function AiEmpty({ kind, shell }: { kind: Kind; shell: ShellApi }) {
  const t = TEXT[kind];
  return (
    <div className="aiempty">
      <h3>{t.h}</h3>
      <p>{t.p}</p>
      <button type="button" className="btn pri" onClick={() => void shell.openMain(t.path)}>
        {t.btn}
      </button>
    </div>
  );
}
