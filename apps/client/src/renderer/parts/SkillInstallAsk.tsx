import type { Skill } from "@cubespace/protocol";
import "./SkillInstallAsk.css";

// 스킬 받기 확인(이름 · 출처 주소 · 라이선스). 프리셋 화면의 스킬 넣기와 AI 창의 스킬 목록이 같이 쓴다
export function SkillInstallAsk({
  skill,
  busy,
  onInstall,
  onCancel,
}: {
  skill: Skill;
  busy: boolean;
  onInstall: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="pick ask" role="dialog" aria-label="스킬 받기">
      <p>
        <b>{skill.name}</b> 스킬을 받을까요?
      </p>
      <dl>
        <dt>출처</dt>
        <dd>{skill.url}</dd>
        <dt>라이선스</dt>
        <dd>{skill.license ?? "알 수 없어요"}</dd>
      </dl>
      <div className="acts">
        <button type="button" className="btn sm pri" disabled={busy} onClick={onInstall}>
          받기
        </button>
        <button type="button" className="btn sm ghost" disabled={busy} onClick={onCancel}>
          그만두기
        </button>
      </div>
    </div>
  );
}
