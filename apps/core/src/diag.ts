import type { Diag, DiagKey, DiagStat } from "@cubespace/protocol";

// 설정 > 테스트의 지연 측정. 최근 WINDOW개만 쥐고, 저장하지 않으며 스냅샷에도 싣지 않는다(바뀔 때마다 저장 · 전송하지 않게)
const WINDOW = 30;
const REACT_MAX_MS = 2000; // 큐브 자리 알림 뒤 이만큼 안에 나간 배치만 그 알림의 반응으로 본다

const KEYS: DiagKey[] = ["padPipe", "winPipe", "usb", "react", "layout", "place", "padLed"];

export type DiagStore = ReturnType<typeof createDiag>;

export function createDiag(now: () => number = () => performance.now()) {
  const samples = new Map<DiagKey, number[]>(KEYS.map((k) => [k, []]));
  let sensors: number[] | null = null;
  let sensorPeak: number[] | null = null;
  let moveAt: number | null = null; // 마지막 큐브 자리 알림을 받은 때
  let doneAt: number | null = null; // 마지막 창 배치 답을 받은 때

  function add(key: DiagKey, ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    const list = samples.get(key)!;
    list.push(ms);
    if (list.length > WINDOW) list.shift();
  }

  function stat(list: number[]): DiagStat | null {
    if (!list.length) return null;
    const round = (v: number) => Math.round(v * 10) / 10;
    return {
      last: round(list.at(-1)!),
      avg: round(list.reduce((a, b) => a + b, 0) / list.length),
      max: round(Math.max(...list)),
      n: list.length,
    };
  }

  return {
    add,
    // 패드 프로그램이 큐브 자리를 알렸다(padLink)
    moved() {
      moveAt = now();
    },
    // 창 배치를 보낸다(winLink): 직전 자리 알림이 있으면 그 사이 시간을 react로 잰다
    layoutSent() {
      if (moveAt !== null && now() - moveAt <= REACT_MAX_MS) add("react", now() - moveAt);
      moveAt = null;
    },
    // 창 배치 답(winLink) → 바뀐 패드 그림을 보냄(padLink): 그 사이 시간을 padLed로 잰다
    layoutDone() {
      doneAt = now();
    },
    frameSent() {
      if (doneAt !== null && now() - doneAt <= REACT_MAX_MS) add("padLed", now() - doneAt);
      doneAt = null;
    },
    setSensors(mv: number[] | null, peak: number[] | null) {
      sensors = mv;
      sensorPeak = peak;
    },
    // 패드가 끊기면 그 연결의 값은 버린다
    clear(keys: DiagKey[]) {
      for (const k of keys) samples.set(k, []);
      if (keys.includes("usb")) sensors = sensorPeak = null;
    },
    get(): Diag {
      return {
        stats: Object.fromEntries(KEYS.map((k) => [k, stat(samples.get(k)!)])) as Diag["stats"],
        sensors,
        sensorPeak,
      };
    },
  };
}
