import { useState } from "react";
import type { CubeSpaceApi, Skill } from "@cubespace/protocol";
import { filterSkills } from "../../model/aiSkillToken";
import type { AiSkillRow } from "../../model/aiWindow";
import { errText } from "../../model/errText";
import { SkillInstallAsk } from "../../parts/SkillInstallAsk";

// 이 과정의 스킬 목록(시안 .skm). 받은 스킬은 누르면 $이름이 입력칸에 들어가고, 못 받은 스킬은 [받기]로 받는다.
// query가 null이면 전부, 글자면 그 글자가 든 이름만 보인다. 받기 확인 · 받는 중 · 거절 까닭은 여기 상태다
export function AiSkillMenu({
  api,
  rows,
  catalog,
  askInstall,
  query,
  onChoose,
}: {
  api: CubeSpaceApi;
  rows: AiSkillRow[];
  catalog: Skill[];
  askInstall: boolean;
  query: string | null;
  onChoose: (name: string) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const install = (id: string) => {
    setBusy(true);
    setError("");
    api
      .installSkill(id)
      .then(
        () => setAsking(null),
        (e: unknown) => {
          setAsking(null);
          setError(errText(e));
        },
      )
      .finally(() => setBusy(false));
  };
  const ask = asking ? catalog.find((k) => k.id === asking) : undefined;
  if (ask)
    return (
      <SkillInstallAsk skill={ask} busy={busy} onInstall={() => install(ask.id)} onCancel={() => setAsking(null)} />
    );

  const shown = query === null ? rows : filterSkills(rows, query);
  return (
    <div className="skm" role="menu" aria-label="이 과정의 스킬">
      <p className="note">GPT가 일하다가 맞는 스킬을 스스로 불러 써요. 줄을 누르면 $이름으로 직접 부를 수 있어요.</p>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      {shown.length === 0 && <p className="note">맞는 스킬이 없어요.</p>}
      {shown.map((r) => {
        const sk = catalog.find((k) => k.id === r.id);
        const body = (
          <span>
            <b>{r.name}</b>
            <small>{sk?.desc ?? ""}</small>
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
            <i className="tag warn">아직 받지 않음</i>
            <button
              type="button"
              className="btn sm"
              disabled={busy || !sk}
              onClick={() => (askInstall ? setAsking(r.id) : install(r.id))}
            >
              받기
            </button>
          </div>
        );
      })}
    </div>
  );
}
