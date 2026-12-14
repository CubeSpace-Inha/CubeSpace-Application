// 실물 패드와 주고받는 USB 시리얼 줄. 순수 함수만 둔다.
export type PadEvent = "placed" | "removed" | "tap1" | "tap2" | "tap3" | "dock" | "lowbatt" | "sleep";
export type DialLevel = -2 | -1 | 0 | 1 | 2;
export type BattState = 0 | 1 | 2; // 배터리 · 도크 · USB

export type PadLine =
  | { k: "H"; fw: string; mac: string; zero: number[] }
  | { k: "L"; slots: (string | null)[] }
  | { k: "F"; ms: number; mv: number[] }
  | { k: "C"; slot: number; up: true; mac: string }
  | { k: "C"; slot: number; up: false }
  | { k: "E"; slot: number; seq: number; ev: PadEvent }
  | { k: "D"; slot: number; seq: number; level: DialLevel }
  | { k: "B"; slot: number; seq: number; mv: number; pct: number; state: BattState }
  | { k: "A"; ms: number; slot: number; seq: number; ax: number; ay: number }
  | { k: "K"; n: number } // 옆 버튼 짧게 누름. n = 누른 횟수(uint8, 넘으면 0부터)
  | { k: "G"; slot: number; scene: number; code: number } // 그림 올리기 · 지우기 결과(0 성공)
  | { k: "P"; n: number } // echo 답(지연 측정)
  | { k: "V"; slot: number; hash: string } // 빌드 해시(앞 8바이트, 소문자 hex 16). 칸 0 = 패드
  | { k: "U"; slot: number; stage: number; val: number } // 펌웨어 올리기 진행 · 결과
  | { k: "O"; slot: number; off: number; ok: boolean } // 올리기 조각 결과
  | { k: "#"; text: string };

const EVENTS: readonly string[] = ["placed", "removed", "tap1", "tap2", "tap3", "dock", "lowbatt", "sleep"];
const CELLS = 77;

function int(s: string | undefined): number | null {
  return s !== undefined && /^-?\d+$/.test(s) ? Number(s) : null;
}

function slotOf(s: string | undefined): number | null {
  const n = int(s);
  return n !== null && n >= 1 && n <= 6 ? n : null;
}

function ints(parts: string[]): number[] | null {
  const nums = parts.map(int);
  return nums.every((n) => n !== null) ? (nums as number[]) : null;
}

// 부팅 잡글·깨진 줄은 null: 읽는 쪽이 조용히 버린다.
export function parseLine(raw: string): PadLine | null {
  const s = raw.replace(/\r?\n?$/, "");
  if (s.startsWith("#")) return { k: "#", text: s.slice(1) };
  const p = s.split(",");
  switch (p[0]) {
    case "H": {
      const zero = ints(p.slice(3));
      return p.length === 10 && p[1] && p[2] && zero ? { k: "H", fw: p[1], mac: p[2], zero } : null;
    }
    case "F": {
      const ms = int(p[1]);
      const mv = ints(p.slice(2));
      return ms !== null && mv && mv.length === CELLS ? { k: "F", ms, mv } : null;
    }
    case "L": {
      const slots = p.slice(1);
      if (slots.length > 6 || slots.some((mac) => mac !== "-" && !/^[0-9a-f]{12}$/i.test(mac))) return null;
      return { k: "L", slots: slots.map((mac) => (mac === "-" ? null : mac)) };
    }
    case "C": {
      const slot = slotOf(p[1]);
      if (slot === null) return null;
      if (p.length === 3 && p[2] === "down") return { k: "C", slot, up: false };
      return p.length === 4 && p[2] === "up" && p[3] ? { k: "C", slot, up: true, mac: p[3] } : null;
    }
    case "E": {
      const slot = slotOf(p[1]);
      const seq = int(p[2]);
      return p.length === 4 && slot !== null && seq !== null && EVENTS.includes(p[3]!)
        ? { k: "E", slot, seq, ev: p[3] as PadEvent }
        : null;
    }
    case "D": {
      const slot = slotOf(p[1]);
      const n = ints([p[2] ?? "", p[3] ?? ""]);
      return p.length === 4 && slot !== null && n && n[0]! >= 0 && Math.abs(n[1]!) <= 2
        ? { k: "D", slot, seq: n[0]!, level: n[1] as DialLevel }
        : null;
    }
    case "B": {
      // 순번은 E·D와 같은 큐브 카운터라 빠진 사건을 셀 때 B도 포함한다
      const slot = slotOf(p[1]);
      const n = ints([p[2] ?? "", p[3] ?? "", p[4] ?? "", p[5] ?? ""]);
      return p.length === 6 &&
        slot !== null &&
        n &&
        n[0]! >= 0 &&
        n[1]! >= 0 &&
        n[2]! >= 0 &&
        n[2]! <= 100 &&
        n[3]! >= 0 &&
        n[3]! <= 2
        ? { k: "B", slot, seq: n[0]!, mv: n[1]!, pct: n[2]!, state: n[3] as BattState }
        : null;
    }
    case "A": {
      const slot = slotOf(p[2]);
      const n = ints([p[1] ?? "", p[3] ?? "", p[4] ?? "", p[5] ?? ""]);
      return p.length === 6 && slot !== null && n
        ? { k: "A", ms: n[0]!, slot, seq: n[1]!, ax: n[2]!, ay: n[3]! }
        : null;
    }
    case "P": {
      const n = int(p[1]);
      return p.length === 2 && n !== null && n >= 0 && n <= 65535 ? { k: "P", n } : null;
    }
    case "K": {
      const n = int(p[1]);
      return p.length === 2 && n !== null && n >= 0 && n <= 255 ? { k: "K", n } : null;
    }
    case "G": {
      const slot = slotOf(p[1]);
      const n = ints([p[2] ?? "", p[3] ?? ""]);
      return p.length === 4 && slot !== null && n && n[0]! >= 0 && n[0]! <= 255 && n[1]! >= 0
        ? { k: "G", slot, scene: n[0]!, code: n[1]! }
        : null;
    }
    case "V": {
      const slot = int(p[1]);
      return p.length === 3 && slot !== null && slot >= 0 && slot <= 6 && /^[0-9a-f]{16}$/.test(p[2]!)
        ? { k: "V", slot, hash: p[2]! }
        : null;
    }
    case "U": {
      const slot = slotOf(p[1]);
      const n = ints([p[2] ?? "", p[3] ?? ""]);
      return p.length === 4 && slot !== null && n && n[0]! >= 0 && n[1]! >= 0
        ? { k: "U", slot, stage: n[0]!, val: n[1]! }
        : null;
    }
    case "O": {
      const slot = slotOf(p[1]);
      const n = ints([p[2] ?? "", p[3] ?? ""]);
      return p.length === 4 && slot !== null && n && n[0]! >= 0 && (n[1] === 0 || n[1] === 1)
        ? { k: "O", slot, off: n[0]!, ok: n[1] === 1 }
        : null;
    }
    default:
      return null;
  }
}

const hex = (n: number, width: number) => n.toString(16).toUpperCase().padStart(width, "0");

export const out = {
  hello: () => "hello\n",
  scan: () => "scan\n",
  ping: () => "ping\n", // 앱이 살아 있다는 신호. 패드는 5 s 동안 없으면 그림을 지우고 큐브 인식을 푼다
  ack: (slot: number) => `ack,${slot}\n`,
  unlink: (slot: number) => `unlink,${slot}\n`,
  ident: (slot: number, ms: number) => `ident,${slot},${ms}\n`,
  led: (slot: number, rgb: string, blink: boolean, rows: number[]) =>
    `led,${slot},${rgb},${blink ? 1 : 0},${rows.map((r) => r.toString(16).toUpperCase().padStart(2, "0")).join("")}\n`,
  error: (slot: number, on: boolean) => `error,${slot},${on ? 1 : 0}\n`,
  frame: (cells: string) => `W${cells}\n`,
  echo: (n: number) => `echo,${n}\n`, // 지연 측정: 패드가 P,<n>으로 바로 답한다
  // 큐브 윗면 밝기 단계(펌웨어 pad_lines.h는 1 ~ 8만 받는다)
  cbright: (slot: number, step: number) => `cbright,${slot},${Math.round(Math.min(8, Math.max(1, step)))}\n`,
  bright: (pct: number) => `bright,${Math.round(Math.min(100, Math.max(0, pct)))}\n`, // 패드 LED 밝기(%)
  picBegin: (slot: number, scene: number, len: number, crc: number) => `pic,${slot},${scene},${len},${hex(crc, 4)}\n`,
  picData: (slot: number, off: number, bytes: Uint8Array) =>
    `Y${slot}${hex(off, 4)}${[...bytes].map((b) => hex(b, 2)).join("")}\n`,
  picEnd: (slot: number, scene: number) => `pice,${slot},${scene}\n`,
  otaBegin: (slot: number, len: number, sha256hex: string) => `Q${slot}${hex(len, 8)}${sha256hex}\n`,
  otaData: (slot: number, off: number, bytes: Uint8Array) =>
    `O${slot}${hex(off, 8)}${[...bytes].map((b) => hex(b, 2)).join("")}\n`,
  otaEnd: (slot: number) => `otae,${slot}\n`,
  otaAbort: (slot: number) => `otax,${slot}\n`,
  picClear: (slot: number, scene: number) => `picx,${slot},${scene}\n`, // scene 255 = 모두
};

// 앱의 Cube.mac4 꼴: MAC 끝 두 바이트를 "E5:F6"으로. 펌웨어는 "aa:bb:…" 꼴로 보내므로 16진 글자만 남긴다
export function cubeId(mac: string): string {
  const m = mac.toUpperCase().replace(/[^0-9A-F]/g, "");
  return `${m.slice(-4, -2)}:${m.slice(-2)}`;
}
