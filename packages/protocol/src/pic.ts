// 큐브 LED 그림(여러 색 · 여러 장). 펌웨어 pic.h와 같은 바이트 모양 · 검사 규칙을 쓴다.

export type LedFrame = { ms: number; px: number[] }; // 64칸(행 우선), 0 = 꺼짐, 1~palette.length
export type LedPic = { loop: boolean; palette: string[]; frames: LedFrame[] };

export const PIC_MAX = 593; // 4 + 3 * 15 + 2 * 16 + 32 * 16
const MAX_COLORS = 15;
const MAX_FRAMES = 16;

// 펌웨어 결과 번호. 100 · 101은 앱이 붙인 번호
export const PIC_CODE = {
  ok: 0,
  badCrc: 1,
  badFormat: 2,
  storeFail: 3,
  cut: 4,
  gone: 9,
  timeout: 100,
  unsupported: 101,
} as const;

// CRC-16/CCITT-FALSE: 다항식 0x1021, 처음 0xFFFF, 반사 · 끝 XOR 없음
export function crc16(b: Uint8Array): number {
  let crc = 0xffff;
  for (const x of b) {
    crc ^= x << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function checkPic(p: unknown): p is LedPic {
  if (typeof p !== "object" || p === null) return false;
  const { loop, palette, frames } = p as Partial<LedPic>;
  if (typeof loop !== "boolean") return false;
  if (!Array.isArray(palette) || palette.length < 1 || palette.length > MAX_COLORS) return false;
  if (!palette.every((c) => typeof c === "string" && /^#[0-9A-Fa-f]{6}$/.test(c))) return false;
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_FRAMES) return false;
  return frames.every(
    (f) =>
      typeof f === "object" &&
      f !== null &&
      Number.isInteger(f.ms) &&
      f.ms >= 1 &&
      f.ms <= 65535 &&
      Array.isArray(f.px) &&
      f.px.length === 64 &&
      f.px.every((v) => Number.isInteger(v) && v >= 0 && v <= palette.length),
  );
}

export function encodePic(p: LedPic): Uint8Array {
  const c = p.palette.length;
  const m = p.frames.length;
  const out = new Uint8Array(4 + 3 * c + 2 * m + 32 * m);
  out.set([1, p.loop ? 1 : 0, c, m]);
  let o = 4;
  for (const col of p.palette) {
    const n = parseInt(col.slice(1), 16);
    out.set([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff], o);
    o += 3;
  }
  for (const f of p.frames) {
    out[o++] = f.ms & 0xff;
    out[o++] = f.ms >> 8;
  }
  for (const f of p.frames) for (let i = 0; i < 64; i += 2) out[o++] = (f.px[i] << 4) | f.px[i + 1]; // 앞 칸이 높은 4비트
  return out;
}

export function decodePic(b: Uint8Array): LedPic | null {
  if (b.length < 4 || b.length > PIC_MAX) return null;
  if (b[0] !== 1 || b[1] & ~1) return null;
  const c = b[2];
  const m = b[3];
  if (c < 1 || c > MAX_COLORS || m < 1 || m > MAX_FRAMES) return null;
  if (4 + 3 * c + 2 * m + 32 * m !== b.length) return null;
  const palette: string[] = [];
  let o = 4;
  for (let i = 0; i < c; i++, o += 3)
    palette.push(
      "#" +
        [b[o], b[o + 1], b[o + 2]]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("")
          .toUpperCase(),
    );
  const ms: number[] = [];
  for (let i = 0; i < m; i++, o += 2) {
    const v = b[o] | (b[o + 1] << 8);
    if (v === 0) return null;
    ms.push(v);
  }
  const frames: LedFrame[] = [];
  for (let i = 0; i < m; i++) {
    const px: number[] = [];
    for (let j = 0; j < 32; j++, o++) {
      if (b[o] >> 4 > c || (b[o] & 15) > c) return null;
      px.push(b[o] >> 4, b[o] & 15);
    }
    frames.push({ ms: ms[i], px });
  }
  return { loop: !!(b[1] & 1), palette, frames };
}

// 같은 그림인지 가르는 열쇠(올린 기록 비교용). CRC-16은 다른 그림끼리 자주 겹쳐 FNV-1a 32비트로 센다
export function picKey(p: LedPic): number {
  let h = 0x811c9dc5;
  for (const x of encodePic(p)) h = Math.imul(h ^ x, 0x01000193);
  return h >>> 0;
}

// 시계 방향 deg도. 칸 (행 y, 열 x)를 (행 x, 열 7 − y)로 옮기는 것을 (360 − d) / 90 % 4번 한다(pad-usb rotateRows와 같다)
export function rotatePic(p: LedPic, deg: 0 | 90 | 180 | 270): LedPic {
  const n = ((360 - deg) / 90) % 4;
  if (n === 0) return p;
  return {
    ...p,
    frames: p.frames.map((f) => {
      let px = f.px;
      for (let k = 0; k < n; k++) {
        const next = new Array<number>(64);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) next[x * 8 + 7 - y] = px[y * 8 + x];
        px = next;
      }
      return { ms: f.ms, px };
    }),
  };
}

export function frameAt(p: LedPic, elapsedMs: number): number {
  const total = p.frames.reduce((s, f) => s + f.ms, 0);
  let t = p.loop ? elapsedMs % total : elapsedMs;
  if (t >= total) return p.frames.length - 1;
  for (let i = 0; i < p.frames.length; i++) {
    if (t < p.frames[i].ms) return i;
    t -= p.frames[i].ms;
  }
  return p.frames.length - 1;
}
