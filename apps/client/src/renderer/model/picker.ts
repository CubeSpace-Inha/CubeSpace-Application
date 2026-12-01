import type { PickerItem, Snapshot } from "@cubespace/protocol";

// 스냅샷 → 고르기 목록에 그릴 값. 시안 pad-home.html의 pickHost 규칙(7칸까지 보이고 강조 칸이 가운데).
// 다이얼을 조금(1) · 많이(2) 돌렸을 때 한 칸 넘기는 간격(ms). core picker.ts의 STEP_MS와 같다
export const STEP_MS = { 1: 1000, 2: 500 } as const;
export const VISIBLE = 7;

export type PickerView = {
  cube: string; // 큐브 이름 A–F
  head: string; // "큐브 A · 창 고르기" 또는 "큐브 A · 프리셋 고르기"
  tiles: { item: PickerItem; on: boolean }[]; // 보이는 칸(왼쪽부터, 최대 VISIBLE)
  more: { before: number; after: number }; // 왼쪽·오른쪽에 가려진 칸 수
};

export function pickerView(s: Snapshot): PickerView | null {
  const p = s.picker;
  const c = p && s.cubes.find((x) => x.slot === p.slot);
  if (!p || !c) return null;
  const n = p.items.length;
  const from = n <= VISIBLE ? 0 : Math.min(Math.max(p.index - 3, 0), n - VISIBLE);
  const to = Math.min(n, from + VISIBLE);
  return {
    cube: c.name,
    head: `큐브 ${c.name} · ${p.kind === "window" ? "창" : "프리셋"} 고르기`,
    tiles: p.items.slice(from, to).map((item, k) => ({ item, on: from + k === p.index })),
    more: { before: from, after: n - to },
  };
}
