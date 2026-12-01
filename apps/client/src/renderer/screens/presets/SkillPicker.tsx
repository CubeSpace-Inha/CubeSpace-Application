import { useState } from "react";
import type { Skill } from "@cubespace/protocol";
import { skillKind } from "../../model/skills";

// 스킬 넣기 목록(시안 .pick): 그 과정에 아직 없는 스킬 전부. 줄마다 이름, 종류, 설명, 표지(받지 않았으면 "설치 필요", 내 PC 것이면 "검증 안 됨").
// 받지 않은 목록 스킬은 설정(askInstall)이 켜져 있으면 받기 확인을 먼저 묻는다(이름 · 출처 주소 · 라이선스).
// 확인 중인 스킬은 id만 쥐어서 스냅샷이 와도 그대로이고, 받는 동안은 단추를 잠근다. onPick은 거절하지 않는다(실패는 부른 쪽이 알린다).
export function SkillPicker({
  skills,
  askInstall,
  onPick,
}: {
  skills: Skill[];
  askInstall: boolean;
  onPick: (k: Skill, install: boolean) => Promise<void>;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (k: Skill, install: boolean) => {
    setBusy(true);
    void onPick(k, install).finally(() => setBusy(false));
  };
  const ask = asking ? skills.find((k) => k.id === asking) : undefined;

  if (ask) {
    return (
      <div className="pick ask" role="dialog" aria-label="스킬 받기">
        <p>
          <b>{ask.name}</b> 스킬을 받을까요?
        </p>
        <dl>
          <dt>출처</dt>
          <dd>{ask.url}</dd>
          <dt>라이선스</dt>
          <dd>{ask.license ?? "알 수 없어요"}</dd>
        </dl>
        <div className="acts">
          <button type="button" className="btn sm pri" disabled={busy} onClick={() => run(ask, true)}>
            받기
          </button>
          <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setAsking(null)}>
            그만두기
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="pick" role="group" aria-label="넣을 스킬">
      {skills.length === 0 && <p className="note">넣을 수 있는 스킬이 더 없어요.</p>}
      {skills.map((k) => (
        <button
          key={k.id}
          type="button"
          disabled={busy}
          onClick={() => {
            if (k.installed || k.source === "pc") return run(k, false);
            if (askInstall) return setAsking(k.id);
            run(k, true);
          }}
        >
          <b>
            {k.name}
            <small>{skillKind(k)}</small>
          </b>
          <span>{k.desc}</span>
          {!k.installed ? (
            <i className="tag warn">설치 필요</i>
          ) : k.source === "pc" ? (
            <i className="tag warn">검증 안 됨</i>
          ) : (
            <i />
          )}
        </button>
      ))}
    </div>
  );
}
