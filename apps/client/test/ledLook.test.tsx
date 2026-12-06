import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LedIcon, type LedIconName } from "../src/renderer/parts/LedIcon";
import { Seg } from "../src/renderer/parts/Seg";

afterEach(cleanup);

it("새 색 변수 넷이 밝게 · 어둡게 · data-theme 세 곳에 모두 있다", () => {
  const css = readFileSync(join(process.cwd(), "src/renderer/styles/tokens.css"), "utf8");
  // 밝게 :root, 시스템 어둡게 :root:not([data-theme="light"]), 강제 어둡게 :root[data-theme="dark"] 각 블록에 넷 모두
  const block = (start: string) => css.slice(css.indexOf(start), css.indexOf("}", css.indexOf(start)));
  const blocks = [block(":root {"), block(':root:not([data-theme="light"])'), block(':root[data-theme="dark"]')];
  for (const b of blocks) for (const v of ["--ink2:", "--accent-t:", "--bad-t:", "--lift:"]) expect(b).toContain(v);
  expect(blocks[1].toLowerCase()).toContain("--ink2: #d1d1d6");
});

it("Seg: 개수를 주면 이름 뒤에 붙고, 안 주면 지금과 같다", () => {
  render(
    <Seg
      label="종류"
      options={[
        ["a", "상호작용", 29],
        ["b", "앱 아이콘"],
      ]}
      value="a"
      onChange={() => {}}
    />,
  );
  expect(screen.getByRole("button", { name: "상호작용 29" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "앱 아이콘" }).textContent).toBe("앱 아이콘");
});

it("LedIcon은 이름마다 aria-hidden svg를 그린다", () => {
  const names: LedIconName[] = [
    "play",
    "stop",
    "onion",
    "eraser",
    "plus",
    "minus",
    "image",
    "left",
    "right",
    "copy",
    "trash",
    "check",
    "alert",
  ];
  const { container } = render(
    <>
      {names.map((n) => (
        <LedIcon key={n} name={n} />
      ))}
    </>,
  );
  const svgs = container.querySelectorAll("svg[aria-hidden='true']");
  expect(svgs).toHaveLength(names.length);
  svgs.forEach((s) => expect(s.innerHTML.length).toBeGreaterThan(0));
});
