import type { Picker, PickerItem, Snapshot } from "@cubespace/protocol";
import { expect, test } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import { pickerView } from "../src/renderer/model/picker";

const items = (n: number): PickerItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), title: `창 ${i}`, sub: "VS Code", app: "VS Code" }));
const withPicker = (p: Partial<Picker>): Snapshot => ({
  ...OK,
  picker: { slot: 0, kind: "window", items: items(3), index: 0, level: 1, until: 1500, ...p },
});

test.each([
  [1, 0, ["0"]],
  [2, 0, ["0", "1"]],
  [2, 1, ["1", "0"]],
  [5, 0, ["3", "4", "0", "1", "2"]],
  [5, 4, ["2", "3", "4", "0", "1"]],
  [8, 0, ["5", "6", "7", "0", "1", "2", "3", "4"]],
] as const)("후보 %i개에서 %i번째를 고르면 고정된 위치를 중심으로 전부 보인다", (count, index, order) => {
  const v = pickerView(withPicker({ items: items(count), index }), 0)!;
  expect(v.tiles.map((t) => t.item.id)).toEqual(order);
  expect(v.tiles.filter((t) => t.on).map((t) => t.item.id)).toEqual([String(index)]);
});
test("돌려 둔 동안은 남은 시간이 없고, 0으로 세우면 확정까지 남은 비율(1 s 기준, 0~1)", () => {
  expect(pickerView(withPicker({ level: 1, until: 1500 }), 1000)!.left).toBeNull();
  const s = withPicker({ level: 0, until: 2000 });
  expect(pickerView(s, 1000)!.left).toBe(1);
  expect(pickerView(s, 1500)!.left).toBe(0.5);
  expect(pickerView(s, 9000)!.left).toBe(0);
});
test("머리 글: 창 고르기 · 프리셋 고르기. 목록이 없으면 null", () => {
  expect(pickerView(withPicker({ kind: "window" }), 0)!.head).toBe("큐브 A · 창 고르기");
  expect(pickerView(withPicker({ kind: "usage" }), 0)!.head).toBe("큐브 A · 프리셋 고르기");
  expect(pickerView({ ...OK, picker: null }, 0)).toBeNull();
});
