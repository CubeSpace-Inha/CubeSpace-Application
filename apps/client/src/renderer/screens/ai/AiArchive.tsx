import { useEffect, useState } from "react";
import type { AiHistoryItem, AiHistoryRecord, AiQuestion, AiRun, CubeSpaceApi, Slot } from "@cubespace/protocol";
import { errText } from "../../model/errText";
import "./AiArchive.css";

const STATUS: Record<AiHistoryItem["phase"], string> = {
  run: "진행 중",
  ask: "승인 대기",
  done: "완료",
  halt: "중지",
  fail: "실패",
  interrupted: "실행 중단",
};

function questions(entries: AiQuestion[]) {
  return (
    <dl className="aiArchiveQuestions" aria-label="작업 중 질문과 답변">
      {entries.map((entry) => (
        <div key={entry.id}>
          <dt>
            <small>{entry.stage} · 질문</small>
            {entry.question}
            {!!entry.attachmentNames?.length && <small>질문 첨부 · {entry.attachmentNames.join(", ")}</small>}
          </dt>
          <dd>{entry.answer ?? entry.error ?? "답변을 기다리는 중이에요."}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AiArchive({ api, slot, ai }: { api: CubeSpaceApi; slot?: Slot; ai?: AiRun | null }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<AiHistoryItem[] | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [record, setRecord] = useState<AiHistoryRecord | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const [result, detail] = await Promise.all([
          api.listAiHistory(slot ?? null, page),
          selected ? api.getAiHistory(selected) : null,
        ]);
        if (gone) return;
        setList(result.items);
        setMore(result.more);
        setRecord(detail);
        setError("");
        if (
          result.items.some((item) => item.phase === "run" || item.phase === "ask") ||
          detail?.questions.some((q) => !q.answer && !q.error)
        ) {
          timer = setTimeout(() => void refresh(), 3000);
        }
      } catch (e) {
        if (!gone) setError(errText(e));
      }
    }
    void refresh();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, slot, page, open, selected, ai?.id, ai?.phase, ai?.questions?.length]);
  return (
    <section className="aiArchive">
      {!!ai?.questions?.length && questions(ai.questions)}
      <button
        className="aiArchiveToggle"
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setPage(0);
          setSelected(null);
          setRecord(null);
          setList(null);
          setError("");
        }}
      >
        이전 작업 기록
      </button>
      {open && (
        <div className="aiArchivePanel">
          {error ? (
            <p role="alert">{error}</p>
          ) : !list ? (
            <p>기록을 불러오는 중이에요.</p>
          ) : list.length === 0 ? (
            <p>이 PC에 저장된 작업이 없어요.</p>
          ) : (
            <ul>
              {list.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-expanded={selected === item.id}
                    onClick={() => {
                      setSelected(selected === item.id ? null : item.id);
                      setRecord(null);
                    }}
                  >
                    <small>
                      {new Date(item.started).toLocaleString("ko-KR")} · 큐브 {item.cube} · {STATUS[item.phase]}
                    </small>
                    <strong>{item.task}</strong>
                  </button>
                  {selected === item.id && record?.id === item.id && (
                    <article aria-label="작업 상세 기록">
                      <strong>{record.name}</strong>
                      {record.unsaved && (
                        <p role="alert">기록을 디스크에 저장하지 못했어요. 앱을 닫으면 이 기록이 사라질 수 있어요.</p>
                      )}
                      <p>{record.task}</p>
                      {record.attachmentNames.length > 0 && <p>첨부 · {record.attachmentNames.join(", ")}</p>}
                      <ol>
                        {record.stages.map((stage, i) => (
                          <li key={i}>
                            <strong>{stage.title}</strong>
                            {!!stage.tasks?.length && (
                              <div>
                                <small>단계 요청</small>
                                <ul>
                                  {stage.tasks.map((task, index) => (
                                    <li key={index}>{task}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {stage.partial && stage.result === undefined && <small>중간 응답</small>}
                            <p>
                              {stage.result ?? stage.partial ?? (i > record.at ? "시작 전" : "기록된 결과가 없어요.")}
                            </p>
                          </li>
                        ))}
                      </ol>
                      {record.error && <p>{record.error}</p>}
                      {record.questions.length > 0 && questions(record.questions)}
                    </article>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(page > 0 || more) && (
            <nav aria-label="작업 기록 페이지">
              <button
                type="button"
                disabled={!page}
                onClick={() => {
                  setSelected(null);
                  setPage(page - 1);
                }}
              >
                앞 페이지
              </button>
              <span>{page + 1}</span>
              <button
                type="button"
                disabled={!more}
                onClick={() => {
                  setSelected(null);
                  setPage(page + 1);
                }}
              >
                다음 페이지
              </button>
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
