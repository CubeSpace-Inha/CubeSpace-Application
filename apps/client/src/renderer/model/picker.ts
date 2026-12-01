import type { PickerItem, Snapshot } from "@cubespace/protocol";

// 스냅샷 → 고르기 목록에 그릴 값. 시안 pad-home.html의 pickHost 규칙(7칸까지 보이고 강조 칸이 가운데).
export const HOLD_MS = 1500; // core의 PICK_HOLD_MS와 같다
export const VISIBLE = 7;

export type PickerView = {
  cube: string; // 큐브 이름 A–F
  head: string; // "큐브 A · 창 고르기" 또는 "큐브 A · 프리셋 고르기"
  tiles: { item: PickerItem; on: boolean }[]; // 보이는 칸(왼쪽부터, 최대 VISIBLE)
  more: { before: number; after: number }; // 왼쪽·오른쪽에 가려진 칸 수
  left: number; // 남은 시간 비율 0~1
};

export function pickerView(s: Snapshot, now: number): PickerView | null {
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
    left: Math.min(Math.max((p.until - now) / HOLD_MS, 0), 1),
  };
}
