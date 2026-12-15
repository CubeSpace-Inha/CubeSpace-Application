import { useLayoutEffect, useRef, useState } from "react";
import type { AiTemplate, CubeSpaceApi, Guide } from "@cubespace/protocol";
import { Seg } from "../../parts/Seg";
import { GuideLibrary } from "./GuideLibrary";
import { TemplateOverview } from "./TemplateOverview";
import { TemplateCatalog } from "./TemplateCatalog";
import { TemplateArchiveDetail } from "./TemplateArchiveDetail";
import { LedIcon } from "../../parts/LedIcon";
import { SaveAiTemplate } from "./SaveAiTemplate";

export function AiTemplatePicker({
  templates,
  recommended,
  current,
  defaultGuide,
  api,
  toast,
  busy,
  hasDraft,
  onPick,
  onDismiss,
}: {
  templates: AiTemplate[];
  recommended: AiTemplate[];
  current?: AiTemplate;
  defaultGuide?: Guide;
  api: CubeSpaceApi;
  toast: (message: string) => void;
  busy: boolean;
  hasDraft: boolean;
  onPick: (template?: AiTemplate) => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [section, setSection] = useState<"guides" | "stages">("guides");
  const [selected, setSelected] = useState("");
  const [queries, setQueries] = useState({ guides: "", stages: "" });
  const [replacement, setReplacement] = useState<"selected" | "blank" | null>(null);
  const groups = [
    ...(current ? [{ key: "current", label: "현재 프리셋", items: [current] }] : []),
    { key: "recommended", label: "추천 템플릿", items: recommended },
    { key: "saved", label: "내 템플릿", items: templates },
  ];
  const cardId = (key: string, t: AiTemplate) => (key === "current" ? key : key + ":" + t.name);
  const activeId =
    selected ||
    (recommended[0]
      ? cardId("recommended", recommended[0])
      : current
        ? "current"
        : templates[0]
          ? cardId("saved", templates[0])
          : "");
  const source = groups
    .flatMap((g) => g.items.map((t) => ({ id: cardId(g.key, t), template: t })))
    .find((x) => x.id === activeId)?.template;
  function choose(id: string) {
    setSelected(id);
    setReplacement(null);
  }
  function start(kind: "selected" | "blank") {
    if (busy) return;
    if (hasDraft) return setReplacement(kind);
    onPick(kind === "blank" ? undefined : source);
  }
  return (
    <dialog
      ref={dialog}
      className="skillLibrary templateDialog"
      aria-label="AI 템플릿"
      onCancel={(event) => {
        // Esc는 초안 교체 확인이 떠 있으면 그것만 닫고, 아니면 팝업을 닫는다
        event.preventDefault();
        if (replacement) setReplacement(null);
        else onDismiss();
      }}
    >
      <header className="skillLibraryHead">
        <h2>AI 템플릿</h2>
        <div className="templateSections">
          <Seg
            label="AI 템플릿 종류"
            options={[
              ["guides", "기본 지침"],
              ["stages", "과정 템플릿"],
            ]}
            value={section}
            onChange={setSection}
          />
        </div>
        <label className="archiveSearchBox">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            className="skillSearch"
            type="search"
            aria-label="템플릿 검색"
            placeholder={section === "guides" ? "이름이나 지침 내용으로 검색" : "이름이나 단계별 지시로 검색"}
            value={queries[section]}
            onChange={(e) => setQueries({ ...queries, [section]: e.target.value })}
          />
        </label>
        <button type="button" className="archiveClose" aria-label="닫기" onClick={onDismiss}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      <div className="guidePanel" hidden={section !== "guides"}>
        <GuideLibrary query={queries.guides} api={api} defaultGuide={defaultGuide} />
      </div>
      {section === "stages" && (
        <>
          <TemplateCatalog
            selected={activeId}
            opened={!!selected || !!replacement}
            locked={!!replacement}
            title="전체 과정 템플릿"
            query={queries.stages}
            groups={groups.map((g) => ({
              name: g.label,
              entries: g.items.map((t) => ({
                id: cardId(g.key, t),
                name: t.name || "이름 없는 초안",
                description: t.purpose,
                meta: t.stages.length + "단계",
                stages: t.stages.map((s) => s.title),
                keywords: [...t.priorities, ...t.stages.flatMap((s) => s.tasks)].join(" "),
              })),
            }))}
            onPick={choose}
            action={
              <button type="button" className="btn pri presetCreate" disabled={busy} onClick={() => start("blank")}>
                <LedIcon name="plus" size={14} />
                템플릿 직접 구성
              </button>
            }
          >
            {(source || replacement) && (
              <TemplateArchiveDetail key={activeId} title="과정 템플릿 상세" onBack={() => choose("")}>
                {source && (
                  <>
                    <TemplateOverview key={activeId} template={source} />
                    <div className="templateActions">
                      {activeId !== "current" && (
                        <button className="btn sm pri" disabled={busy} onClick={() => start("selected")}>
                          프리셋 만들기
                        </button>
                      )}
                      {!activeId.startsWith("saved:") && (
                        <SaveAiTemplate
                          key={activeId}
                          source={{ ...source, flags: [] }}
                          api={api}
                          toast={toast}
                          disabled={busy}
                          onSaved={(name) => choose("saved:" + name)}
                        />
                      )}
                    </div>
                  </>
                )}
                {replacement && (
                  <div className="templateReplace" role="group" aria-label="초안 교체">
                    <p>작성 중인 초안을 새 초안으로 바꿀까요?</p>
                    <button className="btn sm" onClick={() => setReplacement(null)}>
                      취소
                    </button>
                    <button
                      className="btn sm"
                      disabled={busy}
                      onClick={() => onPick(replacement === "blank" ? undefined : source)}
                    >
                      초안 바꾸기
                    </button>
                  </div>
                )}
              </TemplateArchiveDetail>
            )}
          </TemplateCatalog>
        </>
      )}
    </dialog>
  );
}
