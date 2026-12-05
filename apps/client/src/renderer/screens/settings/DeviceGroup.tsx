import { useState } from "react";
import { BATT_WARN, cubeView } from "../../model/devices";
import { Row } from "./Row";
import { PairBox } from "./PairBox";
import { Slider } from "./Slider";
import type { GroupProps } from "./GroupProps";

// 장치(시안 GROUPS[1]): 패드 · 등록한 큐브 · 장치 추가
export function DeviceGroup({ s, api, toast, fail }: GroupProps) {
  const p = s.settings.prefs;
  // 등록 해제는 한 번 더 눌러야 한다. 준비는 큐브(mac4)에 걸어서, 그사이 그 자리에 다른 큐브가 오면 풀린 것으로 본다
  const [armed, setArmed] = useState<string | null>(null);
  return (
    <>
      <h3>패드</h3>
      <Row title="패드 LED 밝기" desc="100%보다 높일 수는 없어요">
        <Slider
          label="패드 LED 밝기"
          value={p.padLed}
          onChange={(padLed) => void api.setPrefs({ padLed }).catch(fail)}
        />
      </Row>
      <Row title="큐브 윗면 밝기">
        <Slider
          label="큐브 윗면 밝기"
          value={p.cubeLed}
          onChange={(cubeLed) => void api.setPrefs({ cubeLed }).catch(fail)}
        />
      </Row>
      <Row title="배터리 경고 기준" desc="이보다 낮으면 충전하라고 알려요" value={`${BATT_WARN}%`} />
      <h3>등록한 큐브</h3>
      {s.cubes.length === 0 && <p className="note">등록한 큐브가 없어요.</p>}
      {s.cubes.map((c) => (
        <Row key={c.slot} title={`큐브 ${c.name}`} desc={`등록 번호 ${c.slot}, ${cubeView(s, c).text}`}>
          <button
            type="button"
            className={armed === c.mac4 ? "btn sm danger" : "btn sm ghost"}
            onBlur={() => setArmed((a) => (a === c.mac4 ? null : a))}
            onClick={() => {
              if (armed !== c.mac4) return setArmed(c.mac4);
              setArmed(null);
              void api.unregisterCube(c.slot).catch(fail);
            }}
          >
            {armed === c.mac4 ? "정말 해제" : "등록 해제"}
          </button>
        </Row>
      ))}
      <h3>장치 추가</h3>
      <PairBox s={s} api={api} toast={toast} fail={fail} />
    </>
  );
}
