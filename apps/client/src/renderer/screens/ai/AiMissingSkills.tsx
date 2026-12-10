// 보내기 전 확인: 이 작업에 쓸 스킬 중 아직 받지 않은 것을 받고 시작할지 묻는다(#33).
// 받기 확인과 같은 재질(.pick.ask)이라 입력칸 위에 뜬다
export function AiMissingSkills({
  skills,
  busy,
  onInstall,
  onSkip,
  onCancel,
}: {
  skills: { id: string; name: string }[];
  busy: boolean;
  onInstall: () => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="pick ask" role="dialog" aria-label="필요한 스킬 받기">
      <p>이 작업에 쓸 스킬 {skills.length}개를 아직 받지 않았어요. 받고 시작할까요?</p>
      <ul className="missing">
        {skills.map((k) => (
          <li key={k.id}>
            <b>{k.name}</b>
          </li>
        ))}
      </ul>
      <div className="acts">
        <button type="button" className="btn sm pri" disabled={busy} onClick={onInstall}>
          {busy ? "받는 중…" : "받고 시작"}
        </button>
        <button type="button" className="btn sm" disabled={busy} onClick={onSkip}>
          받지 않고 시작
        </button>
        <button type="button" className="btn sm ghost" disabled={busy} onClick={onCancel}>
          그만두기
        </button>
      </div>
    </div>
  );
}
