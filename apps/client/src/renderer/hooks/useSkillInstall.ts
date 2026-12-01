import { useState } from "react";
import type { Skill } from "@cubespace/protocol";
import { errText } from "../model/errText";

// 스킬을 고를 때의 길 하나: 받아 둔 것(또는 내 PC 것)은 바로, 못 받은 것은 askInstall이 켜져 있으면 확인을 먼저 묻고 받는다.
// 확인 중인 스킬 id · 받는 중인 id · 거절 까닭을 쥔다. 프리셋 화면의 스킬 넣기와 AI 창의 스킬 목록이 같이 쓴다.
// run(k, install)은 받기(install)와 그 뒤 할 일을 맡는다. 거절하면 그 까닭을 error로 보인다
export function useSkillInstall(askInstall: boolean, run: (k: Skill, install: boolean) => Promise<void>) {
  const [asking, setAsking] = useState<string | null>(null);
  const [pending, setPending] = useState<readonly string[]>([]);
  const [error, setError] = useState("");

  const start = (k: Skill, install: boolean) => {
    setError("");
    setPending((p) => [...p, k.id]);
    return run(k, install)
      .catch((e: unknown) => setError(errText(e)))
      .finally(() => {
        setAsking(null);
        setPending((p) => p.filter((id) => id !== k.id));
      });
  };
  const choose = (k: Skill) => {
    if (k.installed || k.source === "pc") return start(k, false);
    if (askInstall) return setAsking(k.id);
    return start(k, true);
  };
  return {
    asking,
    error,
    busy: (id: string) => pending.includes(id),
    anyBusy: pending.length > 0,
    choose,
    start,
    cancel: () => setAsking(null),
  };
}
