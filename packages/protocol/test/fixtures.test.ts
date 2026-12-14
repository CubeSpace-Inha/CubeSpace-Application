import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEnvelope, PROTOCOL_VERSION } from "../src/envelope";

// 견본은 C#(win-driver)도 같이 읽는다. 여기서는 봉투 모양과 type만 확인한다.
const dir = join(__dirname, "../fixtures");
const TYPES: Record<string, string[]> = {
  win: [
    "listWindows",
    "listMonitors",
    "applyLayout",
    "cancelPlacement",
    "command",
    "launch",
    "appIcon",
    "result",
    "windowOpened",
    "windowClosed",
    "attention",
    "banner",
  ],
  pad: [
    "hello",
    "sync",
    "cube",
    "dial",
    "tap",
    "tap1",
    "tap3",
    "padButton",
    "diag",
    "led",
    "find",
    "error",
    "padFrame",
    "padBright",
    "cubeBright",
    "stats",
    "sensors",
    "pic",
    "picClear",
    "picResult",
  ],
};

describe("fixtures", () => {
  for (const group of Object.keys(TYPES))
    for (const f of readdirSync(join(dir, group)))
      it(`${group}/${f}`, () => {
        const e = parseEnvelope(readFileSync(join(dir, group, f), "utf8"));
        expect(e.v).toBe(PROTOCOL_VERSION);
        expect(TYPES[group]).toContain(e.type);
      });
});

describe("Mac 견본", () => {
  it("windowOpened.mac.json은 번들 id와 앱 이름을 싣는다", () => {
    const e = parseEnvelope(readFileSync(join(dir, "win/windowOpened.mac.json"), "utf8"));
    expect(e.payload).toMatchObject({ hwnd: "8013", exe: "com.apple.finder", app: "Finder" });
  });
});

it("새 드라이버의 창은 8×8 RGBA를 보내고 옛 창도 읽힌다", () => {
  const opened = (file: string) => parseEnvelope(readFileSync(join(dir, "win", file), "utf8")).payload;
  expect(opened("windowOpened.mac.json")).toMatchObject({ iconRgba: expect.stringMatching(/^[0-9a-f]{512}$/i) });
  expect(opened("windowOpened.json")).not.toHaveProperty("iconRgba");
});

describe("parseEnvelope", () => {
  it("모양이 틀리면 던진다", () => {
    expect(() => parseEnvelope("[]")).toThrow();
    expect(() => parseEnvelope('{"v":1,"type":"x","ts":1}')).toThrow("payload");
    expect(() => parseEnvelope('{"v":1,"type":"x","ts":1,"payload":{},"id":3}')).toThrow("id");
  });
});
