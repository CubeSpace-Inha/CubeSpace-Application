import type { Picker, PickerItem, Snapshot } from "@cubespace/protocol";
import { expect, test } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import { pickerView } from "../src/renderer/model/picker";

const items = (n: number): PickerItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), title: `창 ${i}`, sub: "VS Code", app: "VS Code" }));
const withPicker = (p: Partial<Picker>): Snapshot => ({
  ...OK,
  picker: { slot: 0, kind: "window", items: items(3), index: 0, until: 1500, ...p },
});

test("7칸 이하면 전부 보이고 강조 칸만 on", () => {
  const v = pickerView(withPicker({ items: items(4), index: 2, until: 1500 }), 0)!;
  expect(v.tiles.map((t) => t.on)).toEqual([false, false, true, false]);
  expect(v.more).toEqual({ before: 0, after: 0 });
  expect(v.left).toBe(1);
});
test("7칸을 넘으면 강조 칸을 따라 밀린다", () => {
  const at = (index: number) => pickerView(withPicker({ items: items(10), index, until: 1500 }), 0)!;
  expect(at(0).more).toEqual({ before: 0, after: 3 });
  expect(at(5).tiles.map((t) => t.item.id)).toEqual(["2", "3", "4", "5", "6", "7", "8"]);
  expect(at(5).more).toEqual({ before: 2, after: 1 });
  expect(at(9).more).toEqual({ before: 3, after: 0 });
});
test("남은 시간 비율은 0과 1 사이", () => {
  const s = withPicker({ items: items(2), index: 0, until: 1500 });
  expect(pickerView(s, 750)!.left).toBe(0.5);
  expect(pickerView(s, 9000)!.left).toBe(0);
});
test("머리 글: 창 고르기 · 프리셋 고르기. 목록이 없으면 null", () => {
  expect(pickerView(withPicker({ kind: "window" }), 0)!.head).toBe("큐브 A · 창 고르기");
  expect(pickerView(withPicker({ kind: "usage" }), 0)!.head).toBe("큐브 A · 프리셋 고르기");
  expect(pickerView({ ...OK, picker: null }, 0)).toBeNull();
});
