import { expect, it } from "vitest";
import { emptyHistory, record, redo, undo } from "../src/renderer/model/history";
it("기록 한도와 되돌리기·다시 하기·분기", () => {
  let h = emptyHistory<number>();
  expect(undo(h, 0)).toBeNull();
  for (let i = 0; i < 105; i++) h = record(h, i);
  expect(h.past).toHaveLength(100);
  expect(h.past[0]).toBe(5);
  const prev = undo(h, 105)!;
  expect(prev.value).toBe(104);
  expect(redo(prev.h, 104)?.value).toBe(105);
  expect(redo(record(prev.h, 104), 110)).toBeNull();
});
