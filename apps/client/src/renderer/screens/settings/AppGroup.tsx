import { useTheme } from "../../hooks/useTheme";
import { Switch } from "../../parts/Switch";
import { Seg } from "../../parts/Seg";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

// 앱(시안 GROUPS[3]): 화면 테마 · 시작과 종료 · 기록
export function AppGroup({ s, api, fail }: GroupProps) {
  const p = s.settings.prefs;
  const consent = "초안 개선에 내 용도 글과 초안 보내기";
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
      {s.cloud.on && (
        <>
          <Row
            title={consent}
            desc={p.usageLog ? "우리 서버에 남겨 초안을 고치는 데 써요" : "사용 기록 모으기를 켜야 고를 수 있어요"}
          >
            {/* 사용 기록을 끄면 동의 값이 남아 있어도 꺼진 것으로 보인다 */}
            <Switch
              label={consent}
              checked={p.usageLog && s.cloud.share}
              disabled={!p.usageLog}
              onChange={(v) => void api.setShare(v).catch(fail)}
            />
          </Row>
          <p className="note">
            초안을 만들고 고칠 때 용도 글과 초안은 AI 회사(Anthropic)로 보내져요. 위 스위치를 꺼 두면 우리 서버에는 남지
            않아요.
          </p>
        </>
      )}
    </>
  );
}
