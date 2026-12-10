import type { Skill } from "@cubespace/protocol";
import type { useSkillInstall } from "../../hooks/useSkillInstall";
import { filterSkills } from "../../model/aiSkillToken";
import { skillPurpose } from "../../model/skills";
import type { AiSkillRow } from "../../model/aiWindow";
import { SkillInstallAsk } from "../../parts/SkillInstallAsk";

// 이 과정의 스킬 목록(시안 .skm). 받은 스킬은 누르면 $이름이 입력칸에 들어가고, 못 받은 스킬은 [받기]로 받는다.
// query가 null이면 전부, 글자면 그 글자가 든 이름만 보인다. 받기 확인 · 받는 중 · 거절 까닭은 목록이 닫혀도 남도록 inst(위에서 쥔다)에 있다
export function AiSkillMenu({
  rows,
  catalog,
  inst,
  query,
  onChoose,
}: {
  rows: AiSkillRow[];
  catalog: Skill[];
  inst: ReturnType<typeof useSkillInstall>;
  query: string | null;
  onChoose: (name: string) => void;
}) {
  const ask = inst.asking ? catalog.find((k) => k.id === inst.asking) : undefined;
  if (ask)
    return (
      <SkillInstallAsk
        skill={ask}
        busy={inst.busy(ask.id)}
        onInstall={() => void inst.start(ask, true)}
        onCancel={inst.cancel}
      />
    );

  const shown = query === null ? rows : filterSkills(rows, query);
  return (
    <div className="skm" role="menu" aria-label="이 과정의 스킬">
      <p className="note">GPT가 일하다가 맞는 스킬을 스스로 불러 써요. 줄을 누르면 $이름으로 직접 부를 수 있어요.</p>
      {inst.error && (
        <p className="note bad" role="alert">
          {inst.error}
        </p>
      )}
      {shown.length === 0 && <p className="note">맞는 스킬이 없어요.</p>}
      {shown.map((r) => {
        const sk = catalog.find((k) => k.id === r.id);
        const body = (
          <span>
            <b>{r.name}</b>
            <small>{(sk && skillPurpose(sk)) ?? ""}</small>
          </span>
        );
        return r.ok ? (
          <button key={r.id} type="button" role="menuitem" className="skr" onClick={() => onChoose(r.name)}>
            {body}
            <i className="tag">${r.name}</i>
          </button>
        ) : (
          <div key={r.id} role="group" aria-label={r.name} className="skr off">
            {body}
            {sk?.state === "revoked" ? (
              <i className="tag warn">철회됨</i>
            ) : (
              <>
                <i className="tag warn">아직 받지 않음</i>
                <button
                  type="button"
                  className="btn sm"
                  disabled={inst.busy(r.id) || !sk}
                  onClick={() => sk && void inst.choose(sk)}
                >
                  받기
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
