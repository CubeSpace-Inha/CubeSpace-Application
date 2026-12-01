import type { NoticeKind, Snapshot } from "@cubespace/protocol";
import { expect, test } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import { noticeText } from "../src/renderer/model/notice";

const at = (kind: NoticeKind, slot: 0 | 5 = 0): Snapshot => ({ ...OK, notice: { slot, kind, until: 0 } });

test("다섯 가지 이유마다 큐브 이름과 글이 붙는다", () => {
  expect(noticeText(at("noWindows"))).toBe("큐브 A · 고를 창이 없어요");
  expect(noticeText(at("noSettings"))).toBe("큐브 A · 전환 목록이 비어 있어요");
  expect(noticeText(at("oneSetting"))).toBe("큐브 A · 프리셋이 하나뿐이에요");
  expect(noticeText(at("full4"))).toBe("큐브 A · 화면은 네 칸까지예요");
  expect(noticeText(at("cantMove"))).toBe("큐브 A · 옮길 수 없는 창이에요");
});

test("알림이 없거나 그 큐브가 없으면 null", () => {
  expect(noticeText({ ...OK, notice: null })).toBeNull();
  expect(noticeText({ ...OK, cubes: [], notice: { slot: 0, kind: "full4", until: 0 } })).toBeNull();
});
