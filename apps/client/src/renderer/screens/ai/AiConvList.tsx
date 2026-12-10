import { Fragment, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AiConversationItem, CubeSpaceApi } from "@cubespace/protocol";
import { groupConversations, listStamp } from "../../model/conversation";
import { errText } from "../../model/errText";

const STATUS: Record<AiConversationItem["phase"], string> = {
  run: "진행 중",
  ask: "승인 대기",
  done: "완료",
  halt: "중지",
  fail: "실패",
  interrupted: "실행 중단",
};
const DOT: Record<AiConversationItem["phase"], string> = {
  run: "run",
  ask: "run",
  done: "ok",
  halt: "",
  fail: "bad",
  interrupted: "",
};
const SEARCH_DELAY = 250;
const POLL = 3000;

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

// 검색어와 맞는 부분(대소문자 무시)을 <mark>로 감싼다
function highlight(text: string, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return text;
  const at = text.toLowerCase().indexOf(q);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

// 대화 목록 서랍: 새 대화 · 검색 · 날짜 묶음 · 20개씩 더 보기 · 삭제. 진행 중 대화가 목록에 있으면 3초마다 다시 읽는다
export function AiConvList({
  api,
  current,
  refresh,
  running,
  overlay,
  onPick,
  onNew,
  onCollapse,
}: {
  api: CubeSpaceApi;
  current: string | null;
  refresh: string; // 이 값이 바뀌면(지금 작업이 시작 · 끝남) 목록을 다시 읽는다
  running: boolean; // 이 큐브가 일하는 중이면 새 대화를 열 수 없다
  overlay: boolean;
  onPick: (id: string) => void;
  onNew: () => void;
  onCollapse: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState<AiConversationItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [denied, setDenied] = useState<{ id: string; reason: string } | null>(null);

  useEffect(() => {
    if (typed === query) return;
    const timer = setTimeout(() => {
      setQuery(typed);
      setPages(1);
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [typed, query]);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    let busy = false; // 마지막으로 읽은 목록에 진행 중 대화가 있었나: 한 번 못 읽어도 계속 다시 읽는다
    async function read() {
      try {
        const got = await Promise.all(Array.from({ length: pages }, (_, p) => api.listAiConversations(query, p)));
        if (gone) return;
        // 새 대화가 생기면 쪽 경계가 밀려 같은 대화가 두 쪽에 걸릴 수 있어 id로 한 번만 둔다
        const seen = new Set<string>();
        const all = got.flatMap((g) => g.items).filter((i) => !seen.has(i.id) && !!seen.add(i.id));
        setItems(all);
        setMore(got.at(-1)!.more);
        setError("");
        busy = all.some((i) => i.phase === "run" || i.phase === "ask");
      } catch (e) {
        if (gone) return;
        setError(errText(e));
      }
      if (busy) timer = setTimeout(() => void read(), POLL);
    }
    void read();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, query, pages, refresh]);

  // 열린 항목 메뉴는 Esc나 바깥 누름으로 닫는다. Esc는 메뉴가 먼저 받고 겹침 서랍 · 멈추기까지 넘기지 않는다
  useEffect(() => {
    if (menu === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setMenu(null);
    };
    const press = (e: MouseEvent) => {
      if (!(e.target instanceof Element && e.target.closest(".cvPop, .cvMenu"))) setMenu(null);
    };
    document.addEventListener("keydown", key, true); // 캡처: 겹침 서랍의 Esc보다 먼저 받는다
    document.addEventListener("mousedown", press);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("mousedown", press);
    };
  }, [menu]);

  // 삭제 확인이 떠 있으면 Esc는 확인만 닫는다(멈추기 · 겹침 서랍까지 넘기지 않는다)
  useEffect(() => {
    if (confirm === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setConfirm(null);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [confirm]);

  // 목록 안에 초점이 있을 때의 Esc는 목록이 받는다: 검색어가 있으면 지우고, 없으면 초점을 뺀다.
  // 겹친 서랍이면 검색어 지우기 말고는 서랍 닫기(AiScreen)에 넘긴다
  const onKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.target instanceof HTMLInputElement && e.target.type === "search" && typed) {
      e.preventDefault();
      setTyped("");
      return;
    }
    if (overlay) return;
    e.preventDefault();
    if (e.target instanceof HTMLElement) e.target.blur();
  };

  const remove = (id: string) =>
    api.deleteAiConversation(id).then(
      () => {
        setConfirm(null);
        setItems((list) => list?.filter((i) => i.id !== id) ?? null);
      },
      (e: unknown) => {
        setConfirm(null);
        setDenied({ id, reason: errText(e) });
      },
    );

  const groups = groupConversations(items ?? []);
  return (
    <nav className="drw" aria-label="대화 목록" data-overlay={overlay ? "true" : undefined} onKeyDown={onKey}>
      <div className="drwHead">
        <h2>대화</h2>
        <button
          type="button"
          className="ib"
          aria-label="새 대화"
          disabled={running}
          title={running ? "일하는 중에는 새 대화를 열 수 없어요" : undefined}
          onClick={onNew}
        >
          {icon("M12 5v14M5 12h14")}
        </button>
        <button type="button" className="ib drwFold" aria-label="대화 목록 접기" onClick={onCollapse}>
          {icon("M4 5h16v14H4zM9 5v14")}
        </button>
      </div>
      <label className="srch">
        {icon("M20 20l-4.5-4.5M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0z")}
        <input
          type="search"
          aria-label="대화 검색"
          placeholder="대화 검색"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <div className="drwList">
        {error ? (
          <p role="alert" className="drwNote">
            {error}
          </p>
        ) : !items ? (
          <p className="drwNote">대화를 불러오는 중이에요.</p>
        ) : items.length === 0 ? (
          <p className="drwNote">{query.trim() ? "찾는 대화가 없어요" : "아직 대화가 없어요"}</p>
        ) : (
          <>
            {query.trim() && <p className="grp">검색 결과{more ? "" : ` ${items.length}개`}</p>}
            {groups.map((g) => (
              <Fragment key={g.name}>
                {!query.trim() && <p className="grp">{g.name}</p>}
                {g.items.map((item) => (
                  <div key={item.id} className="cvRow">
                    {confirm === item.id ? (
                      <div className="cvAsk">
                        <p>삭제할까요? 되돌릴 수 없어요</p>
                        <button type="button" className="btn sm" onClick={() => void remove(item.id)}>
                          삭제
                        </button>
                        <button type="button" className="btn sm" onClick={() => setConfirm(null)}>
                          취소
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="cv"
                          aria-current={item.id === current ? "true" : undefined}
                          onClick={() => onPick(item.id)}
                        >
                          <b>{highlight(item.title, query)}</b>
                          <small>
                            <i className={`dot ${DOT[item.phase]}`} />
                            {[
                              "큐브 " + item.cube,
                              STATUS[item.phase],
                              item.phase === "run" ? "" : listStamp(item.updated),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </button>
                        <button
                          type="button"
                          className="ib cvMenu"
                          aria-label={`${item.title} 메뉴`}
                          aria-haspopup="menu"
                          aria-expanded={menu === item.id}
                          onClick={() => {
                            setDenied(null);
                            setMenu(menu === item.id ? null : item.id);
                          }}
                        >
                          {icon("M5 12h.01M12 12h.01M19 12h.01")}
                        </button>
                        {menu === item.id && (
                          <div className="cvPop" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenu(null);
                                setConfirm(item.id);
                              }}
                            >
                              삭제
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    {denied?.id === item.id && (
                      <p role="alert" className="cvDenied">
                        {denied.reason}
                      </p>
                    )}
                  </div>
                ))}
              </Fragment>
            ))}
            {more && (
              <button type="button" className="drwMore" onClick={() => setPages(pages + 1)}>
                더 보기
              </button>
            )}
          </>
        )}
      </div>
    </nav>
  );
}
