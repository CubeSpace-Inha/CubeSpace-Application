import { describe, expect, it } from "vitest";
import { parseArgs } from "../../scripts/skillRelease/cli";

describe("parseArgs", () => {
  it("--tmp 없이도 id를 하나도 빠뜨리지 않는다", () => {
    expect(parseArgs(["approve", "a", "b"])).toEqual({ cmd: "approve", tmp: undefined, ids: ["a", "b"] });
  });

  it("--tmp와 그 값만 빼고 나머지를 id로 둔다", () => {
    expect(parseArgs(["publish", "--tmp", "/x", "a"])).toEqual({ cmd: "publish", tmp: "/x", ids: ["a"] });
  });

  it("approve에 id가 없으면 던진다", () => {
    expect(() => parseArgs(["approve"])).toThrow();
  });
});
