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

test("7칸 이하면 전부 보이고 강조 칸만 on", () => {
  const v = pickerView(withPicker({ items: items(4), index: 2 }), 0)!;
  expect(v.tiles.map((t) => t.on)).toEqual([false, false, true, false]);
  expect(v.more).toEqual({ before: 0, after: 0 });
});
test("7칸을 넘으면 강조 칸을 따라 밀린다", () => {
  const at = (index: number) => pickerView(withPicker({ items: items(10), index }), 0)!;
  expect(at(0).more).toEqual({ before: 0, after: 3 });
  expect(at(5).tiles.map((t) => t.item.id)).toEqual(["2", "3", "4", "5", "6", "7", "8"]);
  expect(at(5).more).toEqual({ before: 2, after: 1 });
  expect(at(9).more).toEqual({ before: 3, after: 0 });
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
