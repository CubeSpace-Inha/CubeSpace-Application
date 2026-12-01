import { useTheme } from "../../hooks/useTheme";
import { Switch } from "../../parts/Switch";
import { Seg } from "../../parts/Seg";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

// 앱(시안 GROUPS[3]): 화면 테마 · 시작과 종료 · 기록
export function AppGroup({ s, api, fail }: GroupProps) {
  const p = s.settings.prefs;
  const { choice, choose } = useTheme();
  const pref = (label: string, key: "autoStart" | "tray" | "usageLog") => (
    <Switch label={label} checked={p[key]} onChange={(v) => void api.setPrefs({ [key]: v }).catch(fail)} />
  );
  return (
    <>
      <h3>화면</h3>
      <Row title="화면 테마">
        <Seg
          label="화면 테마"
          options={[
            ["system", "시스템"],
            ["light", "밝게"],
            ["dark", "어둡게"],
          ]}
          value={choice}
          onChange={choose}
        />
      </Row>
      <Row title="언어" value="한국어" />
      <h3>시작과 종료</h3>
      <Row title="PC를 켤 때 함께 시작">{pref("PC를 켤 때 함께 시작", "autoStart")}</Row>
      <Row title="창을 닫아도 트레이에 남기" desc="고르기 바와 알림은 계속 떠요">
        {pref("창을 닫아도 트레이에 남기", "tray")}
      </Row>
      <h3>기록</h3>
      <Row title="사용 기록 모으기" desc="창 제목과 적은 글은 남기지 않아요">
        {pref("사용 기록 모으기", "usageLog")}
      </Row>
    </>
  );
}
