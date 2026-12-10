import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { parseMarkdown } from "../src/renderer/model/markdown";
import { Markdown } from "../src/renderer/screens/ai/Markdown";

afterEach(cleanup);
const t = (v: string) => ({ t: "text", v });

it("제목 1~3과 문단", () => {
  expect(parseMarkdown("# 하나\n## 둘\n### 셋\n본문 줄\n이어서")).toEqual([
    { t: "h", level: 1, v: [t("하나")] },
    { t: "h", level: 2, v: [t("둘")] },
    { t: "h", level: 3, v: [t("셋")] },
    { t: "p", v: [t("본문 줄 이어서")] },
  ]);
});

it("굵게 · 인라인 코드 · 목록 · 인용", () => {
  expect(parseMarkdown("a **b** `c`\n\n- x\n* y\n\n1. 일\n2. 이\n\n> 인용\n> 둘째")).toEqual([
    { t: "p", v: [t("a "), { t: "b", v: "b" }, t(" "), { t: "code", v: "c" }] },
    { t: "ul", items: [[t("x")], [t("y")]] },
    { t: "ol", items: [[t("일")], [t("이")]] },
    { t: "quote", v: [t("인용"), t(" 둘째")] },
  ]);
});

it("코드 블록은 안쪽 글을 풀지 않는다", () => {
  expect(parseMarkdown("```ts\nconst **a** = 1;\n\n- b\n```\n끝")).toEqual([
    { t: "code", v: "const **a** = 1;\n\n- b" },
    { t: "p", v: [t("끝")] },
  ]);
});

it("표", () => {
  expect(parseMarkdown("| 이름 | 값 |\n| --- | :-: |\n| a | `1` |\n| b | 2 |")).toEqual([
    {
      t: "table",
      head: [[t("이름")], [t("값")]],
      rows: [
        [[t("a")], [{ t: "code", v: "1" }]],
        [[t("b")], [t("2")]],
      ],
    },
  ]);
});

it("링크는 http(s)만, 이미지는 대체 글만, HTML은 글자", () => {
  expect(parseMarkdown("[좋음](https://a.com/x) [나쁨](javascript:alert(1))")).toEqual([
    { t: "p", v: [{ t: "a", v: "좋음", href: "https://a.com/x" }, t(" [나쁨](javascript:alert(1))")] },
  ]);
  expect(parseMarkdown("![로고](https://a.com/i.png)")).toEqual([{ t: "p", v: [t("로고")] }]);
  expect(parseMarkdown("<script>x()</script>")).toEqual([{ t: "p", v: [t("<script>x()</script>")] }]);
});

it("CRLF 줄바꿈도 같은 결과", () => {
  const lf = "# 제목\n\n- x\n- y\n\n> 인용\n\n| a | b |\n| - | - |\n| 1 | 2 |";
  expect(parseMarkdown(lf.replaceAll("\n", "\r\n"))).toEqual(parseMarkdown(lf));
});

it("Markdown: 링크 단추와 경로 코드를 누르면 알린다", () => {
  const onLink = vi.fn();
  const onPath = vi.fn();
  render(
    createElement(Markdown, {
      text: "[문서](https://a.com) `src/a.ts` `other.ts` <b>x</b> [js](javascript:1)",
      onLink,
      onPath,
      paths: ["src/a.ts"],
    }),
  );
  // 누르기 전에 어디로 가는지 볼 수 있게 주소를 title로 둔다
  expect(screen.getByRole("button", { name: "문서" }).getAttribute("title")).toBe("https://a.com");
  fireEvent.click(screen.getByRole("button", { name: "문서" }));
  expect(onLink).toHaveBeenCalledWith("https://a.com");
  fireEvent.click(screen.getByRole("button", { name: "src/a.ts" }));
  expect(onPath).toHaveBeenCalledWith("src/a.ts");
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(document.querySelector("b")).toBeNull();
  expect(document.body.textContent).toContain("<b>x</b>");
});
