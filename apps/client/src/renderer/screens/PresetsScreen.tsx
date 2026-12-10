import { useEffect, useRef, useState } from "react";
import type { AiTemplate, Usage, PresetMessage, ReviewItem } from "@cubespace/protocol";
import { useOutletContext, useSearchParams } from "react-router";
import { NEW_DRAFT, useDraft, type DraftState } from "../layout/DraftContext";
import type { LayoutContext } from "../layout/AppLayout";
import { addTask, isBuilding, LIMITS, stepsOf, toDraft, toUsageDraft, withSkill, type Draft } from "../model/draft";
import { answerPrefix } from "../model/reviewAnswer";
import { errText } from "../model/errText";
import { recommendedTemplates } from "../model/recommendedTemplates";
import { presetGroups } from "../model/presets";
import { rise } from "../parts/motion";
import { usePresetDrag } from "../hooks/usePresetDrag";
import { AiTemplatePicker } from "./presets/AiTemplatePicker";
import { PresetLib } from "./presets/PresetLib";
import { PresetSkillArchive } from "./presets/PresetSkillArchive";
import { Sheet } from "./presets/Sheet";
import { Talk } from "./presets/Talk";
import "./PresetsScreen.css";

// 프리셋(시안 lib() · talk() · sheet()): 목록 | 대화 | 프리셋 세 칸. 열어 둔 프리셋(id 또는 "draft")과 고른 범위를 이 화면이 쥔다.
// 초안과 대화는 DraftContext가 쥐어서 다른 화면에 다녀와도 남는다. 지금 화면의 프리셋 바에서 ?open=<id>로 오면 그 프리셋이 열려 있다.
const APPLY_PREFIX = "검토 의견 적용: ";

export function PresetsScreen() {
  const { snapshot: s, api, toast } = useOutletContext<LayoutContext>();
  const { state, set, get } = useDraft();
  const [params] = useSearchParams();
  const open = params.get("open");
  const [picked, setPicked] = useState<string | null>(open ?? "draft");
  const [savedStages, setSavedStages] = useState<Record<string, string>>({});
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templateFrame = s.frames.find((f) => f.id === "quick" && !f.hidden) ?? s.frames.find((f) => !f.hidden);
  const [archive, setArchive] = useState(false);
  const [scope, setScope] = useState("all");

  const root = useRef<HTMLDivElement>(null);
  const now = useRef(s); // 저장을 기다리는 동안 바뀐 큐브 자리를 읽을 때 쓴다
  useEffect(() => {
    now.current = s;
  });
  const wantFocus = useRef(!open && !state.draft && !isBuilding(state));
  // 이미 이 화면에 있을 때 ?open=이 바뀌어도 따라간다
  const [seen, setSeen] = useState(open);
  if (open !== seen) {
    setSeen(open);
    setPicked(open ?? "draft");
  }

  const drag = usePresetDrag(s, api, toast);
  const isDraft = picked === "draft";
  const u = isDraft ? null : (s.usages.find((x) => x.id === picked) ?? null);
  // 화면이 열릴 때는 목록 · 대화 · 프리셋 칸이 차례로 올라오고, 다른 프리셋을 열면 대화와 프리셋 칸만 올라온다
  const stageIndex = u
    ? Math.max(
        0,
        u.stages.findIndex((st) => st.key === savedStages[u.id]),
      )
    : state.stage;
  const first = useRef(true);
  const id = isDraft ? "draft" : u?.id;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const nav = first.current;
    first.current = false;
    if (open && id === open) return;
    if (nav) rise(el.querySelectorAll(".lib > *"), 0, 30);
    rise(el.querySelectorAll(".msgs > *"), nav ? 80 : 0, 40);
    rise(el.querySelectorAll(".sheet > *"), nav ? 120 : 60, 40);
  }, [id, open]);

  // 초안의 과정이 하나 끝날 때마다 0.75초 뒤에 다음 줄로 간다. 화면을 떠나면(unmount) 멈추고, 돌아오면 이어서 간다. 새 초안이면 처음부터다
  const building = !!state.draft && isBuilding(state);
  useEffect(() => {
    if (!building) return;
    const t = setTimeout(() => {
      const cur = get();
      const progress = cur.progress + 1;
      const last = (cur.draft?.stages.length ?? 1) - 1; // 작은 작업은 과정이 하나라 고른 과정은 0번에 머문다
      set({ ...cur, progress, stage: progress >= 2 ? Math.min(progress - 2, last) : cur.stage });
    }, 750);
    return () => clearTimeout(t);
  }, [building, state.progress, get, set]);
  // 새 프리셋이나 고치기로 글 상자가 생기면 그리로 초점을 옮긴다
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    root.current?.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
  });

  const newDraft = () => {
    set({ ...NEW_DRAFT });
    setPicked("draft");
    wantFocus.current = true;
  };
  const startTemplate = (template?: AiTemplate) => {
    const frame = template
      ? s.frames.find((f) => f.id === template.frame)
      : (s.frames.find((f) => !f.hidden && f.size === get().size) ?? s.frames.find((f) => !f.hidden));
    if (!frame) return toast("사용할 수 있는 작업 틀이 없어요.");
    setTemplatesOpen(false);
    const draft: Draft = {
      ...(template
        ? structuredClone(template)
        : {
            name: "",
            purpose: "",
            frame: frame.id,
            priorities: [],
            stages: [{ key: "stage-1", title: "첫 단계", access: "read" as const, tasks: [], skills: [] }],
          }),
      flags: [],
      loads: [],
    };
    set({
      ...NEW_DRAFT,
      draft,
      progress: stepsOf(draft),
      size: get().size,
      msgs: [
        {
          who: "a",
          text: template
            ? `‘${template.name}’ 템플릿을 불러왔어요. 이 초안에서 이름과 내용을 바꿀 수 있어요.`
            : "설정과 각 단계의 할 일을 입력한 뒤 왼쪽 ‘AI 템플릿’에서 저장하세요.",
        },
      ],
    });
    setScope("all");
    setPicked("draft");
  };
  const startEdit = (p: Usage, change?: (d: Draft) => Draft, stageKey?: string) => {
    const draft = change ? change(toDraft(p)) : toDraft(p);
    set({
      draft,
      msgs: [
        {
          who: "a",
          text: `‘${p.name}’ ${p.version}판을 불러왔어요. 바꿀 것을 적거나 오른쪽에서 고친 뒤 검토하고 확정하면 ${p.version + 1}판이 돼요.`,
        },
      ],
      progress: stepsOf(draft),
      stage: Math.max(
        0,
        draft.stages.findIndex((x) => x.key === stageKey),
      ),
      size: get().size,
    });
    setPicked("draft");
    wantFocus.current = true;
    return get();
  };
  const edit = (fn: (d: Draft) => Draft) => {
    const cur = get();
    if (!cur.draft || cur.saving) return;
    const next = fn(cur.draft);
    if (next === cur.draft) return;
    const changed = JSON.stringify(toUsageDraft(next)) !== JSON.stringify(toUsageDraft(cur.draft));
    set({
      ...cur,
      ...(changed ? { review: undefined, pending: undefined, request: undefined, answering: undefined } : {}),
      draft: next,
      progress: isBuilding(cur) ? cur.progress : stepsOf(next),
      stage: Math.min(cur.stage, next.stages.length - 1),
    });
  };
  const review = async () => {
    const cur = get();
    const d = cur.draft;
    if (!d || cur.pending || cur.saving) return;
    const request = Symbol();
    set({ ...cur, pending: "review", request, review: undefined });
    try {
      const result = await api.reviewUsage(toUsageDraft(d), d.editId, d.baseVersion);
      if (get().request === request)
        set({
          ...get(),
          request: undefined,
          pending: undefined,
          review: result,
          reviewContext: [...result.errors, ...result.suggestions].map((i) => i.text).join("\n"),
        });
    } catch (e) {
      if (get().request === request)
        set({
          ...get(),
          request: undefined,
          pending: undefined,
          review: { errors: [{ text: errText(e), kind: "ask" }], suggestions: [], writes: [] },
        });
    }
  };
  // 적용(apply)은 문장을 그대로, 답하기는 질문과 답을 한 글로 첨삭에 보낸다. 둘 다 끝나면 다시 검토한다
  const send = (text: string, after = false) => {
    const t = text.trim();
    if (!t || isBuilding(get()) || get().pending === "revise" || get().saving) return;
    const base = u ? startEdit(u) : get();
    if (base.draft) {
      const source = base.draft;
      const request = Symbol();
      const answering = after ? undefined : base.answering; // 적용은 열어 둔 답하기와 섞지 않는다
      const sent = answering ? `${answerPrefix(answering)}${t}`.slice(0, 2000) : t;
      const reviewAfter = answering || after ? request : undefined;
      const msgs: DraftState["msgs"] = [
        ...base.msgs,
        {
          who: "u",
          text: sent,
          stageKey: source.stages[base.stage]?.key,
          reviewContext: answering ? answering.text : base.reviewContext,
        },
      ];
      const history: PresetMessage[] = [];
      for (const m of msgs) {
        if (!("text" in m)) continue;
        if (m.reviewContext) history.push({ who: "a", text: m.reviewContext });
        history.push({ who: m.who, text: m.text, stageKey: m.stageKey });
      }
      set({ ...base, msgs, request, pending: "revise", reviewContext: undefined, answering: undefined, reviewAfter });
      void api.reviseUsage(toUsageDraft(source), history).then(
        (r) => {
          const cur = get();
          if (cur.request !== request || !cur.draft) return;
          const next: Draft = r.draft
            ? {
                ...cur.draft,
                ...r.draft,
                loads: cur.draft.loads.filter(
                  (l) => l.stage === "all" || r.draft!.stages.some((st) => st.key === l.stage),
                ),
              }
            : cur.draft;
          // 내용뿐 아니라 자리의 키도 비교한다: 순서만 바뀌면 옮겨진 자리, 끝 단계만 지웠으면 마지막 남은 단계
          let changed = next.stages.findIndex(
            (st, i) =>
              source.stages[i]?.key !== st.key ||
              JSON.stringify(st) !== JSON.stringify(source.stages.find((old) => old.key === st.key)),
          );
          if (changed < 0 && next.stages.length < source.stages.length) changed = next.stages.length - 1;
          set({
            ...cur,
            draft: next,
            progress: stepsOf(next),
            stage: changed < 0 ? Math.min(cur.stage, next.stages.length - 1) : changed,
            msgs: [...cur.msgs, { who: "a", text: r.reply }],
            review: r.draft ? undefined : cur.review,
            request: undefined,
            pending: undefined,
            reviewAfter: undefined,
          });
          // 늦은 응답이나 그 사이 직접 고친 뒤에는 request가 달라 여기까지 오지 않는다
          if (r.draft && cur.reviewAfter === request) void review();
        },
        (e) => {
          if (get().request === request)
            set({
              ...get(),
              pending: undefined,
              request: undefined,
              msgs: [...get().msgs, { who: "a", text: errText(e) }],
            });
        },
      );
      return;
    }
    // 새 초안: 받는 동안 첫 줄만 돌고, 받으면 0.75초마다 한 줄씩 끝난다. 그 사이 다른 대화가 시작됐으면 늦게 온 응답은 버린다
    const msgs: DraftState["msgs"] = [...base.msgs, { who: "u", text: t }, { who: "a", kind: "draft" }];
    set({ ...base, draft: null, msgs, progress: 0, stage: 0 });
    setPicked("draft");
    void api.draftUsage(t, base.size).then(
      (d) => {
        if (get().msgs !== msgs) return;
        set({ ...get(), draft: { ...d, loads: [] }, progress: 0, stage: 0 });
        void review();
      },
      (e: unknown) => {
        if (get().msgs !== msgs) return;
        toast(errText(e));
        set({
          draft: null,
          msgs: [...base.msgs, { who: "u", text: t }, { who: "a", text: "초안을 만들지 못했어요. 다시 보내 주세요." }],
          progress: 5,
          stage: 0,
          size: base.size,
        });
      },
    );
  };
  const applyReview = (items: ReviewItem[]) =>
    send(`${APPLY_PREFIX}${items.map((i) => i.text).join("\n")}`.slice(0, 2000), true);
  const answerReview = (item: ReviewItem) => set({ ...get(), answering: item });
  // 저장하면 프리셋이 목록에 생긴다. 새 초안에서 고른 큐브는 저장 직후에 담는다. 담기가 실패해도 프리셋은 이미 저장됐으므로 다시 저장하지 않는다
  const save = async () => {
    const cur = get();
    const d = cur.draft;
    if (!d || isBuilding(cur) || cur.saving || cur.pending || !cur.review?.token) return;
    set({ ...cur, saving: true });
    try {
      // 알릴 판 번호는 저장을 기다리기 전에 잡는다(스냅샷은 응답과 따로 와서, 기다린 뒤에는 아직 옛 판일 수 있다)
      const before = d.editId ? now.current.usages.find((x) => x.id === d.editId)?.version : undefined;
      let id: string;
      try {
        id = await api.saveUsage(toUsageDraft(d), d.editId, cur.review.token);
      } catch (e) {
        const message = errText(e);
        if (message.includes("다시 검토") && get().msgs === cur.msgs) {
          set({ ...get(), review: { errors: [{ text: message, kind: "ask" }], suggestions: [], writes: [] } });
        }
        toast(message);
        return;
      }
      const name = d.name.trim().slice(0, LIMITS.name) || "이름 없는 프리셋";
      const done: string[] = [];
      const failed: string[] = [];
      for (const l of d.loads) {
        // 담기 직전에도 그 자리의 큐브가 고른 때의 큐브(mac4)인지 본다
        const c = now.current.cubes.find((x) => x.slot === l.slot);
        const label = c?.name ?? "ABCDEF"[l.slot]!;
        if (c?.mac4 !== l.mac4) {
          failed.push(label);
          continue;
        }
        try {
          await api.addCubeSetting(l.slot, { usage: id, stage: l.stage });
          done.push(label);
        } catch {
          failed.push(label);
        }
      }
      if (get().msgs === cur.msgs) {
        set(NEW_DRAFT);
        setPicked(id);
      }
      const ver = before === undefined ? undefined : before + 1;
      toast(
        failed.length
          ? `큐브 ${failed.join(", ")}에는 담지 못했어요`
          : done.length
            ? `‘${name}’ 프리셋을 저장하고 큐브 ${done.join(", ")}에 담았어요`
            : ver
              ? `‘${name}’ 프리셋을 ${ver}판으로 저장했어요`
              : `‘${name}’ 프리셋을 저장했어요`,
      );
    } finally {
      if (get().msgs === cur.msgs) set({ ...get(), saving: false });
    }
  };

  const afterDelete = () => {
    const { used, unused } = presetGroups(s);
    setPicked([...used, ...unused].find((r) => r.u.id !== picked)?.u.id ?? null);
  };

  const renderArchive = (dismiss: () => void, stageKey?: string) => (
    <PresetSkillArchive
      key={`archive-${picked}`}
      snapshot={s}
      state={state}
      selected={picked}
      initialStage={stageKey ?? (u ? u.stages[stageIndex]?.key : state.draft?.stages[state.stage]?.key)}
      fromStage={stageKey !== undefined}
      api={api}
      toast={toast}
      onDismiss={dismiss}
      onAttach={(target, key, ids, instructions) => {
        const available = now.current.skills.filter((k) => !now.current.settings.prefs.blockedSkills.includes(k.id));
        if (ids.some((id) => !available.some((k) => k.id === id)))
          return toast("스킬 사용 설정이 바뀌었어요. 다시 선택해 주세요.");
        const add = (d: Draft) => {
          const linked = ids.reduce((next, id) => withSkill(next, key, id, true), d);
          const index = linked.stages.findIndex((stage) => stage.key === key);
          return instructions.reduce(
            (next, text) => (next.stages[index]?.tasks.includes(text) ? next : addTask(next, index, text)),
            linked,
          );
        };
        const cur = get();
        if (isBuilding(cur) || cur.saving || cur.pending) return toast("초안 변경이 끝난 뒤 다시 선택해 주세요.");
        if (target === "draft" && cur.draft) {
          const index = cur.draft.stages.findIndex((st) => st.key === key);
          if (index < 0) return toast("선택한 단계가 없어졌어요.");
          edit(add);
          set({ ...get(), stage: index });
          setPicked("draft");
        } else {
          const saved = now.current.usages.find((p) => p.id === target);
          if (cur.draft || !saved?.stages.some((st) => st.key === key))
            return toast("프리셋이 변경됐어요. 다시 선택해 주세요.");
          startEdit(saved, add, key);
        }
      }}
    />
  );

  return (
    <>
      {templatesOpen && (
        <AiTemplatePicker
          defaultGuide={s.defaultGuide}
          templates={s.aiTemplates ?? []}
          recommended={templateFrame ? recommendedTemplates(templateFrame.id) : []}
          current={(isDraft ? state.draft : u) ?? undefined}
          api={api}
          toast={toast}
          hasDraft={!!state.draft}
          busy={!!(state.saving || state.pending || isBuilding(state))}
          onPick={startTemplate}
          onDismiss={() => {
            setTemplatesOpen(false);
            requestAnimationFrame(() =>
              root.current?.querySelector<HTMLButtonElement>(".presetLibraries button:last-child")?.focus(),
            );
          }}
        />
      )}
      <div ref={root} className="aiv" hidden={templatesOpen}>
        <h1 className="sr-only">프리셋</h1>
        <PresetLib
          s={s}
          draft={state.draft}
          selected={id ?? null}
          drag={drag}
          onSelect={setPicked}
          onNew={newDraft}
          onArchive={() => setArchive(true)}
          onTemplates={() => setTemplatesOpen(true)}
        />
        {archive && renderArchive(() => setArchive(false))}
        <Talk
          defaultGuideName={s.defaultGuide?.name}
          cloudOn={s.cloud.on}
          frames={s.frames}
          state={state}
          saved={u}
          draftMode={isDraft}
          scope={id ?? ""}
          onSend={(text) => send(text)}
          onStopAnswer={() => set({ ...get(), answering: undefined })}
          onSize={(size) => set({ ...get(), size })}
          onStage={(i) => set({ ...get(), stage: i })}
        />
        {isDraft && state.draft ? (
          <Sheet
            key="draft"
            renderArchive={renderArchive}
            stageIndex={stageIndex}
            onStage={(i) => set({ ...get(), stage: i })}
            s={s}
            api={api}
            toast={toast}
            draft={{
              draft: state.draft,
              progress: state.progress,
              sent: state.msgs.length,
              saving: !!state.saving,
              review: state.review,
              pending: state.pending,
              onReview: () => void review(),
              onApply: applyReview,
              onAnswer: answerReview,
              onEdit: edit,
              onSave: () => void save(),
            }}
            scope={scope}
            onScope={setScope}
            onDeleted={afterDelete}
            onEditPreset={startEdit}
          />
        ) : u ? (
          <Sheet
            key={u.id}
            renderArchive={renderArchive}
            stageIndex={stageIndex}
            onStage={(i) => {
              const st = u.stages[i];
              if (st) setSavedStages((prev) => ({ ...prev, [u.id]: st.key }));
            }}
            s={s}
            api={api}
            toast={toast}
            preset={u}
            scope={scope}
            onScope={setScope}
            onDeleted={afterDelete}
            onEditPreset={startEdit}
          />
        ) : (
          <aside className="sheet" aria-label="프리셋">
            <p className="note">
              {isDraft
                ? isBuilding(state)
                  ? "초안을 만들고 있어요."
                  : "용도를 입력하면 여기에 프리셋 초안이 표시돼요."
                : "왼쪽에서 저장한 프리셋을 골라 보세요."}
            </p>
          </aside>
        )}
      </div>
    </>
  );
}
