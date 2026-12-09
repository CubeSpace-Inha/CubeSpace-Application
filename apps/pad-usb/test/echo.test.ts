import { describe, expect, it } from "vitest";
import { createEcho, ECHO_EVERY_MS } from "../src/echo";
import { out, parseLine } from "../src/lines";

describe("echo", () => {
  it("2초마다 번호를 내고, 돌아온 번호의 왕복 시간을 준다", () => {
    const e = createEcho();
    expect(e.due(0)).toBe(1);
    expect(e.due(100)).toBeNull();
    expect(e.got(1, 30)).toBe(30);
    expect(e.got(1, 40)).toBeNull(); // 한 번만
    expect(e.due(ECHO_EVERY_MS)).toBe(2);
    expect(e.got(9, 10)).toBeNull(); // 모르는 번호
  });

  it("5초 넘게 답이 없던 번호는 잊는다", () => {
    const e = createEcho();
    e.due(0);
    e.due(6000);
    expect(e.got(1, 6001)).toBeNull();
  });

  it("줄: echo,<n> 보내고 P,<n>을 읽는다", () => {
    expect(out.echo(42)).toBe("echo,42\n");
    expect(parseLine("P,42\r\n")).toEqual({ k: "P", n: 42 });
    expect(parseLine("P,70000")).toBeNull();
    expect(parseLine("P")).toBeNull();
  });
});
