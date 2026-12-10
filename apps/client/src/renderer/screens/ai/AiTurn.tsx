import type { CubeSpaceApi, Skill } from "@cubespace/protocol";
import type { ShellApi } from "../../../shell";
import { useAiFiles } from "../../hooks/useAiFiles";
import { duration, processCount, stamp, type Turn } from "../../model/conversation";
import { AiFileChips } from "./AiFileChips";
import { AiFilePreview } from "./AiFilePreview";
import { AiFlowList } from "./AiFlowList";
import { Markdown } from "./Markdown";

const COPY = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 9h10v10H9zM5 15V5h10" />
  </svg>
);

// 대화의 한 차례: 요청(제목) · 메타 · 과정 · 답. 일하는 중이면 과정이 펼쳐진 채 흐르고, 끝나면 접힌 "과정 n개"와 답이 남는다
export function AiTurn({
  api,
  shell,
  turn,
  skills,
  thinking,
  showCube,
  onLink,
}: {
  api: CubeSpaceApi;
  shell: ShellApi;
  turn: Turn;
  skills: Skill[];
  thinking: boolean;
  showCube: boolean; // 이 창의 큐브가 아닌 큐브가 한 작업이면 큐브 이름을 보인다
  onLink: (href: string) => void;
}) {
  const files = useAiFiles(api, shell, turn);
  const live = turn.phase === "run" || turn.phase === "ask";
  const n = processCount(turn);
  const meta = [turn.meta.preset, turn.meta.range, stamp(turn.meta.at), showCube && `큐브 ${turn.meta.cube}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="turn">
      <h2 className="turnTask">{turn.task}</h2>
      {!!turn.attachments.length && <small className="turnFiles">첨부 · {turn.attachments.join(", ")}</small>}
      <span className="meta">{meta}</span>
      {live ? (
        <AiFlowList flow={turn.flow} skills={skills} thinking={thinking} onLink={onLink} />
      ) : (
        n > 0 && (
          <details className="proc">
            <summary>
              과정 {n}개{turn.elapsedMs !== undefined && ` · ${duration(turn.elapsedMs)}`}
            </summary>
            <AiFlowList flow={turn.flow} skills={skills} thinking={false} onLink={onLink} />
          </details>
        )
      )}
      {turn.answer !== undefined && (
        <div className="ans">
          <Markdown text={turn.answer} onLink={onLink} paths={files.paths} onPath={(p) => void files.open(p)} />
          <button
            type="button"
            className="ib"
            aria-label="답 복사"
            onClick={() => void navigator.clipboard.writeText(turn.answer!)}
          >
            {COPY}
          </button>
        </div>
      )}
      <AiFileChips
        files={turn.files}
        openable={!!turn.workDir}
        error={files.preview ? "" : files.error}
        onOpen={(p) => void files.open(p)}
      />
      {files.preview && (
        <AiFilePreview
          path={files.preview.path}
          text={files.preview.text}
          error={files.error}
          onLink={onLink}
          onEditor={() => void files.openInEditor(files.preview!.path)}
          onClose={files.closePreview}
        />
      )}
      {turn.questions.length > 0 && (
        <dl className="turnQuestions" aria-label="작업 중 질문과 답변">
          {turn.questions.map((q) => (
            <div key={q.id}>
              <dt>
                <small>{q.stage} · 질문</small>
                {q.question}
                {!!q.attachmentNames?.length && <small>질문 첨부 · {q.attachmentNames.join(", ")}</small>}
              </dt>
              <dd>{q.answer ?? q.error ?? "답변을 기다리는 중이에요."}</dd>
            </div>
          ))}
        </dl>
      )}
      {turn.unsaved && (
        <p className="note bad" role="alert">
          기록을 디스크에 저장하지 못했어요. 앱을 닫으면 이 기록이 사라질 수 있어요.
        </p>
      )}
      {turn.error && (
        <p className="note bad" role="alert">
          {turn.error}
        </p>
      )}
    </section>
  );
}
