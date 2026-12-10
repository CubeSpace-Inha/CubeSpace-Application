import { useRef } from "react";
import { aiApproval, type CubeSpaceApi, type Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useTheme } from "../hooks/useTheme";
import { useFollowEnd } from "../hooks/useFollowEnd";
import { useSnapshot } from "../hooks/useSnapshot";
import { aiView, thinking } from "../model/aiWindow";
import { actVerb } from "../model/aiFlow";
import { AiArchive } from "./ai/AiArchive";
import { AiAsk } from "./ai/AiAsk";
import { AiEmpty, isEmptyState } from "./ai/AiEmpty";
import { AiFlowList } from "./ai/AiFlowList";
import { AiPipe } from "./ai/AiPipe";
import { AiHead } from "./ai/AiHead";
import { AiInput } from "./ai/AiInput";
import { AiRate } from "./ai/AiRate";
import "./AiScreen.css";

const NOTE = {
  done: "이어서 시킬 일을 적어 주세요.",
  halt: "멈췄어요. 여기까지 한 일은 남아 있어요.",
} as const;

// 큐브 칸에 뜨는 AI 창(?ai=<슬롯>). 머리 · 과정 줄 · 본문 · 입력칸. 창 크기가 곧 칸 크기라 가로로 넘치지 않는다
export function AiScreen({ api, shell, slot }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot }) {
  useTheme();
  const { snapshot } = useSnapshot(api);
  const aim = useRef<HTMLDivElement>(null);
  useFollowEnd(aim);
  if (!snapshot) return <main className="aiw" />;
  const view = aiView(snapshot, slot);
  if (!view.cube) return <main className="aiw" />;
  const { state, ai } = view;
  const openLink = (href: string) => void shell.openLink(href); // http · https만 main이 연다
  const approval = state === "ask" && ai?.ask ? aiApproval(ai) : null;

  const busy =
    ai?.phase === "run" ? ai.flow.findLast((f) => (f.kind === "act" || f.kind === "skill") && f.busy) : undefined;
  const activity =
    busy?.kind === "act"
      ? `${busy.text} · ${actVerb(busy.verb, true)}`
      : busy?.kind === "skill"
        ? `${snapshot.skills.find((s) => s.id === busy.skill)?.name ?? busy.skill} 스킬 읽는 중`
        : null;
  const flow = ai?.flow ?? [];
  const latest = flow.findLast((f) => f.kind === "say" || f.kind === "end");
  const finished = flow.filter((f) => f.kind === "prev");
  const history = flow.filter((f) => f !== latest && f.kind !== "prev");

  return (
    <main className="aiw" aria-label={`큐브 ${view.cube.name}의 AI 창`}>
      <AiHead view={view} onClose={shell.closeAiWindow} />
      <AiPipe pipe={view.pipe} />
      <div className="aiWorkspace" data-state={state}>
        {isEmptyState(state) ? (
          <div className="aiEmptyWorkspace">
            <AiEmpty kind={state} shell={shell} />
            <AiArchive api={api} slot={slot} />
          </div>
        ) : (
          <div className="aiDesk">
            {activity && (
              <div className="aiActivity" role="status">
                <small>현재 작업</small>
                <strong>{activity}</strong>
              </div>
            )}
            <div className="aim" ref={aim}>
              {state === "ready" && <h1 className="aiPrompt">어떤 작업을 맡길까요?</h1>}
              {ai && (
                <div className="aiUserRequest">
                  <p>{ai.task}</p>
                  {!!ai.attachmentNames?.length && <small>첨부 · {ai.attachmentNames.join(", ")}</small>}
                </div>
              )}
              {finished.length > 0 && (
                <AiFlowList flow={finished} skills={snapshot.skills} thinking={false} onLink={openLink} />
              )}
              {ai && (latest || thinking(ai)) && (
                <AiFlowList
                  flow={latest ? [latest] : []}
                  skills={snapshot.skills}
                  thinking={thinking(ai)}
                  onLink={openLink}
                />
              )}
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
              {history.length > 0 && (
                <details className="aiHistory" key={ai?.task}>
                  <summary>작업 기록</summary>
                  <AiFlowList flow={history} skills={snapshot.skills} thinking={false} onLink={openLink} />
                </details>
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
              <AiArchive api={api} slot={slot} ai={ai} />
              {ai?.ask && approval && (
                <AiAsk key={JSON.stringify(approval)} api={api} slot={slot} ask={ai.ask} expected={approval} />
              )}
            </div>
            <AiInput
              api={api}
              shell={shell}
              slot={slot}
              view={view}
              catalog={snapshot.skills}
              askInstall={snapshot.settings.prefs.askInstall}
            />
          </div>
        )}
      </div>
    </main>
  );
}
