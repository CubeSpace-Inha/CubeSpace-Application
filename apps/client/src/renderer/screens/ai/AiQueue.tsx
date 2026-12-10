import type { AiQueued } from "@cubespace/protocol";

// 일하는 중에 보낸 글이 입력칸 위에 한 줄씩 기다리는 모습(시안 .queue). 멈춘 뒤에는 자동으로 가지 않으니 "지금 보내기"가 생긴다
export function AiQueue({
  items,
  running,
  onTakeBack,
  onRemove,
  onSendNow,
}: {
  items: AiQueued[];
  running: boolean;
  onTakeBack: (id: string) => void;
  onRemove: (id: string) => void;
  onSendNow: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="queue" aria-label="기다리는 요청">
      {items.map((q) => {
        const state = q.note ?? (running ? "지금 작업 끝나면 보냄" : null);
        return (
          <li key={q.id} className="qi">
            <p title={q.text}>{q.text}</p>
            {!!q.files?.length && (
              <span className="qf" role="img" aria-label={`첨부 ${q.files.length}개`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m9 13 6.4-6.4a2.1 2.1 0 0 1 3 3l-8.5 8.5a4.2 4.2 0 0 1-6-6l9-9a6 6 0 0 1 8.5 8.5l-8.8 8.8" />
                </svg>
                {q.files.length}
              </span>
            )}
            {state && <small>{state}</small>}
            {!running && (
              <button type="button" className="btn sm" onClick={() => onSendNow(q.id)}>
                지금 보내기
              </button>
            )}
            <button type="button" className="ib" aria-label="입력칸으로 꺼내기" onClick={() => onTakeBack(q.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
              </svg>
            </button>
            <button type="button" className="ib" aria-label="기다리는 요청 지우기" onClick={() => onRemove(q.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
