// @vitest-environment node
import { expect, it } from "vitest";
import { backgroundLaunch, loginItemChange } from "../src/main/desktopStartup";

it("설치·로그인 실행에서만 기본 창을 숨긴다", () => {
  expect(backgroundLaunch(true, ["cube", "--setup-background"])).toBe(true);
  expect(backgroundLaunch(true, ["cube", "--background"])).toBe(true);
  expect(backgroundLaunch(true, ["cube"])).toBe(false);
  expect(backgroundLaunch(false, ["cube", "--background"])).toBe(false);
});

it("설치와 사용자 설정 변경에만 로그인 항목을 맞춘다", () => {
  expect(loginItemChange(true, true, undefined, true)).toBe(true);
  expect(loginItemChange(true, true, undefined, false)).toBe(true);
  expect(loginItemChange(true, false, undefined, true)).toBe(false);
  expect(loginItemChange(true, false, true, false)).toBe(true);
  expect(loginItemChange(true, false, false, true)).toBe(true);
  expect(loginItemChange(true, true, true, true)).toBe(false);
  expect(loginItemChange(false, true, undefined, true)).toBe(false);
});
