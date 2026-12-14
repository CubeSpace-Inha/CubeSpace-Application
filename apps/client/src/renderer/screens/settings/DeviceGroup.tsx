import { useState } from "react";
import { BATT_WARN, cubeView } from "../../model/devices";
import { Row } from "./Row";
import { PairBox } from "./PairBox";
import { CUBE_BRIGHT_STEPS, cubeBrightPct, cubeBrightStep } from "@cubespace/protocol";
import { Slider } from "./Slider";
import { StepSlider } from "./StepSlider";
import { DeviceSignal } from "./DeviceSignal";
import { FirmwareRows } from "./FirmwareRows";
import type { GroupProps } from "./GroupProps";

export function DeviceGroup({ s, api, toast, fail }: GroupProps) {
  const p = s.settings.prefs;
  const online = s.pad.session === "up";
  const signal = { api, toast, fail };
  const discovered = online ? (s.discovered ?? []) : [];
  const linked = s.cubes.filter((c) => c.link === "up").length + discovered.length;
  const total = s.cubes.length + discovered.length;
  // 등록 해제는 한 번 더 눌러야 한다. 준비는 큐브(mac4)에 걸어서, 그사이 그 자리에 다른 큐브가 오면 풀린 것으로 본다
  const [armed, setArmed] = useState<string | null>(null);
  return (
    <>
      <h3>패드</h3>
      <Row title="연결된 큐브" value={online ? `${linked} / ${total}개` : "패드 연결 끊김"} />
      <Row title="큐브 검색" desc={online ? "패드 USB 연결됨" : "패드 USB 연결 끊김"}>
        <DeviceSignal {...signal} connected={online} />
      </Row>
      <Row title="패드 LED 밝기" desc="100%보다 높일 수는 없어요">
        <Slider
          label="패드 LED 밝기"
          value={p.padLed}
          onChange={(padLed) => void api.setPrefs({ padLed }).catch(fail)}
        />
      </Row>
      <Row title="큐브 윗면 밝기" desc="실제로 밝기가 달라지는 8단계예요. 8단계가 원래 밝기예요">
        <StepSlider
          label="큐브 윗면 밝기"
          steps={CUBE_BRIGHT_STEPS}
          value={cubeBrightStep(p.cubeLed)}
          onChange={(step) => void api.setPrefs({ cubeLed: cubeBrightPct(step) }).catch(fail)}
        />
      </Row>
      <Row title="배터리 경고 기준" desc="이보다 낮으면 충전하라고 알려요" value={`${BATT_WARN}%`} />
      <h3>등록한 큐브</h3>
      {s.cubes.length === 0 && <p className="note">등록한 큐브가 없어요.</p>}
      {s.cubes.map((c) => (
        <Row
          key={c.mac4}
          title={`큐브 ${c.name}`}
          desc={`등록 번호 ${c.slot}, ${cubeView(s, c).text} · ${c.mac4}`}
          value={!online ? "확인 불가" : c.link === "up" ? "연결됨" : "연결 끊김"}
        >
          <DeviceSignal {...signal} connected={online && c.link === "up"} cube={{ id: c.mac4, name: c.name }} />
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
            {armed === c.mac4 ? "해제 확인" : "등록 해제"}
          </button>
        </Row>
      ))}
      {online && (
        <>
          <h3>새로 찾은 큐브</h3>
          {discovered.length === 0 && <p className="note">현재 연결된 미등록 큐브가 없어요.</p>}
          {discovered.map((id) => (
            <Row key={id} title={`큐브 ${id}`} desc="미등록" value="연결됨">
              <DeviceSignal {...signal} connected={online} cube={{ id, name: id }} />
            </Row>
          ))}
        </>
      )}
      <FirmwareRows s={s} api={api} toast={toast} fail={fail} />
      <h3>장치 추가</h3>
      <PairBox s={s} api={api} toast={toast} fail={fail} />
    </>
  );
}
