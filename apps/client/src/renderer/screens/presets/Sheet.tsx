import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  type PresetReview,
  type ReviewItem,
  PURPOSE_MAX,
  settingLabel,
  type Cube,
  type CubeSpaceApi,
  type LedPic,
  type Snapshot,
  type Usage,
} from "@cubespace/protocol";
import { useArrive } from "../../hooks/useArrive";
import {
  addPriority,
  addTask,
  isBuilding,
  LIMITS,
  removeTask,
  scopeText,
  setTask,
  toDraft,
  withSkill,
  toUsageDraft,
  type Draft,
} from "../../model/draft";
import { errText } from "../../model/errText";
import { syncText } from "../../model/ledList";
import { frameLabel, isUsed } from "../../model/presets";
import { LedIcon } from "../../parts/LedIcon";
import { PresetWorkSettings } from "./PresetWorkSettings";
import { Seg } from "../../parts/Seg";
import { AddInput } from "./AddInput";
import { LoadCubes } from "./LoadCubes";
import { PresetLed } from "./PresetLed";
import { StageEditor } from "./StageEditor";
import { StageDetail } from "./StageDetail";
import { StagePipe } from "./StagePipe";

const day = (ms: number) => `${new Date(ms).getMonth() + 1}월 ${new Date(ms).getDate()}일`;
const X = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// 초안을 여는 쪽이 건네는 것. 고친 초안은 onEdit로 돌려주고, 고른 과정(stage)과 저장은 화면이 쥔다
// 검토 항목 한 줄: 점(apply 보라 채움 · ask 주황 테두리) + 문장 + (ask면 질문) + 적용 또는 답하기
function ReviewItems({
  items,
  onApply,
  onAnswer,
}: {
  items: ReviewItem[];
  onApply: (items: ReviewItem[]) => void;
  onAnswer: (item: ReviewItem) => void;
}) {
  return (
    <ul className="reviewList">
      {items.map((item, i) => (
        <li key={i} className="reviewItem">
          <i className={`dot ${item.kind}`} aria-hidden="true" />
          <div className="reviewText">
            <p>{item.text}</p>
            {item.kind === "ask" && item.question && <small className="reviewNeed">{item.question}</small>}
          </div>
          {item.kind === "apply" ? (
            <button type="button" className="btn sm" onClick={() => onApply([item])}>
              적용
            </button>
          ) : (
            <button type="button" className="btn sm reviewChat" onClick={() => onAnswer(item)}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 4.5h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
              </svg>
              답하기
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export type DraftSheet = {
  draft: Draft;
  progress: number;
  sent: number; // 대화에 말이 붙을 때마다 달라진다(스킬 넣기 목록을 닫는 신호)
  saving: boolean;
  onEdit: (fn: (d: Draft) => Draft) => void;
  review?: PresetReview;
  pending?: "review" | "revise";
  onReview: () => void;
  onApply: (items: ReviewItem[]) => void;
  onAnswer: (item: ReviewItem) => void;
  onSave: () => void;
};

export function Sheet({
  s,
  api,
  toast,
  preset,
  draft,
  scope,
  renderArchive,
  stageIndex,
  onStage,
  onScope,
  onDeleted,
  onEditPreset,
}: {
  s: Snapshot;
  api: CubeSpaceApi;
  toast: (text: string) => void;
  preset?: Usage;
  draft?: DraftSheet;
  renderArchive: (dismiss: () => void, stageKey: string) => ReactNode;
  stageIndex: number;
  onStage: (i: number) => void;
  scope: string;
  onScope: (key: string) => void;
  onDeleted: () => void;
  onEditPreset: (u: Usage, edit?: (d: Draft) => Draft, stageKey?: string) => void;
}) {
  const [armed, setArmed] = useState(false);
  const root = useRef<HTMLElement>(null);
  const latest = useRef(preset); // 받는 동안 판이 바뀌었을 수 있어 저장 때는 가장 새 것을 쓴다
  useEffect(() => {
    latest.current = preset;
  });
  const saving = useRef(false);
  const [savingLed, setSavingLed] = useState(false);
  const fail = (e: unknown) => toast(errText(e));

  const d = draft?.draft;
  const src = (d ?? preset)!;
  const busy = !!draft && isBuilding({ draft: draft.draft, progress: draft.progress });
  const single = src.stages.length <= 1;
  // 저장을 기다리는 동안은 초안을 고칠 수 없다(저장이 끝나면 초안을 비우므로 그사이 고친 것이 버려진다)
  const locked = !!draft?.saving;
  const built = draft ? Math.max(0, draft.progress - 1) : src.stages.length;
  const si = Math.max(0, Math.min(stageIndex, src.stages.length - 1));
  const st = src.stages[si];
  const range = !single && src.stages.some((x) => x.key === scope) ? scope : "all";
  useArrive(root, ".chipx, .task", `${preset?.id ?? "draft"}:${si}`);

  // 검토 결과는 시트 맨 아래에 나온다. 새 결과를 한 번 보기 전까지 아래에 그리로 가는 단추를 띄운다.
  // 한 번 보면(화면에 들어오거나 단추를 누르면) 그 결과에는 다시 띄우지 않고, 새로 검토하면 다시 띄운다
  const reviewBox = useRef<HTMLElement>(null);
  const loadBox = useRef<HTMLDivElement>(null);
  const review = draft?.review;
  const applicable = review ? [...review.errors, ...review.suggestions].filter((i) => i.kind === "apply") : [];
  const [seenReview, setSeenReview] = useState<typeof review>();
  useEffect(() => {
    const el = reviewBox.current;
    if (!review || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) setSeenReview(review);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [review]);

  // 큐브에 담기: 새 초안은 초안에 적어 두었다가 저장 직후 담고, 저장한 프리셋(고치는 중인 초안 포함)은 그 프리셋에 바로 넣고 뺀다
  const fresh = !!d && !d.editId;
  const live = preset ?? s.usages.find((x) => x.id === d?.editId);
  const unpublished = !!d?.editId && range !== "all" && !live?.stages.some((x) => x.key === range);
  const released =
    live && d
      ? s.cubes.filter((c) =>
          c.settings.some(
            (line) => line.usage === live.id && line.stage !== "all" && !d.stages.some((x) => x.key === line.stage),
          ),
        )
      : [];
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
    if (!live || unpublished) return;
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
              `큐브 ${c.name}에 ‘${live.name}’ 프리셋을 담았어요${single ? "" : `. 범위는 ${settingLabel(live, range)}`}`,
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
    if (!u || saving.current || JSON.stringify(u.led ?? null) === JSON.stringify(led)) return;
    saving.current = true;
    setSavingLed(true);
    api
      .saveUsage(toUsageDraft(put(toDraft(u))), u.id)
      .then(() => toast(`‘${u.name}’ 프리셋을 ${u.version + 1}판으로 저장했어요`), fail)
      .finally(() => {
        saving.current = false;
        setSavingLed(false);
      });
  };
  // 과정 전체에서 아직 받지 않은 스킬(사용 안 함 · 숨김 · 철회는 뺀다). 과정 제목 옆 단추로 차례로 모두 받는다
  const blocked = s.settings.prefs.blockedSkills;
  const needInstall = [...new Set(src.stages.flatMap((x) => x.skills))].flatMap((id) => {
    const k = s.skills.find((x) => x.id === id);
    return k && !k.installed && !k.state && !blocked.includes(id) ? [k] : [];
  });
  const [installingAll, setInstallingAll] = useState(false);
  const installAll = async () => {
    setInstallingAll(true);
    const failed: string[] = [];
    for (const k of needInstall) await api.installSkill(k.id).catch(() => failed.push(k.name));
    setInstallingAll(false);
    if (failed.length) toast(`${failed.join(", ")} 스킬을 받지 못했어요`);
    else toast(`스킬 ${needInstall.length}개를 받았어요`);
  };
  const del = () => {
    if (!preset) return;
    if (!armed) return setArmed(true);
    void api.deleteUsage(preset.id).then(() => {
      toast(`‘${preset.name}’ 프리셋을 지웠어요. 담았던 큐브에서도 빠져요`);
      onDeleted();
    }, fail);
  };

  const removeSkill = (key: string, id: string) => {
    const change = (x: Draft) => withSkill(x, key, id, false);
    if (draft) draft.onEdit(change);
    else if (latest.current) onEditPreset(latest.current, change, key);
  };
  const edit = draft && {
    onTask: (i: number, text: string) => draft.onEdit((x) => setTask(x, si, i, text, true)),
    onAddTask: (text: string) => {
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
          disabled={locked || savingLed}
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
              onChange={(e) => {
                const name = e.target.value;
                draft.onEdit((x) => ({ ...x, name }));
              }}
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
            {!busy && (
              <button
                type="button"
                className="btn sm ghost"
                aria-label="큐브에 담기로 가기"
                onClick={() => loadBox.current?.scrollIntoView?.({ behavior: "smooth", block: "start" })}
              >
                큐브에 담기 ↓
              </button>
            )}
            <span>{frameLabel(s.frames, src.frame)}</span>
            {preset && (
              <span>
                {preset.version}판, {day(preset.savedAt)} 저장
              </span>
            )}
          </small>
        </div>
        {draft ? (
          <button
            type="button"
            className="btn pri"
            disabled={!s.cloud.on || busy || draft.saving || !!draft.pending}
            onClick={draft.review?.token ? draft.onSave : draft.onReview}
          >
            {draft.saving
              ? "확정 중"
              : draft.pending === "review"
                ? "검토 중"
                : draft.review?.token
                  ? "확정"
                  : "검토하기"}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => onEditPreset(preset!)}>
            고치기
          </button>
        )}
      </div>
      <div className="blk presetPurpose">
        <h4>용도</h4>
        {draft ? (
          <textarea
            rows={2}
            className="tin"
            aria-label="프리셋 용도"
            maxLength={PURPOSE_MAX}
            disabled={locked || busy}
            value={draft.draft.purpose}
            onChange={(e) => {
              const purpose = e.target.value;
              draft.onEdit((x) => ({ ...x, purpose }));
            }}
          />
        ) : (
          <p>{src.purpose}</p>
        )}
      </div>
      <PresetWorkSettings
        value={src.runSettings}
        disabled={locked || busy}
        onChange={
          draft
            ? (patch) =>
                draft.onEdit((x) => ({
                  ...x,
                  runSettings: { ...x.runSettings, ...patch },
                  stages: patch.readOnly ? x.stages.map((st) => ({ ...st, access: "read" })) : x.stages,
                }))
            : undefined
        }
      />
      {released.length > 0 && (
        <p className="note" aria-live="polite">
          확정하면 {released.map((c) => `큐브 ${c.name}`).join(", ")}에서 삭제한 단계의 배정이 풀려요.
        </p>
      )}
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
        <div className="stageHeading">
          <h4>과정</h4>
          {draft && (
            <button
              type="button"
              className="addb stageAdd"
              disabled={busy || locked}
              onClick={() => {
                const key = `s-${crypto.randomUUID()}`;
                const stage = { key, title: "새 단계", access: "read" as const, tasks: [], skills: [] };
                draft.onEdit((x) => ({ ...x, stages: [...x.stages, stage] }));
                onStage(src.stages.length);
              }}
            >
              <LedIcon name="plus" size={13} /> 단계 추가
            </button>
          )}
          {needInstall.length > 0 && (
            <button
              type="button"
              className="addb stageAdd"
              aria-label={`필요한 스킬 모두 설치 ${needInstall.length}개`}
              title={needInstall.map((k) => k.name).join(", ")}
              disabled={busy || locked || installingAll}
              onClick={() => void installAll()}
            >
              {installingAll ? "스킬 받는 중" : `필요한 스킬 모두 설치 (${needInstall.length})`}
            </button>
          )}
        </div>
        <StagePipe stages={src.stages} index={si} built={built} onPick={onStage} />
        {st && (
          <StageDetail
            stage={st}
            skills={s.skills}
            blockedSkills={s.settings.prefs.blockedSkills}
            askInstall={s.settings.prefs.askInstall}
            building={si >= built}
            locked={locked || savingLed}
            closeKey={draft?.sent}
            edit={edit}
            editor={
              draft && !busy ? (
                <StageEditor draft={draft.draft} index={si} locked={locked} onEdit={draft.onEdit} onStage={onStage} />
              ) : undefined
            }
            onInstallSkill={(id) => api.installSkill(id)}
            renderArchive={renderArchive}
            onRemoveSkill={(id) => removeSkill(st.key, id)}
          />
        )}
      </div>
      {/* 흐름: 용도 → 작업 설정 → 일하는 태도 → 과정 → 큐브에 담기. 이름 줄의 단추로 바로 내려올 수 있다 */}
      {!busy && (
        <div ref={loadBox} className="blk" aria-label="큐브에 담기" role="group">
          <h4>큐브에 담기</h4>
          {!single && (
            <div className="scope">
              <Seg
                label="담을 범위"
                options={[
                  ["all", "전체 과정"],
                  ...src.stages.map((x) => [x.key, x.title || "제목 없는 단계"] as const),
                ]}
                value={range}
                onChange={onScope}
              />
            </div>
          )}
          <LoadCubes s={s} usage={live?.id} label={labelOf} disabled={locked || unpublished} onToggle={toggle} />
          <p className="note">
            {unpublished
              ? "새 단계는 프리셋을 확정한 뒤 큐브에 담을 수 있어요."
              : "다른 프리셋이 담긴 큐브를 누르면 이 프리셋으로 교체해요."}
          </p>
        </div>
      )}
      {!busy && preset && (
        <div className="blk acts">
          <button type="button" className={armed ? "btn sm ghost danger" : "btn sm ghost"} onClick={del}>
            {armed ? "한 번 더 누르면 지워요" : "프리셋 지우기"}
          </button>
        </div>
      )}
      {draft?.review && (
        <section ref={reviewBox} className="presetReview" aria-label="검토 결과" aria-live="polite">
          <div className="reviewHead">
            <h4>검토 결과</h4>
            {applicable.length > 0 && (
              <button type="button" className="btn sm" onClick={() => draft.onApply(applicable)}>
                모두 적용
              </button>
            )}
          </div>
          {draft.review.token && (
            <p className="reviewReady">
              <LedIcon name="check" />
              현재 초안을 확정할 수 있어요.
            </p>
          )}
          {(draft.review.errors.length > 0 || draft.review.suggestions.length > 0) && (
            <p className="reviewLegend">
              <span className="lApply">
                <i className="dot apply" aria-hidden="true" />
                바로 적용
              </span>
              <span className="lAsk">
                <i className="dot ask" aria-hidden="true" />
                답이 필요함
              </span>
            </p>
          )}
          {draft.review.errors.length > 0 && (
            <div>
              <h5 className="reviewIssues">
                <LedIcon name="alert" />
                수정할 사항
              </h5>
              <ReviewItems items={draft.review.errors} onApply={draft.onApply} onAnswer={draft.onAnswer} />
            </div>
          )}
          {draft.review.suggestions.length > 0 && (
            <div>
              <h5>개선 제안</h5>
              <ReviewItems items={draft.review.suggestions} onApply={draft.onApply} onAnswer={draft.onAnswer} />
            </div>
          )}
          {draft.review.writes.length > 0 && (
            <p className="reviewWrites">새로 파일을 쓸 수 있는 단계 · {draft.review.writes.join(", ")}</p>
          )}
        </section>
      )}
      {review && seenReview !== review && (
        <button
          type="button"
          className="btn sm reviewJump"
          onClick={() => {
            setSeenReview(review);
            reviewBox.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
          }}
        >
          검토 결과 보기
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </button>
      )}
    </aside>
  );
}
