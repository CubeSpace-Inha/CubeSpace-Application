import type { Slot } from "@cubespace/protocol";

// ?ai=<슬롯> 값. 0~5 정수만 슬롯이고 그 밖(없음 · 글자 · 소수 · 범위 밖)은 null
export const parseAiSlot = (v: string | null): Slot | null =>
  v !== null && /^[0-5]$/.test(v) ? (Number(v) as Slot) : null;
