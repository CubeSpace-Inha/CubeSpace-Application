import { expect, it } from "vitest";
import { APP_ICONS, appIconPic, checkPic, windowAppPic } from "../src";

it("51개 기본 앱 그림은 8×8이고 팔레트와 빈 칸을 큐브 그림에 그대로 옮긴다", () => {
  expect(Object.keys(APP_ICONS)).toHaveLength(51);
  for (const [name, glyph] of Object.entries(APP_ICONS)) {
    expect(glyph.rows.split(" ")).toHaveLength(8);
    expect(glyph.rows.split(" ").every((row) => row.length === 8)).toBe(true);
    const pic = appIconPic(name)!;
    expect(checkPic(pic)).toBe(true);
    expect(pic.palette).toEqual(glyph.palette);
    expect(pic.frames[0]!.px.join("")).toBe(glyph.rows.replaceAll(" ", "").replaceAll(".", "0"));
  }
  expect(appIconPic("Chrome")!.palette).toContain("#EA4335");
  expect(appIconPic("constructor")).toBeNull();
});

it("앱별·사이트별 사용자 그림, 사이트 기본, 창 아이콘, 앱 기본 순서로 고른다", () => {
  const app = appIconPic("Chrome")!;
  const registered = appIconPic("YouTube")!;
  const picked = appIconPic("Slack")!;
  const native = appIconPic("Edge")!;
  const w = { app: "Chrome", site: "YouTube", icon: native };
  expect(windowAppPic({ Chrome: picked, YouTube: native }, w)).toBe(picked);
  expect(windowAppPic({ YouTube: picked }, w)).toBe(picked);
  expect(windowAppPic({}, w)).toEqual(registered);
  expect(windowAppPic({}, { ...w, site: undefined })).toEqual(native);
  expect(windowAppPic({}, { app: w.app })).toEqual(app);
  expect(windowAppPic({}, { app: "constructor" })).toBeNull();
});

it("클라우드에서 받은 앱·사이트 기본 그림을 표시하고 저장된 개인 그림을 우선한다", () => {
  const custom = appIconPic("Slack")!;
  const cloud = appIconPic("Notion")!;
  const catalog = { Chrome: cloud, YouTube: cloud, "추가 앱": cloud };
  expect(appIconPic("추가 앱", catalog)).toBe(cloud);
  expect(appIconPic("Google Chrome", catalog)).toBe(cloud);
  expect(windowAppPic({}, { app: "Chrome", site: "YouTube" }, catalog)).toBe(cloud);
  expect(windowAppPic({ Chrome: custom }, { app: "Google Chrome", site: "YouTube" }, catalog)).toBe(custom);
  expect(windowAppPic({ "Google Chrome": cloud, Chrome: custom }, { app: "Google Chrome" }, catalog)).toBe(cloud);
});

it("ChatGPT 매듭의 밝은 중심과 검은 획이 8×8 축소 후에도 구분된다", () => {
  const pic = appIconPic("ChatGPT")!;
  const color = (x: number, y: number) => {
    const index = pic.frames[0]!.px[y * 8 + x]!;
    return index ? pic.palette[index - 1] : "#000000";
  };
  expect(color(4, 3)).toBe("#FFFFFF");
  expect(color(3, 4)).toBe("#FFFFFF");
  expect(color(4, 2)).toBe("#000000");
  expect(color(3, 5)).toBe("#000000");
});
