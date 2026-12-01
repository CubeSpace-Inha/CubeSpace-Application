// 실물 패드와 주고받는 USB 시리얼 줄(명세 7.4). 순수 함수만 둔다.
export type PadEvent = "placed" | "removed" | "tap2" | "turn_r" | "turn_l" | "dock" | "lowbatt" | "sleep";

export type PadLine =
  | { k: "H"; fw: string; mac: string; zero: number[] }
  | { k: "F"; ms: number; mv: number[] }
  | { k: "C"; slot: number; up: true; mac: string }
  | { k: "C"; slot: number; up: false }
  | { k: "E"; slot: number; seq: number; ev: PadEvent }
  | { k: "B"; slot: number; mv: number }
  | { k: "A"; ms: number; slot: number; seq: number; ax: number; ay: number }
  | { k: "#"; text: string };

const EVENTS: readonly string[] = ["placed", "removed", "tap2", "turn_r", "turn_l", "dock", "lowbatt", "sleep"];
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
    case "B": {
      const slot = slotOf(p[1]);
      const mv = int(p[2]);
      return p.length === 3 && slot !== null && mv !== null ? { k: "B", slot, mv } : null;
    }
    case "A": {
      const slot = slotOf(p[2]);
      const n = ints([p[1] ?? "", p[3] ?? "", p[4] ?? "", p[5] ?? ""]);
      return p.length === 6 && slot !== null && n
        ? { k: "A", ms: n[0]!, slot, seq: n[1]!, ax: n[2]!, ay: n[3]! }
        : null;
    }
    default:
      return null;
  }
}

export const out = {
  hello: () => "hello\n",
  ack: (slot: number) => `ack,${slot}\n`,
  unlink: (slot: number) => `unlink,${slot}\n`,
  ident: (slot: number, ms: number) => `ident,${slot},${ms}\n`,
  led: (slot: number, rgb: string, blink: boolean, rows: number[]) =>
    `led,${slot},${rgb},${blink ? 1 : 0},${rows.map((r) => r.toString(16).toUpperCase().padStart(2, "0")).join("")}\n`,
  frame: (cells: string) => `W${cells}\n`,
};

// 앱의 Cube.mac4 꼴: MAC 끝 두 바이트를 "E5:F6"으로.
export function cubeId(mac: string): string {
  const m = mac.toUpperCase();
  return `${m.slice(-4, -2)}:${m.slice(-2)}`;
}
