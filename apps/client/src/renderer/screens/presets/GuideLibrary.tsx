import { useEffect, useRef, useState } from "react";
import {
  guideContent,
  type CubeSpaceApi,
  type Guide,
  type GuideCommand,
  type GuideItem,
  type GuideShelf,
} from "@cubespace/protocol";
import { errText } from "../../model/errText";
import { LedIcon } from "../../parts/LedIcon";
import { GuideApplyForm } from "./GuideApplyForm";
import { TemplateCatalog } from "./TemplateCatalog";
import { TemplateArchiveDetail } from "./TemplateArchiveDetail";
import { GuideReader } from "./GuideReader";
import { GuideEditor } from "./GuideEditor";
import "./GuideLibrary.css";

const examples = [
  {
    name: "작업 원칙",
    body: "# 작업 원칙\n\n- 시작하기 전에 목표와 완료 조건을 확인해 줘.\n- 되돌리기 어려운 변경은 먼저 물어봐 줘.\n- 결과를 보고할 때 변경한 내용과 확인 방법을 함께 적어 줘.",
  },
  {
    name: "자료·근거 확인",
    body: "# 자료·근거 확인\n\n- 중요한 수치와 인용에는 원문 출처와 날짜를 붙여 줘.\n- 확인한 사실과 추측을 구분해 줘.\n- 자료가 서로 다르면 각각의 기준과 차이를 설명해 줘.",
  },
  {
    name: "문서 작성",
    body: "# 문서 작성\n\n- 독자가 내려야 할 결정과 결론을 첫 문단에 적어 줘.\n- 용어와 표기는 문서 전체에서 통일해 줘.\n- 마지막에 다음 행동과 담당자를 정리해 줘.",
  },
] as const;

export function GuideLibrary({
  api,
  defaultGuide,
  query = "",
}: {
  api: CubeSpaceApi;
  defaultGuide?: Guide;
  query?: string;
}) {
  const [shelf, setShelf] = useState<GuideShelf | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<Guide | null>(null);
  const [applying, setApplying] = useState<GuideItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const generation = useRef<symbol | null>(null);

  useEffect(() => {
    const version = Symbol();
    generation.current = version;
    void api.guideLibrary({ kind: "list" }).then(
      (s) => {
        if (version === generation.current) setShelf(s);
      },
      (e) => {
        if (version === generation.current) setListError(errText(e));
      },
    );
    return () => {
      generation.current = null;
    };
  }, [api, attempt]);

  const mine = shelf?.mine ?? [];
  const popular = [...(shelf?.popular ?? [])].sort((a, b) => b.imports - a.imports);
  const items = [...mine, ...popular];
  const selectedExample = examples.find((g) => g.name === selected);
  const example = selectedExample ?? examples[0];
  const item = selectedExample
    ? undefined
    : (items.find((g) => g.id === selected) ?? mine.find((g) => g.id === defaultGuide?.id) ?? items[0]);
  const own = !!item && mine.some((g) => g.id === item.id);
  const active = !!item && defaultGuide?.id === item.id;
  const editingPublished = !!draft && mine.some((g) => g.id === draft.id && g.published);

  async function run(work: (version: symbol) => Promise<void>) {
    const version = generation.current;
    if (pending.current || !version) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work(version);
    } catch (e) {
      if (version === generation.current) setError(errText(e));
    } finally {
      pending.current = false;
      if (version === generation.current) setBusy(false);
    }
  }

  function update(command: Exclude<GuideCommand, { kind: "list" }>) {
    void run(async (version) => {
      const next = await api.guideLibrary(command);
      if (version !== generation.current) return;
      setShelf(next);
      if (command.kind === "save") {
        setSelected(command.guide.id);
        setDraft(null);
        setNotice("지침을 저장했어요.");
      } else if (command.kind === "apply") {
        setSelected(command.target.id);
        setApplying(null);
        setNotice(`‘${command.target.name}’에 적용했어요.`);
      } else if (command.kind === "import") {
        const copy = next.mine.find((g) => !mine.some((m) => m.id === g.id));
        if (copy) setSelected(copy.id);
        setNotice(copy ? "내 지침에 비공개 사본을 저장했어요." : "이미 내 지침에 가져온 사본이 있어요.");
      } else {
        setNotice(command.published ? "공개 지침으로 공유했어요." : "공유를 해제했어요.");
      }
    });
  }

  function setDefault(value: Guide | null) {
    void run(async (version) => {
      await api.setDefaultGuide(value ? guideContent(value) : null);
      if (version === generation.current) setNotice(value ? "기본 지침을 지정했어요." : "기본 지침을 해제했어요.");
    });
  }

  function edit(value: Guide) {
    setError("");
    setNotice("");
    setDraft(value);
  }

  function choose(id: string) {
    setSelected(id);
    setError("");
    setNotice("");
  }

  function entry(g: Pick<Guide, "name" | "body">, id: string, meta: string) {
    const lines = g.body.split(/\r?\n/);
    const description =
      lines.find((line) => line.trim() && !/^\s*#/.test(line)) ?? lines.find((line) => line.trim()) ?? "";
    return { id, name: g.name, description: description.replace(/^\s*[-*#]+\s+/, ""), meta, keywords: g.body };
  }

  function back() {
    setSelected("");
    setDraft(null);
    setApplying(null);
    setError("");
    setNotice("");
  }

  return (
    <div className="guideLibrary">
      {defaultGuide && (listError || (shelf && !mine.some((g) => g.id === defaultGuide.id))) && (
        <div className="guideFallback">
          기본 사용 중 · {defaultGuide.name}
          <button type="button" className="btn sm" disabled={busy} onClick={() => setDefault(null)}>
            기본 해제
          </button>
        </div>
      )}
      {!shelf ? (
        <div className="guideLoad">
          {listError ? (
            <>
              <p role="alert">{listError}</p>
              <button
                className="btn sm"
                disabled={busy}
                onClick={() => {
                  setListError("");
                  setError("");
                  setAttempt(attempt + 1);
                }}
              >
                다시 불러오기
              </button>
            </>
          ) : (
            <p role="status">지침을 불러오는 중이에요.</p>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <>
          <TemplateCatalog
            selected={draft?.id ?? item?.id ?? example.name}
            opened={!!(selected || draft || applying)}
            locked={!!(busy || draft || applying)}
            title="전체 기본 지침"
            query={query}
            groups={[
              {
                name: "내 지침",
                entries: mine.map((g) =>
                  entry(
                    g,
                    g.id,
                    [defaultGuide?.id === g.id && "기본 사용 중", g.published ? "공개" : "비공개"]
                      .filter(Boolean)
                      .join(" · "),
                  ),
                ),
              },
              {
                name: "인기 공개 지침",
                entries: popular.map((g) => entry(g, g.id, "가져오기 " + g.imports.toLocaleString("ko-KR") + "회")),
              },
              { name: "작성 예시", entries: examples.map((g) => entry(g, g.name, "작성 예시")) },
            ]}
            onPick={choose}
            action={
              <button
                type="button"
                className="btn pri presetCreate"
                disabled={!!(busy || draft || applying)}
                onClick={() => edit({ id: crypto.randomUUID(), name: "", body: "" })}
              >
                <LedIcon name="plus" size={14} />새 지침
              </button>
            }
          >
            <TemplateArchiveDetail
              key={item?.id ?? example.name}
              title={draft ? "지침 편집" : applying ? "공개 지침 적용" : "기본 지침 상세"}
              busy={busy}
              onBack={back}
            >
              {applying ? (
                <GuideApplyForm
                  source={applying}
                  mine={mine}
                  defaultId={defaultGuide?.id}
                  busy={busy}
                  onApply={update}
                  onCancel={() => {
                    setApplying(null);
                    setError("");
                  }}
                />
              ) : draft ? (
                <GuideEditor
                  value={draft}
                  busy={busy}
                  published={editingPublished}
                  onChange={setDraft}
                  onCancel={() => {
                    setDraft(null);
                    setError("");
                  }}
                  onSave={(guide) => update({ kind: "save", guide })}
                />
              ) : (
                <>
                  <div className="guideDetailHead">
                    <small>
                      {item
                        ? own
                          ? item.published
                            ? "공개 · 내 지침"
                            : "비공개 · 내 지침"
                          : "다른 사용자의 공개 지침"
                        : "작성 예시"}
                    </small>
                    <h3>{item?.name ?? example.name}</h3>
                  </div>
                  <GuideReader
                    key={item?.id ?? example.name}
                    name={item?.name ?? example.name}
                    body={item?.body ?? example.body}
                  />
                  {own && (
                    <p className="guideHint">
                      {item.published
                        ? "다른 사용자가 이 지침을 가져갈 수 있어요."
                        : "공유하면 다른 사용자가 이름과 본문을 볼 수 있어요."}
                    </p>
                  )}
                  <div className="guideActions">
                    {!item ? (
                      <button
                        type="button"
                        className="btn sm pri"
                        onClick={() => edit({ id: crypto.randomUUID(), ...example })}
                      >
                        예시로 작성
                      </button>
                    ) : own ? (
                      <>
                        <button
                          type="button"
                          className="btn sm pri"
                          disabled={busy}
                          onClick={() => setDefault(active ? null : item)}
                        >
                          {active ? "기본 해제" : "기본으로 사용"}
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => edit(guideContent(item))}
                        >
                          지침 편집
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => update({ kind: "publish", id: item.id, published: !item.published })}
                        >
                          {item.published ? "공유 해제" : "공유하기"}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn sm pri"
                          disabled={busy}
                          onClick={() => {
                            setError("");
                            setNotice("");
                            setApplying(item);
                          }}
                        >
                          내 지침에 적용
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => update({ kind: "import", id: item.id })}
                        >
                          내 지침으로 가져오기
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
              {error && (
                <p className="guideError" role="alert">
                  {error}
                </p>
              )}
              <p className="guideNotice" role="status">
                {busy ? "반영하는 중이에요." : notice}
              </p>
            </TemplateArchiveDetail>
          </TemplateCatalog>
        </>
      )}
    </div>
  );
}
