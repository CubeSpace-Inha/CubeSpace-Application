import { providerOf } from "@cubespace/protocol";
import { providerName } from "../../model/provider";
import { Switch } from "../../parts/Switch";
import { errText } from "../../model/errText";
import { AiArchive } from "../ai/AiArchive";
import { AccountRow } from "./AccountRow";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

// AI(시안 GROUPS[2]): 과정을 맡는 AI는 이름만 보이고(연결을 확인하는 기능이 없다), 스킬 목록은 앱에 든 수를 적는다
export function AiGroup({ s, api, toast, fail }: GroupProps) {
  const p = s.settings.prefs;
  const listed = s.skills.filter((k) => k.source === "list").length;
  const importLocal = () =>
    api.importLocalSkills().then(
      (n) => toast(`내 PC의 스킬 ${n}개를 불러왔어요`),
      (e: unknown) => toast(errText(e)),
    );
  return (
    <>
      <h3>일을 맡는 AI</h3>
      <Row title="과정을 맡는 AI" desc="모든 과정" value={providerName(providerOf("read"))} />
      <AccountRow s={s} api={api} toast={toast} fail={fail} />
      <AiArchive api={api} />
      <h3>스킬</h3>
      <Row title="스킬을 깔기 전에 묻기" desc="목록에 없는 스킬은 깔지 않아요">
        <Switch
          label="스킬을 깔기 전에 묻기"
          checked={p.askInstall}
          onChange={(askInstall) => void api.setPrefs({ askInstall }).catch(fail)}
        />
      </Row>
      <Row title="웹에 나가는 도구 쓰기" desc="문서 읽기 같은 읽기 전용만">
        <Switch
          label="웹에 나가는 도구 쓰기"
          checked={p.webTools}
          onChange={(webTools) => void api.setPrefs({ webTools }).catch(fail)}
        />
      </Row>
      <Row title="스킬 목록" desc={`앱에 든 목록 ${listed}개`}>
        <button type="button" className="btn sm" onClick={() => toast("목록은 앱을 업데이트할 때 바뀌어요")}>
          지금 받기
        </button>
      </Row>
      <Row title="내 PC의 스킬" desc="내 PC에 둔 스킬을 목록에 더해요">
        <button type="button" className="btn sm" onClick={() => void importLocal()}>
          불러오기
        </button>
      </Row>
    </>
  );
}
