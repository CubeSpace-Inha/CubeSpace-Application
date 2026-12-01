import type { CubeSpaceApi, Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useSnapshot } from "../hooks/useSnapshot";
import { aiView } from "../model/aiWindow";
import { AiAsk } from "./ai/AiAsk";
import { AiEmpty, isEmptyState } from "./ai/AiEmpty";
import { AiHead } from "./ai/AiHead";
import { AiInput } from "./ai/AiInput";
import { AiPipe } from "./ai/AiPipe";
import "./AiScreen.css";

const NOTE = {
  done: "이어서 시킬 일을 적어 주세요.",
  halt: "멈췄어요. 이어서 시킬 일을 적어 주세요.",
} as const;

// 큐브 칸에 뜨는 AI 창(?ai=<슬롯>). 머리 · 과정 줄 · 본문 · 입력칸. 창 크기가 곧 칸 크기라 가로로 넘치지 않는다
export function AiScreen({ api, shell, slot }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot }) {
  const { snapshot } = useSnapshot(api);
  if (!snapshot) return <main className="aiw" />;
  const view = aiView(snapshot, slot);
  if (!view.cube) return <main className="aiw" />;
  const { state, ai, stage } = view;

  if (isEmptyState(state))
    return (
      <main className="aiw" aria-label={`큐브 ${view.cube.name}의 AI 창`}>
        <AiHead view={view} />
        <AiEmpty kind={state} shell={shell} />
      </main>
    );

  const on = view.pipe.filter((p) => p.on);
  const many = on.length > 1;
  const span = many ? `${on[0]!.title}부터 ${on.at(-1)!.title}까지` : `${stage?.title ?? ""} 과정을`;

  return (
    <main className="aiw" aria-label={`큐브 ${view.cube.name}의 AI 창`}>
      <AiHead view={view} />
      <AiPipe pipe={view.pipe} />
      <div className="aim">
        {state === "ready" && (
          <div className="a">
            <p>
              ‘{view.name}’ 프리셋으로 {view.small ? "바로 할게요" : `${span}${many ? " 차례로" : ""} 맡을게요`}. 이번에
              할 일을 적어 주세요.
            </p>
            <h4 className="aicap">{view.small ? "맡기는 일" : `${stage?.title ?? ""}에서 맡기는 일`}</h4>
            <ul className="aitasks">
              {view.tasks.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        {/* Task 41: 일하는 흐름(.fsay · .fact · .fend · .fprev)이 여기 들어간다 */}
        {state === "ask" && ai?.ask && <AiAsk api={api} slot={slot} ask={ai.ask} />}
        {(state === "done" || state === "halt") && <p className="note">{NOTE[state]}</p>}
        {state === "fail" && (
          <p className="note">일하다 멈췄어요. {ai?.error ? `${ai.error}. ` : ""}이어서 시킬 일을 적어 주세요.</p>
        )}
      </div>
      <AiInput api={api} shell={shell} slot={slot} view={view} />
    </main>
  );
}
