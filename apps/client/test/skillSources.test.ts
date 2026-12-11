import { expect, it } from "vitest";
import { isCatalogSkillDocument, officialSkillSource, skillDocumentUrl } from "../src/skillSources";
const commit = "c".repeat(40);

it.each([
  ["anthropics/skills", "skills/frontend-design", true],
  ["anthropics/claude-plugins-official", "plugins/plugin-dev/skills/skill-development", true],
  ["anthropics/claude-plugins-official", "external_plugins/community/skills/sample", false],
  ["openai/skills", "skills/.curated/define-goal", true],
  ["obsidianmd/obsidian-skills", "plugins/obsidian/skills/json-canvas", true],
  ["openai/skills", "skills/.curated/../define-goal", false],
  ["community/skills", "skills/frontend-design", false],
])("고정 커밋의 공식 스킬 원문 판별 %s/%s", (repo, path, valid) => {
  const tree = `https://github.com/${repo}/tree/${commit}/${path}`;
  const blob = tree.replace("/tree/", "/blob/") + "/SKILL.md";
  expect(!!officialSkillSource(tree)).toBe(valid);
  expect(isCatalogSkillDocument(blob)).toBe(valid);
  expect(isCatalogSkillDocument(tree)).toBe(false);
  expect(isCatalogSkillDocument(blob.replace(commit, "main"))).toBe(false);
  expect(isCatalogSkillDocument(blob.replace("github.com", "github.com.example.org"))).toBe(false);
});

it("독립 스킬 원문 링크를 열되 공식으로 표시하지 않는다", () => {
  const tree = `https://github.com/phuryn/pm-skills/tree/${commit}/pm-execution/skills/create-prd`;
  expect(officialSkillSource(tree)).toBeUndefined();
  expect(isCatalogSkillDocument(tree.replace("/tree/", "/blob/") + "/SKILL.md")).toBe(true);
});

it("skillDocumentUrl은 저장소와 상관없이 고정 커밋의 SKILL.md 주소를 만든다", () => {
  expect(skillDocumentUrl(`https://github.com/a/b/tree/${commit}/x/skills/y`)).toBe(
    `https://github.com/a/b/blob/${commit}/x/skills/y/SKILL.md`,
  );
  expect(skillDocumentUrl("https://example.com/a/b/tree/" + commit + "/x")).toBeUndefined();
  expect(skillDocumentUrl("https://github.com/a/b/tree/main/x")).toBeUndefined();
  expect(skillDocumentUrl(null)).toBeUndefined();
});
