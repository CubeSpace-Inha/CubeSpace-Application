import { useEffect, useRef, useState } from "react";
import {
  isSmall,
  settingLabel,
  type Cube,
  type CubeSpaceApi,
  type LedPic,
  type Skill,
  type Snapshot,
  type Usage,
} from "@cubespace/protocol";
import { useArrive } from "../../hooks/useArrive";
import {
  addKeyword,
  addPriority,
  addTask,
  isBuilding,
  LIMITS,
  removeTask,
  scopeText,
  setTask,
  toDraft,
  toggleSkill,
  toUsageDraft,
  type Draft,
} from "../../model/draft";
import { errText } from "../../model/errText";
import { syncText } from "../../model/ledList";
import { frameLabel, isUsed } from "../../model/presets";
import { Seg } from "../../parts/Seg";
import { AddInput } from "./AddInput";
import { LoadCubes } from "./LoadCubes";
import { PresetLed } from "./PresetLed";
import { StageDetail } from "./StageDetail";
import { StagePipe } from "./StagePipe";

const day = (ms: number) => `${new Date(ms).getMonth() + 1}월 ${new Date(ms).getDate()}일`;
const NET_FAIL = "지금은 받을 수 없어요";
const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// 초안을 여는 쪽이 건네는 것. 고친 초안은 onEdit로 돌려주고, 고른 과정(stage)과 저장은 화면이 쥔다
export type DraftSheet = {
  draft: Draft;
  progress: number; // 5면 다 만듦
  stage: number;
  sent: number; // 대화에 말이 붙을 때마다 달라진다(스킬 넣기 목록을 닫는 신호)
  saving: boolean;
  onStage: (i: number) => void;
  onEdit: (fn: (d: Draft) => Draft) => void;
  onSave: () => void;
};

const withSkill = (d: Draft, stage: number, id: string, on: boolean): Draft =>
  d.stages[stage]?.skills.includes(id) === on ? d : toggleSkill(d, stage, id);

// 프리셋 화면 오른쪽 칸(시안 sheet()): 머리 · 일하는 태도 · 과정 · 큐브에 담기.
// preset이면 저장한 프리셋(스킬만 바로 넣고 뺀다. 그때마다 판이 오른다), draft면 만드는 중이거나 고치는 중인 초안이다.
// 고른 과정(저장한 프리셋)과 지우기 준비는 이 칸이 쥐고(프리셋마다 새로 시작), 고른 범위는 화면이 쥔다.
export function Sheet({
  s,
  api,
  toast,
  preset,
  draft,
  scope,
  onScope,
  onDeleted,
  onEditPreset,
}: {
  s: Snapshot;
  api: CubeSpaceApi;
  toast: (text: string) => void;
  preset?: Usage;
  draft?: DraftSheet;
  scope: string;
  onScope: (key: string) => void;
  onDeleted: () => void;
  onEditPreset: (u: Usage) => void;
}) {
  const [savedStage, setSavedStage] = useState(0);
  const [armed, setArmed] = useState(false);
  const root = useRef<HTMLElement>(null);
  const latest = useRef(preset); // 받는 동안 판이 바뀌었을 수 있어 저장 때는 가장 새 것을 쓴다
  useEffect(() => {
    latest.current = preset;
  });
  const saving = useRef(false);
  // 저장한 프리셋의 스킬 바꾸기를 저장하는 중: 그동안 스킬 단추를 잠근다(누른 것이 말없이 버려지지 않게)
  const [savingSkill, setSavingSkill] = useState(false);
  // 스킬을 받는 동안 이 칸이 닫혔는지(다른 초안 · 고치기). 효과 본문에서 켜야 StrictMode의 두 번 실행 뒤에도 켜져 있다
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const fail = (e: unknown) => toast(errText(e));

  const d = draft?.draft;
  const src = (d ?? preset)!;
  const busy = !!draft && isBuilding({ draft: draft.draft, progress: draft.progress });
  const small = isSmall(s.frames, src.frame); // 작은 작업: 과정이 하나라 할 일은 키워드 칩이고 담을 범위를 고르지 않는다
  // 저장을 기다리는 동안은 초안을 고칠 수 없다(저장이 끝나면 초안을 비우므로 그사이 고친 것이 버려진다)
  const locked = !!draft?.saving;
  const built = draft ? Math.max(0, draft.progress - 1) : src.stages.length;
  const si = Math.min(draft ? draft.stage : savedStage, src.stages.length - 1);
  const st = src.stages[si]!;
  const range = !small && src.stages.some((x) => x.key === scope) ? scope : "all";
  useArrive(root, ".chipx, .task", `${preset?.id ?? "draft"}:${si}`);

  // 큐브에 담기: 새 초안은 초안에 적어 두었다가 저장 직후 담고, 저장한 프리셋(고치는 중인 초안 포함)은 그 프리셋에 바로 넣고 뺀다
  const fresh = !!d && !d.editId;
  const live = preset ?? s.usages.find((x) => x.id === d?.editId);
  const assigned = (c: Cube) =>
    fresh ? d.loads.find((l) => l.slot === c.slot && l.mac4 === c.mac4) : c.settings.find((x) => x.usage === live?.id);
  const labelOf = (c: Cube) => {
    const line = assigned(c);
    return line ? scopeText(fresh ? src : live!, line.stage) : null;
  };
  const toggle = (c: Cube) => {
    const remove = assigned(c)?.stage === range;
    if (fresh) {
      return draft!.onEdit((x) => {
        const remaining = x.loads.filter((l) => l.slot !== c.slot);
        return { ...x, loads: remove ? remaining : [...remaining, { slot: c.slot, mac4: c.mac4, stage: range }] };
      });
    }
    if (!live) return;
    if (remove) {
      void api
        .removeCubeSetting(c.slot, live.id)
        .then(() => toast(`큐브 ${c.name}에서 ‘${live.name}’ 프리셋을 뺐어요`), fail);
    } else {
      void api
        .addCubeSetting(c.slot, { usage: live.id, stage: range })
        .then(
          () =>
            toast(
              `큐브 ${c.name}에 ‘${live.name}’ 프리셋을 담았어요${small ? "" : `. 범위는 ${settingLabel(live, range)}`}`,
            ),
          fail,
        );
    }
  };
  // LED는 초안이면 초안에 담고, 저장한 프리셋이면 같은 id로 저장한다(판이 오른다). null이면 led를 뺀다
  const setLed = (led: LedPic | null) => {
    const put = <T extends { led?: LedPic }>(x: T): T => {
      const next = { ...x, led: led ?? undefined };
      if (!led) delete next.led;
      return next;
    };
    if (draft) return draft.onEdit(put);
    const u = latest.current;
    if (!u || saving.current) return;
    saving.current = true;
    setSavingSkill(true);
    api
      .saveUsage(toUsageDraft(put(toDraft(u))), u.id)
      .then(() => toast(`‘${u.name}’ 프리셋을 ${u.version + 1}판으로 저장했어요`), fail)
      .finally(() => {
        saving.current = false;
        setSavingSkill(false);
      });
  };
  const del = () => {
    if (!preset) return;
    if (!armed) return setArmed(true);
    void api.deleteUsage(preset.id).then(() => {
      toast(`‘${preset.name}’ 프리셋을 지웠어요. 담았던 큐브에서도 빠져요`);
      onDeleted();
    }, fail);
  };

  // 저장한 프리셋의 스킬 바꾸기: 그 프리셋에서 스킬만 바꾼 초안을 같은 id로 저장한다(판이 오른다)
  const saveSkill = async (at: number, id: string, on: boolean, note?: string) => {
    const u = latest.current;
    if (!u || saving.current) return;
    saving.current = true;
    setSavingSkill(true);
    try {
      await api.saveUsage(toUsageDraft(withSkill(toDraft(u), at, id, on)), u.id);
      const saved = `‘${u.name}’ 프리셋을 ${u.version + 1}판으로 저장했어요`;
      toast(note ? `${note}. 스킬은 설치 필요로 넣고 ${u.version + 1}판으로 저장했어요` : saved);
    } catch (e) {
      fail(e);
    } finally {
      saving.current = false;
      setSavingSkill(false);
    }
  };
  const setSkill = async (at: number, id: string, on: boolean, note?: string) => {
    if (!draft) return saveSkill(at, id, on, note);
    draft.onEdit((x) => withSkill(x, at, id, on));
    if (note) toast(note);
  };
  // 받아야 하는 스킬: 통신이 안 되면 알리고 프리셋에는 넣되 설치 필요로 남는다. 받은 파일이 목록과 다르거나 그 밖의 이유면 알리기만 하고 넣지 않는다
  const addSkill = async (at: number, k: Skill, install: boolean) => {
    let note: string | undefined;
    if (install) {
      try {
        await api.installSkill(k.id);
      } catch (e) {
        const m = errText(e);
        if (!m.includes(NET_FAIL)) return toast(m);
        note = m;
      }
      // 받는 동안 초안이 바뀌었으면(이 칸이 닫혔으면) 그때 누른 초안이 아니므로 넣지 않는다
      if (!alive.current) return toast(note ?? "받았지만 초안이 바뀌어 넣지 않았어요");
    }
    await setSkill(at, k.id, true, note);
  };

  const edit = draft && {
    onTask: (i: number, text: string) => draft.onEdit((x) => setTask(x, si, i, text)),
    onAddTask: (text: string) => {
      if (small) {
        const before = draft.draft;
        if (addKeyword(before, text) === before) return false;
        draft.onEdit((x) => addKeyword(x, text));
        return true;
      }
      const t = text.trim().slice(0, LIMITS.task);
      if (!t) return false;
      draft.onEdit((x) => addTask(x, si, t));
      return true;
    },
    onRemoveTask: (i: number) => draft.onEdit((x) => removeTask(x, si, i)),
  };

  return (
    <aside ref={root} className="sheet" aria-label="프리셋">
      <div className="sh">
        <PresetLed
          pic={src.led}
          frame={src.frame}
          status={preset && syncText(s, { kind: "preset", usage: preset.id })}
          disabled={locked || savingSkill}
          onSave={setLed}
        />
        <div>
          {d ? (
            <input
              className="tin"
              maxLength={LIMITS.name}
              aria-label="프리셋 이름"
              disabled={locked}
              value={d.name}
              onChange={(e) => draft.onEdit((x) => ({ ...x, name: e.target.value }))}
            />
          ) : (
            <h2 className="nm">{preset!.name}</h2>
          )}
          <small>
            {preset && (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => void api.setPresetInRotation(preset.id, !isUsed(s, preset.id)).catch(fail)}
              >
                {isUsed(s, preset.id) ? "보관함으로 이동" : "큐브 전환 목록에 추가"}
              </button>
            )}
            {frameLabel(s.frames, src.frame)}
            {preset && (
              <span>
                {preset.version}판, {day(preset.savedAt)} 저장
              </span>
            )}
          </small>
        </div>
        {draft ? (
          <button type="button" className="btn pri" disabled={busy || draft.saving} onClick={draft.onSave}>
            {draft.draft.editId ? "고친 판 저장" : "저장"}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => onEditPreset(preset!)}>
            고치기
          </button>
        )}
      </div>
      <div className="blk">
        <h4>일하는 태도</h4>
        <div className="chips">
          {src.priorities.map((p) =>
            draft ? (
              <span key={p} className="chipx">
                {p}
                <button
                  type="button"
                  className="xb"
                  aria-label={`${p} 빼기`}
                  disabled={locked}
                  onClick={() => draft.onEdit((x) => ({ ...x, priorities: x.priorities.filter((n) => n !== p) }))}
                >
                  {X}
                </button>
              </span>
            ) : (
              <span key={p} className="chipx ro">
                {p}
              </span>
            ),
          )}
          {draft && (
            <AddInput
              label="일하는 태도 더하기"
              placeholder="더하고 Enter"
              max={LIMITS.priority}
              disabled={locked}
              onAdd={(text) => {
                const before = draft.draft;
                if (addPriority(before, text) === before) return false;
                draft.onEdit((x) => addPriority(x, text));
                return true;
              }}
            />
          )}
        </div>
      </div>
      <div className="blk">
        <h4>과정</h4>
        <StagePipe stages={src.stages} index={si} built={built} onPick={draft ? draft.onStage : setSavedStage} />
        <StageDetail
          stage={st}
          skills={s.skills}
          askInstall={s.settings.prefs.askInstall}
          keywords={small}
          building={si >= built}
          locked={locked || savingSkill}
          closeKey={draft?.sent}
          edit={edit}
          onAddSkill={(k, install) => addSkill(si, k, install)}
          onRemoveSkill={(id) => void setSkill(si, id, false)}
        />
      </div>
      {!busy && (
        <div className="blk">
          <h4>큐브에 담기</h4>
          {!small && (
            <div className="scope">
              <Seg
                label="담을 범위"
                options={[["all", "전체 과정"], ...src.stages.map((x) => [x.key, x.title] as const)]}
                value={range}
                onChange={onScope}
              />
            </div>
          )}
          <LoadCubes s={s} usage={live?.id} label={labelOf} disabled={locked} onToggle={toggle} />
          <p className="note">다른 프리셋이 담긴 큐브를 누르면 이 프리셋으로 교체해요.</p>
          {preset && (
            <div className="acts">
              <button type="button" className={armed ? "btn sm ghost danger" : "btn sm ghost"} onClick={del}>
                {armed ? "한 번 더 누르면 지워요" : "프리셋 지우기"}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
