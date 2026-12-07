import { useRef } from "react";
import type { CubeSpaceApi, Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useFollowEnd } from "../hooks/useFollowEnd";
import { useSnapshot } from "../hooks/useSnapshot";
import { aiView, thinking } from "../model/aiWindow";
import { AiAsk } from "./ai/AiAsk";
import { AiEmpty, isEmptyState } from "./ai/AiEmpty";
import { AiFlowList } from "./ai/AiFlowList";
import { AiHead } from "./ai/AiHead";
import { AiInput } from "./ai/AiInput";
import { AiPipe } from "./ai/AiPipe";
import { AiRate } from "./ai/AiRate";
import "./AiScreen.css";

const NOTE = {
  done: "이어서 시킬 일을 적어 주세요.",
  halt: "멈췄어요. 여기까지 한 일은 남아 있어요.",
} as const;

// 큐브 칸에 뜨는 AI 창(?ai=<슬롯>). 머리 · 과정 줄 · 본문 · 입력칸. 창 크기가 곧 칸 크기라 가로로 넘치지 않는다
export function AiScreen({ api, shell, slot }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot }) {
  const { snapshot } = useSnapshot(api);
  const aim = useRef<HTMLDivElement>(null);
  useFollowEnd(aim);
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
      <div className="aim" ref={aim}>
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
        {ai && state !== "ready" && <AiFlowList flow={ai.flow} skills={snapshot.skills} thinking={thinking(ai)} />}
        {state === "ask" && ai?.ask && <AiAsk api={api} slot={slot} ask={ai.ask} />}
        {(state === "done" || state === "halt") && <p className="note">{NOTE[state]}</p>}
        {state === "fail" && (
          <>
            <p className="note">일하다 멈췄어요. 이어서 시킬 일을 적어 주세요.</p>
            {ai?.error && (
              <p className="note bad" role="alert">
                {ai.error}
              </p>
            )}
          </>
        )}
        {(state === "done" || state === "fail") &&
          ai &&
          snapshot.cloud.on &&
          ai.read.length > 0 &&
          // 서버로 보내는 평가라 클라우드가 꺼져 있으면 띄우지 않는다
          (ai.rated ? (
            <p className="note">평가를 보냈어요.</p>
          ) : (
            <AiRate api={api} slot={slot} ai={ai} skills={snapshot.skills} />
          ))}
      </div>
      <AiInput
        api={api}
        shell={shell}
        slot={slot}
        view={view}
        catalog={snapshot.skills}
        askInstall={snapshot.settings.prefs.askInstall}
      />
    </main>
  );
}
