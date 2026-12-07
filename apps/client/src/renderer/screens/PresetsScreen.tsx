import { useEffect, useRef, useState } from "react";
import type { Usage } from "@cubespace/protocol";
import { useOutletContext, useSearchParams } from "react-router";
import { NO_DRAFT, useDraft, type DraftState } from "../layout/DraftContext";
import type { LayoutContext } from "../layout/AppLayout";
import { applyText, GREET, isBuilding, LIMITS, stepsOf, toDraft, toUsageDraft, type Draft } from "../model/draft";
import { errText } from "../model/errText";
import { presetGroups } from "../model/presets";
import { rise } from "../parts/motion";
import { usePresetDrag } from "../hooks/usePresetDrag";
import { PresetLib } from "./presets/PresetLib";
import { Sheet } from "./presets/Sheet";
import { Talk } from "./presets/Talk";
import "./PresetsScreen.css";

// 프리셋(시안 lib() · talk() · sheet()): 목록 | 대화 | 프리셋 세 칸. 열어 둔 프리셋(id 또는 "draft")과 고른 범위를 이 화면이 쥔다.
// 초안과 대화는 DraftContext가 쥐어서 다른 화면에 다녀와도 남는다. 지금 화면의 프리셋 바에서 ?open=<id>로 오면 그 프리셋이 열려 있다.
export function PresetsScreen() {
  const { snapshot: s, api, toast } = useOutletContext<LayoutContext>();
  const { state, set, get } = useDraft();
  const [params] = useSearchParams();
  const open = params.get("open");
  const [picked, setPicked] = useState<string | null>(open ?? (state.draft || state.msgs.length ? "draft" : null));
  const [scope, setScope] = useState("all");
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const now = useRef(s); // 저장을 기다리는 동안 바뀐 큐브 자리를 읽을 때 쓴다
  useEffect(() => {
    now.current = s;
  });
  const wantFocus = useRef(false);
  // 이미 이 화면에 있을 때 ?open=이 바뀌어도 따라간다
  const [seen, setSeen] = useState(open);
  if (open !== seen) {
    setSeen(open);
    if (open) setPicked(open);
  }

  const drag = usePresetDrag(s, api, toast);
  const isDraft = picked === "draft";
  const u = isDraft ? null : (s.usages.find((x) => x.id === picked) ?? null);
  // 화면이 열릴 때는 목록 · 대화 · 프리셋 칸이 차례로 올라오고, 다른 프리셋을 열면 대화와 프리셋 칸만 올라온다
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
    set({ ...NO_DRAFT, msgs: [{ who: "a", text: GREET }] });
    setPicked("draft");
    wantFocus.current = true;
  };
  const startEdit = (p: Usage) => {
    const draft = toDraft(p);
    set({
      draft,
      msgs: [
        {
          who: "a",
          text: `‘${p.name}’ ${p.version}판을 불러왔어요. 바꿀 것을 적거나 오른쪽에서 고친 뒤 저장하면 ${p.version + 1}판이 돼요.`,
        },
      ],
      progress: stepsOf(draft),
      stage: 0,
      size: get().size,
    });
    setPicked("draft");
    wantFocus.current = true;
    return get();
  };
  const edit = (fn: (d: Draft) => Draft) => {
    const cur = get();
    if (cur.draft) set({ ...cur, draft: fn(cur.draft) });
  };
  const send = (text: string) => {
    const t = text.trim();
    if (!t || isBuilding(get())) return;
    const base = u ? startEdit(u) : get(); // 저장한 프리셋에서 보내면 그 프리셋을 초안으로 불러와 고친다
    if (base.draft) {
      const r = applyText(s.frames, base.draft, t);
      set({
        draft: r.draft,
        msgs: [...base.msgs, { who: "u", text: t }, { who: "a", text: r.reply }],
        progress: stepsOf(r.draft),
        stage: r.stage ?? base.stage,
        size: base.size,
      });
      return;
    }
    // 새 초안: 받는 동안 첫 줄만 돌고, 받으면 0.75초마다 한 줄씩 끝난다. 그 사이 다른 대화가 시작됐으면 늦게 온 응답은 버린다
    const msgs: DraftState["msgs"] = [...base.msgs, { who: "u", text: t }, { who: "a", kind: "draft" }];
    set({ draft: null, msgs, progress: 0, stage: 0, size: base.size });
    setPicked("draft");
    api.draftUsage(t, base.size).then(
      (d) => {
        if (get().msgs === msgs) set({ ...get(), draft: { ...d, loads: [] }, progress: 0, stage: 0 });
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
  // 저장하면 프리셋이 목록에 생긴다. 새 초안에서 고른 큐브는 저장 직후에 담는다. 담기가 실패해도 프리셋은 이미 저장됐으므로 다시 저장하지 않는다
  const save = async () => {
    const cur = get();
    const d = cur.draft;
    if (!d || isBuilding(cur) || saving) return;
    setSaving(true);
    try {
      // 알릴 판 번호는 저장을 기다리기 전에 잡는다(스냅샷은 응답과 따로 와서, 기다린 뒤에는 아직 옛 판일 수 있다)
      const before = d.editId ? now.current.usages.find((x) => x.id === d.editId)?.version : undefined;
      let id: string;
      try {
        id = await api.saveUsage(toUsageDraft(d), d.editId);
      } catch (e) {
        toast(errText(e)); // 초안은 그대로 남는다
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
        set(NO_DRAFT);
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
      setSaving(false);
    }
  };

  const afterDelete = () => {
    const { used, unused } = presetGroups(s);
    setPicked([...used, ...unused].find((r) => r.u.id !== picked)?.u.id ?? null);
  };

  return (
    <>
      <h1 className="sr-only">프리셋</h1>
      <div ref={root} className="aiv">
        <PresetLib s={s} draft={state.draft} selected={id ?? null} drag={drag} onSelect={setPicked} onNew={newDraft} />
        <Talk
          frames={s.frames}
          state={state}
          saved={u}
          draftMode={isDraft}
          scope={id ?? ""}
          onSend={send}
          onSize={(size) => set({ ...get(), size })}
          onStage={(i) => set({ ...get(), stage: i })}
        />
        {isDraft && state.draft ? (
          <Sheet
            key="draft"
            s={s}
            api={api}
            toast={toast}
            draft={{
              draft: state.draft,
              progress: state.progress,
              stage: state.stage,
              sent: state.msgs.length,
              saving,
              onStage: (i) => set({ ...get(), stage: i }),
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
                  : "왼쪽에서 새 프리셋을 시작하거나 저장한 프리셋을 고르세요."
                : "왼쪽에서 저장한 프리셋을 골라 보세요."}
            </p>
          </aside>
        )}
      </div>
    </>
  );
}
