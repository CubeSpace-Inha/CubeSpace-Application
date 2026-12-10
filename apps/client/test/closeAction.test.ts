import { DEFAULT_PREFS } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { closeAction } from "../src/main/closeAction";

it("위젯으로 남기가 꺼져 있으면 끝낸다", () => {
  expect(closeAction({ ...DEFAULT_PREFS, tray: false })).toBe("quit");
  expect(closeAction(DEFAULT_PREFS)).toBe("hide");
  expect(closeAction(null)).toBe("hide"); // 아직 스냅샷을 못 받았으면 숨기기만 한다
});
