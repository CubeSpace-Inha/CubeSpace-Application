import { CONFIRM_MS, STEP_MS } from "../../model/picker";
import { LIFT_HOLD_SEC, type Rules } from "@cubespace/protocol";
import { Switch } from "../../parts/Switch";
import { Choice } from "./Choice";
import { Row } from "./Row";
import { TplRow } from "./TplRow";
import type { GroupProps } from "./GroupProps";

// 시안 TPL의 모양. 사각형은 [x, y, 너비, 높이]
const SPLIT2 = [
  [
    "pos",
    "큐브 자리대로",
    [
      [1, 1, 26, 26],
      [29, 1, 16, 26],
    ],
  ],
  [
    "half",
    "반반",
    [
      [1, 1, 21, 26],
      [24, 1, 21, 26],
    ],
  ],
] as const;
const SPLIT3 = [
  [
    "big",
    "왼쪽 크게",
    [
      [1, 1, 21, 26],
      [24, 1, 21, 12],
      [24, 15, 21, 12],
    ],
  ],
  [
    "col",
    "세로 세 칸",
    [
      [1, 1, 13, 26],
      [16.5, 1, 13, 26],
      [32, 1, 13, 26],
    ],
  ],
] as const;
const SPLIT4 = [
  [
    "grid",
    "네 칸",
    [
      [1, 1, 21, 12],
      [24, 1, 21, 12],
      [1, 15, 21, 12],
      [24, 15, 21, 12],
    ],
  ],
  [
    "col",
    "세로 네 칸",
    [
      [1, 1, 9.5, 26],
      [12.5, 1, 9.5, 26],
      [24, 1, 9.5, 26],
      [35.5, 1, 9.5, 26],
    ],
  ],
] as const;

// 큐브 동작(시안 GROUPS[0]): 줄마다 동작 · 값만 저장 · 보임은 명세 13.10절의 표를 따른다
export function CubeGroup({ s, api, fail }: GroupProps) {
  const r = s.settings.rules;
  const rule = (patch: Partial<Rules>) => void api.setRules(patch).catch(fail);
  return (
    <>
      <h3>돌려서 고르기</h3>
      <Row
        title="넘기는 간격"
        desc="조금 돌리면 · 많이 돌리면 · 세운 뒤 확정"
        value={`${STEP_MS[1] / 1000}초 · ${STEP_MS[2] / 1000}초 · ${CONFIRM_MS / 1000}초`}
      />
      <Row title="묶지 않을 앱" desc="고르기 바에 나오지 않아요" value={`${r.skipApps.length}개`} />
      <Row title="항상 위 창은 건너뛰기">
        <Switch label="항상 위 창은 건너뛰기" checked={r.topSkip} onChange={(topSkip) => rule({ topSkip })} />
      </Row>
      <h3>놓고 들기</h3>
      <Row title="놓아서 묶기" desc="화면에 보이는 창 자리에 놓으면 바로 묶어요">
        <Switch
          label="놓아서 묶기"
          checked={s.settings.prefs.dropBind}
          onChange={(dropBind) => void api.setPrefs({ dropBind }).catch(fail)}
        />
      </Row>
      <Row title="살짝 떴을 때 기다리기" desc="이 시간 안에 다시 닿으면 그대로 있어요" value={`${LIFT_HOLD_SEC}초`} />
      <Row title="큐브를 내렸을 때" desc="패드 밖으로 빼면 그 창을">
        <Choice
          label="큐브를 내렸을 때"
          options={[
            ["min", "최소화"],
            ["close", "닫기"],
          ]}
          value={r.lift}
          onChange={(lift) => rule({ lift })}
        />
      </Row>
      <h3>화면 나누기</h3>
      <TplRow title="창이 2개일 때" shapes={SPLIT2} value={r.split2} onChange={(split2) => rule({ split2 })} />
      <TplRow title="창이 3개일 때" shapes={SPLIT3} value={r.split3} onChange={(split3) => rule({ split3 })} />
      <TplRow title="창이 4개일 때" shapes={SPLIT4} value={r.split4} onChange={(split4) => rule({ split4 })} />
      {s.monitor.count > 1 && (
        <Row title="창을 놓을 모니터">
          <Choice
            label="창을 놓을 모니터"
            options={Array.from({ length: s.monitor.count }, (_, i) => [String(i + 1), `${i + 1}번`] as const)}
            value={String(s.monitor.no)}
            onChange={(no) => void api.setMonitor(Number(no)).catch(fail)}
          />
        </Row>
      )}
    </>
  );
}
