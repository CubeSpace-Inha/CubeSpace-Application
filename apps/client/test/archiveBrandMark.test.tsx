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
  render(<ArchiveBrandMark brand="Acme" label="Acme 공식 저장소" />);
  const mark = screen.getByRole("img", { name: "Acme 공식 저장소" });
  expect(mark.className).toBe("archiveBrandInitial");
  expect(mark.textContent).toBe("A");
});

it("공식 저장소 회사는 모두 로고로 표시한다", () => {
  for (const brand of ["Anthropic", "OpenAI", "Obsidian", "Google", "Microsoft", "Cloudflare", "Expo"]) {
    render(<ArchiveBrandMark brand={brand} label={brand} />);
    expect(screen.getByRole("img", { name: brand }).className).toBe("archiveBrandMark");
  }
});
