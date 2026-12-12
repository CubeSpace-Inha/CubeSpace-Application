import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ArchiveBrandMark } from "../src/renderer/screens/presets/ArchiveBrandMark";

afterEach(cleanup);

it("로고가 있는 회사는 마스크 그림으로 표시한다", () => {
  render(<ArchiveBrandMark brand="Anthropic" label="Anthropic 공식 저장소" />);
  const mark = screen.getByRole("img", { name: "Anthropic 공식 저장소" });
  expect(mark.className).toBe("archiveBrandMark");
  expect(mark.dataset.brand).toBe("anthropic");
});

it("로고가 없는 회사는 빈 사각형 대신 첫 글자로 표시한다", () => {
  render(<ArchiveBrandMark brand="Google" label="Google 공식 저장소" />);
  const mark = screen.getByRole("img", { name: "Google 공식 저장소" });
  expect(mark.className).toBe("archiveBrandInitial");
  expect(mark.textContent).toBe("G");
});
