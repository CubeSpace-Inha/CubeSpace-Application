import { useEffect, useRef, useState } from "react";
import { aiApproval, type CubeSpaceApi, type Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useTheme } from "../hooks/useTheme";
import { useAiConversation } from "../hooks/useAiConversation";
import { useFollowEnd } from "../hooks/useFollowEnd";
import { useSnapshot } from "../hooks/useSnapshot";
import { aiView, thinking } from "../model/aiWindow";
import { actVerb } from "../model/aiFlow";
import { staleNote, turns } from "../model/conversation";
import { AiAsk } from "./ai/AiAsk";
import { AiConvList } from "./ai/AiConvList";
import { AiEmpty, isEmptyState } from "./ai/AiEmpty";
import { AiHead } from "./ai/AiHead";
import { AiInput } from "./ai/AiInput";
import { AiPipe } from "./ai/AiPipe";
import { AiRate } from "./ai/AiRate";
import { AiTurn } from "./ai/AiTurn";
import "./AiScreen.css";

const NOTE = {
  done: "이어서 시킬 일을 적어 주세요.",
  halt: "멈췄어요. 여기까지 한 일은 남아 있어요.",
} as const;

// 대화 목록을 접어 둔 상태는 큐브 창마다 기억한다
const foldKey = (slot: Slot) => `cubespace.aiList.${slot}`;

// 큐브 칸에 뜨는 AI 창(?ai=<슬롯>). 대화 목록 서랍 · 머리 · 과정 줄 · 이어지는 대화 · 입력칸. 창 크기가 곧 칸 크기라 가로로 넘치지 않는다
export function AiScreen({ api, shell, slot }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot }) {
  useTheme();
  const { snapshot } = useSnapshot(api);
  const aim = useRef<HTMLDivElement>(null);
  useFollowEnd(aim);
  const [folded, setFolded] = useState(() => localStorage.getItem(foldKey(slot)) === "1");
  const [overlay, setOverlay] = useState(false); // 좁은 창에서 겹쳐 연 서랍
  const [peekAt, setPeekAt] = useState<{ id: string; run?: string } | null>(null); // 일하는 중에 읽기만 하려고 연 다른 대화
  const [asked, setAsked] = useState(0); // /btw를 보낼 때마다 늘려 기록을 다시 읽는다

  const cube = snapshot?.cubes.find((c) => c.slot === slot);
  const run = cube?.ai;
  const running = run?.phase === "run" || run?.phase === "ask";
  // 큐브가 보는 대화(core가 정한다). 값이 없는 옛 스냅샷은 작업의 대화를 따른다
  const own = cube?.conversation !== undefined ? cube.conversation : run ? (run.conversation ?? run.id ?? null) : null;
  // 일이 끝나면(또는 다른 작업이 되면) 읽던 대화는 저절로 놓는다: 끝난 작업을 지우지 않고 큐브의 대화로 돌아온다
  const peek = running && peekAt?.run === run?.id ? peekAt!.id : null;
  const viewed = peek ?? own;
  const readOnly = peek !== null && peek !== own && running;
  const conv = useAiConversation(api, viewed, `${run?.id}:${run?.phase}:${run?.at}:${run?.questions?.length}:${asked}`);

  useEffect(() => {
    if (!overlay) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && setOverlay(false);
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [overlay]);

  if (!snapshot) return <main className="aiw" />;
  const view = aiView(snapshot, slot);
  if (!view.cube) return <main className="aiw" />;
  const { state, ai } = view;
  const openLink = (href: string) => void shell.openLink(href); // http · https만 main이 연다
  const live = ai && !readOnly && (peek === null || peek === own) ? ai : undefined; // 화면의 대화에 속한 지금 작업
  const list = turns(conv, live, view.cube.name);
  const approval = state === "ask" && live?.ask ? aiApproval(live) : null;

  const busy =
    live?.phase === "run" ? live.flow.findLast((f) => (f.kind === "act" || f.kind === "skill") && f.busy) : undefined;
  const activity =
    busy?.kind === "act"
      ? `${busy.text} · ${actVerb(busy.verb, true)}`
      : busy?.kind === "skill"
        ? `${snapshot.skills.find((s) => s.id === busy.skill)?.name ?? busy.skill} 스킬 읽는 중`
        : null;
  const last = list.at(-1);
  // 계정 · Codex · 프리셋이 없어도 저장된 대화는 읽는다. 새 작업만 입력칸 자리의 안내로 막는다
  const blocked = isEmptyState(state) ? state : null;
  const note =
    last && !live && !running && !readOnly && !blocked
      ? staleNote(last, {
          cube: view.cube.name,
          preset: view.name,
          scope: view.scope,
          workDir: view.runSettings?.workDir ?? snapshot.settings.prefs.workDir,
        })
      : null;

  const pick = (id: string) => {
    setOverlay(false);
    if (id === own) return setPeekAt(null);
    if (running) return setPeekAt({ id, run: run?.id });
    void api.openAiConversation(slot, id);
  };
  const fold = (on: boolean) => {
    if (on) localStorage.setItem(foldKey(slot), "1");
    else localStorage.removeItem(foldKey(slot));
    setFolded(on);
    setOverlay(false);
  };
  const create = () => {
    setPeekAt(null);
    setOverlay(false);
    void api.openAiConversation(slot, null);
  };

  return (
    <main className="aiw" aria-label={`큐브 ${view.cube.name}의 AI 창`}>
      <div className="aiRow">
        {folded && !overlay ? (
          <div className="aiRail">
            <button type="button" className="ib" aria-label="대화 목록 펼치기" onClick={() => fold(false)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 5h16v14H4zM9 5v14" />
              </svg>
            </button>
            <button type="button" className="ib" aria-label="새 대화" disabled={running} onClick={create}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
        ) : (
          <AiConvList
            api={api}
            current={viewed}
            refresh={`${run?.id}:${run?.phase}`}
            running={running}
            overlay={overlay}
            onPick={pick}
            onNew={create}
            onCollapse={() => fold(true)}
          />
        )}
        {overlay && <div className="dimmer" aria-hidden="true" onClick={() => setOverlay(false)} />}
        <div className="aiMain">
          <AiHead view={view} onClose={shell.closeAiWindow} onList={() => setOverlay(true)} />
          <AiPipe pipe={view.pipe} />
          {note && (
            <p className="banner" role="note">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
              <span>{note}</span>
            </p>
          )}
          <div className="aiWorkspace" data-state={state}>
            {blocked && !list.length ? (
              <div className="aiEmptyWorkspace">
                <AiEmpty kind={blocked} shell={shell} />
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
                  {state === "ready" && !viewed && <h1 className="aiPrompt">어떤 작업을 맡길까요?</h1>}
                  {list.map((t) => (
                    <AiTurn
                      key={t.id}
                      api={api}
                      shell={shell}
                      turn={t}
                      skills={snapshot.skills}
                      thinking={!!live && t.id === live.id && thinking(live)}
                      showCube={t.meta.cube !== view.cube!.name}
                      onLink={openLink}
                    />
                  ))}
                  {live && (state === "done" || state === "halt") && <p className="note">{NOTE[state]}</p>}
                  {live && state === "fail" && <p className="note">일하다 멈췄어요. 이어서 시킬 일을 적어 주세요.</p>}
                  {(state === "done" || state === "fail") &&
                    live &&
                    snapshot.cloud.on &&
                    live.read.length > 0 &&
                    // 서버로 보내는 평가라 클라우드가 꺼져 있으면 띄우지 않는다
                    (live.rated ? (
                      <p className="note">평가를 보냈어요.</p>
                    ) : (
                      <AiRate api={api} slot={slot} ai={live} skills={snapshot.skills} />
                    ))}
                </div>
                {readOnly ? (
                  <div className="aiBack">
                    <button type="button" className="btn pri" onClick={() => setPeekAt(null)}>
                      진행 중인 대화로 돌아가기
                    </button>
                  </div>
                ) : blocked ? (
                  <AiEmpty kind={blocked} shell={shell} />
                ) : (
                  <>
                    {live?.ask && approval && (
                      <AiAsk
                        key={JSON.stringify(approval)}
                        api={api}
                        slot={slot}
                        run={live}
                        expected={approval}
                        folder={view.folder}
                      />
                    )}
                    {/* 물음 카드가 떠 있는 동안 입력칸은 숨기기만 한다: 쓰던 글과 대기열이 사라지지 않게 */}
                    <div className="aiInputSlot" hidden={!!(live?.ask && approval)}>
                      <AiInput
                        api={api}
                        shell={shell}
                        slot={slot}
                        conversation={viewed}
                        view={view}
                        catalog={snapshot.skills}
                        askInstall={snapshot.settings.prefs.askInstall}
                        queue={(view.cube.queue ?? []).filter((q) => q.conversation === viewed)}
                        {...(live?.phase === "done" && live.suggestions && { suggestions: live.suggestions })}
                        {...(last && { btwRun: last.id })}
                        {...(last &&
                          !last.workDir && {
                            // 옛 기록은 답할 AI를 띄울 폴더를 몰라 core가 거절한다: 보내기 전에 흐리게 둔다
                            btwOff: "이 기록은 파일 위치를 몰라 물을 수 없어요",
                          })}
                        history={list.map((t) => t.task)}
                        drawerOpen={overlay}
                        onAsked={() => setAsked((n) => n + 1)}
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
