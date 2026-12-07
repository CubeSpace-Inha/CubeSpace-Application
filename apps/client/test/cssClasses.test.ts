import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// CSS는 전역이라 같은 클래스를 두 파일이 정의하면 서로 덮어쓴다. jsdom은 배치를 못 봐서 이름 겹침 자체를 막는다
const FILES = ["screens/LedScreen.css", "parts/LedEditor.css", "parts/PicView.css", "parts/ImageImport.css"];
const classesOf = (file: string) => {
  const css = readFileSync(join(process.cwd(), "src/renderer", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = css.replace(/\{[^}]*\}/g, "{}"); // 선언부는 빼고 선택자만 남긴다
  return new Set([...selectors.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]));
};

it("LED 관련 CSS 파일끼리 같은 클래스를 정의하지 않는다", () => {
  const sets = FILES.map(classesOf);
  const dup: string[] = [];
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++)
      for (const c of sets[i]) if (sets[j].has(c)) dup.push(`${c} (${FILES[i]} · ${FILES[j]})`);
  expect(dup).toEqual([]);
});
