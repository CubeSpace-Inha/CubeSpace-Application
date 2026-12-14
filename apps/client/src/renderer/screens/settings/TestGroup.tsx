import { useEffect, useState } from "react";
import type { Diag, DiagKey, DiagStat, LedTest } from "@cubespace/protocol";
import { Row } from "./Row";
import { Choice } from "./Choice";
import { Switch } from "../../parts/Switch";
import type { GroupProps } from "./GroupProps";

// 설정 > 테스트: 지연 시간, LED 테스트, 패드 적외선 센서. 측정은 이 화면이 열린 동안만 묻고(0.5초마다,
// 센서를 보는 동안은 패드 프레임에 맞춰 50 ms마다), 화면을 떠나면 LED · 센서 테스트를 끈다
export const POLL_MS = 500;
export const SENSOR_POLL_MS = 50;
const ROWS = 7;
const COLS = 11;

const STATS: [DiagKey, string, string][] = [
  ["padPipe", "앱 ↔ 패드 프로그램", "1초마다 보내는 확인 신호의 왕복"],
  ["winPipe", "앱 ↔ 창 프로그램", "1초마다 보내는 확인 신호의 왕복"],
  ["usb", "패드 USB 왕복", "PC → 패드 → PC. 패드의 50 ms 주기가 들어 있어요"],
  ["place", "큐브 놓기 → 식별", "놓은 큐브가 어느 큐브인지 정하기까지. 애매하면 적외선을 잠깐 꺼서 확인해요"],
  ["react", "큐브 이동 → 창 배치 요청", "큐브 자리를 받은 뒤 앱이 배치를 정하기까지"],
  ["layout", "창 배치", "창 프로그램에 배치를 맡기고 답을 받기까지"],
  ["padLed", "창 배치 → 패드 LED", "창이 옮겨진 뒤 패드 그림이 바뀌기까지(창 자리는 0.25초마다 읽어요)"],
];

const LED_TESTS: readonly (readonly [LedTest, string])[] = [
  ["off", "끄기"],
  ["colors", "색 띠"],
  ["cycle", "색 순환"],
  ["white", "흰색"],
  ["cubes", "큐브 윗면"],
];

export const fmtStat = (st: DiagStat | null) => (st ? `${st.last} ms · 평균 ${st.avg} · 최대 ${st.max}` : "측정 전");

// 창(OS) 알림 한 번. 지원하지 않거나 막혀 있으면 이유를 알림 글로 알린다
export async function sendTestNotification(toast: (text: string) => void) {
  if (typeof Notification === "undefined") return toast("이 환경은 창 알림을 지원하지 않아요");
  const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (perm !== "granted") return toast("창 알림이 막혀 있어요. 시스템 설정에서 허용해 주세요");
  new Notification("CubeSpace", { body: "창 알림 테스트예요" });
}

export function TestGroup({ s, api, toast, fail }: GroupProps) {
  const [diag, setDiag] = useState<Diag | null>(null);
  const [led, setLed] = useState<LedTest>("off");
  const [sensors, setSensors] = useState(false);
  const online = s.pad.session === "up";

  useEffect(() => {
    let alive = true;
    const read = () =>
      api.getDiag().then(
        (d) => alive && setDiag(d),
        () => {},
      );
    void read();
    const t = setInterval(read, sensors ? SENSOR_POLL_MS : POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [api, sensors]);

  // 화면을 떠나면 테스트를 끈다(패드가 테스트 그림에 남지 않게)
  useEffect(() => () => void api.setTest({ led: "off", sensors: false }).catch(() => {}), [api]);

  const set = (next: { led: LedTest; sensors: boolean }) => {
    setLed(next.led);
    setSensors(next.sensors);
    void api.setTest(next).catch(fail);
  };

  return (
    <>
      <h3>지연 시간</h3>
      <p className="note">최근 30번의 측정이에요. 큐브를 놓거나 옮기면 아래 줄들이 채워져요.</p>
      {STATS.map(([key, title, desc]) => (
        <Row key={key} title={title} desc={desc} value={fmtStat(diag?.stats[key] ?? null)} />
      ))}
      <h3>LED 테스트</h3>
      <Row
        title="패드 · 큐브 LED"
        desc={online ? "꺼지거나 색이 다른 칸이 있는지 봐요" : "패드가 연결되어 있지 않아요"}
      >
        <Choice label="LED 테스트" options={LED_TESTS} value={led} onChange={(v) => set({ led: v, sensors })} />
      </Row>
      <h3>창 알림</h3>
      <Row title="창 알림 보내기" desc="누르면 OS 알림이 한 번 떠요">
        <button type="button" className="btn sm ghost" onClick={() => void sendTestNotification(toast).catch(fail)}>
          알림 보내기
        </button>
      </Row>
      <h3>적외선 센서</h3>
      <Row title="패드 센서 보기" desc="큐브를 올리면 그 자리 칸이 밝아져요(7 × 11칸, mV)">
        <Switch label="패드 센서 보기" checked={sensors} onChange={(v) => set({ led, sensors: v })} />
      </Row>
      {sensors && (
        <div className="sensor-pair">
          <div>
            <h3>실시간</h3>
            <p className="note">지금 들어오는 값이에요(0.5초마다).</p>
            <SensorGrid mv={diag?.sensors ?? null} />
          </div>
          <div>
            <h3>누적 최댓값</h3>
            <p className="note">센서 보기를 켠 뒤로 칸마다 가장 컸던 값이에요. 끄면 지워져요.</p>
            <SensorGrid mv={diag?.sensorPeak ?? null} label="패드 적외선 센서 최댓값" />
          </div>
        </div>
      )}
    </>
  );
}

// 칸마다 값과 밝기. 밝기는 이번 판의 가장 작은 값 ~ 가장 큰 값으로 나눈다
export function SensorGrid({ mv, label = "패드 적외선 센서 값" }: { mv: number[] | null; label?: string }) {
  if (!mv || mv.length !== ROWS * COLS) return <p className="note">센서 값을 기다리고 있어요.</p>;
  const lo = Math.min(...mv);
  const span = Math.max(...mv) - lo || 1;
  return (
    <div className="sensors" role="img" aria-label={label}>
      {mv.map((v, i) => (
        <span key={i} style={{ "--a": ((v - lo) / span).toFixed(2) } as React.CSSProperties}>
          {v}
        </span>
      ))}
    </div>
  );
}
