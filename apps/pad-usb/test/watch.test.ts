import { describe, expect, it } from "vitest";
import { createPinger, createPortWatch, nextPort } from "../src/watch";

describe("포트 지켜보기", () => {
  it("H가 1 s 안에 없으면 hello를 한 번 더, 2 s 안에 없으면 패드가 아니다(같은 칩을 쓰는 큐브 등)", () => {
    const w = createPortWatch(0);
    expect(w.check(999)).toBe("ok");
    expect(w.check(1000)).toBe("hello");
    expect(w.check(1500)).toBe("ok");
    expect(w.check(2000)).toBe("notPad");
  });

  it("H가 오면 패드다. 그 뒤 F가 2 s 끊기면 다시 연다", () => {
    const w = createPortWatch(0);
    w.line("H", 300);
    expect(w.check(2100)).toBe("ok"); // H로부터 2 s 전
    w.line("F", 2200);
    expect(w.check(4199)).toBe("ok");
    expect(w.check(4200)).toBe("stale");
  });

  it("잡글 줄은 H로 치지 않는다", () => {
    const w = createPortWatch(0);
    w.line(undefined, 100);
    w.line("#", 200);
    expect(w.check(2000)).toBe("notPad");
  });
});

describe("다음 포트", () => {
  it("패드가 아니었으면 목록의 다음 포트로, 끝이면 처음으로", () => {
    expect(nextPort(["a", "b", "c"], "a", "notPad")).toBe("b");
    expect(nextPort(["a", "b", "c"], "c", "notPad")).toBe("a");
    expect(nextPort(["a"], "a", "notPad")).toBe("a");
  });
  it("패드였던 포트가 끊기면 그 포트를 먼저, 없어졌으면 처음 것", () => {
    expect(nextPort(["a", "b"], "b", "stale")).toBe("b");
    expect(nextPort(["a", "b"], "b", "closed")).toBe("b");
    expect(nextPort(["a", "c"], "b", "closed")).toBe("a");
    expect(nextPort(["a", "c"], "b", "notPad")).toBe("a");
    expect(nextPort([], "b", "closed")).toBeUndefined();
    expect(nextPort(["a"], null, null)).toBe("a");
  });
});

describe("앱이 살아 있다는 ping", () => {
  it("앱이 붙어 있는 동안 1 s마다, 없으면 보내지 않는다(패드가 5 s 뒤 큐브 인식을 푼다)", () => {
    const due = createPinger();
    expect(due(0, false)).toBe(false);
    expect(due(100, true)).toBe(true);
    expect(due(600, true)).toBe(false);
    expect(due(1100, true)).toBe(true);
    expect(due(2200, false)).toBe(false);
    expect(due(2300, true)).toBe(true);
  });
});
