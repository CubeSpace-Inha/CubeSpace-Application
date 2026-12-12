import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isCatalogSkillDocument, officialSkillSource, skillDocumentUrl } from "../src/skillSources";
const commit = "c".repeat(40);
const load = (url: string) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8"));

it.each([
  ["anthropics/skills", "skills/frontend-design", "Anthropic"],
  ["anthropics/claude-plugins-official", "plugins/plugin-dev/skills/skill-development", "Anthropic"],
  ["anthropics/claude-plugins-official", "external_plugins/community/skills/sample", undefined],
  ["anthropics/knowledge-work-plugins", "data/skills/validate-data", "Anthropic"],
  ["openai/skills", "skills/.curated/define-goal", "OpenAI"],
  ["openai/plugins", "plugins/test-android-apps/skills/android-emulator-qa", "OpenAI"],
  ["obsidianmd/obsidian-skills", "plugins/obsidian/skills/json-canvas", "Obsidian"],
  ["google/skills", "skills/cloud/google-cloud-release-radar", "Google"],
  ["google/skills", "plugins/cloud/google-cloud-developer/skills/retrieving-developer-knowledge", "Google"],
  ["google-labs-code/stitch-skills", "plugins/stitch-utilities/skills/design-md", "Google"],
  ["google/elephant-goldfish-model", "openai/skills/egm-in-chat", "Google"],
  ["microsoft/skills", ".github/plugins/deep-wiki/skills/wiki-changelog", "Microsoft"],
  ["cloudflare/skills", "skills/web-perf", "Cloudflare"],
  ["expo/skills", "plugins/expo/skills/expo-animation", "Expo"],
  ["community/skills", "skills/frontend-design", undefined],
])("공식 배포자 판별 %s/%s", (repo, path, company) => {
  const tree = `https://github.com/${repo}/tree/${commit}/${path}`;
  expect(officialSkillSource(tree)?.company).toBe(company);
});

it.each([
  ["anthropics/skills", "skills/frontend-design", true],
  ["community/skills", "skills/frontend-design", true],
  ["openai/skills", "skills/.curated/../define-goal", false],
  ["openai/skills", "skills/./define-goal", false],
])("원문 링크는 github.com 고정 커밋의 SKILL.md만 연다 %s/%s", (repo, path, valid) => {
  const tree = `https://github.com/${repo}/tree/${commit}/${path}`;
  const blob = tree.replace("/tree/", "/blob/") + "/SKILL.md";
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

it("선정표의 공식 스킬은 공개된 것 모두 공식 배포자로 표시된다", () => {
  type Item = { id: string; repo: string; commit: string; dir: string };
  const selection = load("../../../docs/skill-archive-selection.json").skills as {
    id: string;
    selectionKind?: string;
  }[];
  const published = new Map<string, Item>(
    [
      ...(load("../../server/library/archive-releases.json") as Item[]),
      ...(load("../../server/library/library.json").skills as Item[]),
    ].map((s) => [s.id, s]),
  );
  const official = selection.filter((s) => s.selectionKind === "official" && published.has(s.id));
  expect(official.length).toBeGreaterThan(30);
  const missing = official
    .map((s) => published.get(s.id)!)
    .filter((s) => !officialSkillSource(`https://github.com/${s.repo}/tree/${s.commit}/${s.dir}`))
    .map((s) => `${s.repo}/${s.dir}`);
  expect(missing).toEqual([]);
});

it("skillDocumentUrl은 저장소와 상관없이 고정 커밋의 SKILL.md 주소를 만든다", () => {
  expect(skillDocumentUrl(`https://github.com/a/b/tree/${commit}/x/skills/y`)).toBe(
    `https://github.com/a/b/blob/${commit}/x/skills/y/SKILL.md`,
  );
  expect(skillDocumentUrl("https://example.com/a/b/tree/" + commit + "/x")).toBeUndefined();
  expect(skillDocumentUrl("https://github.com/a/b/tree/main/x")).toBeUndefined();
  expect(skillDocumentUrl(`https://github.com/a/b/tree/${commit}/x/../y`)).toBeUndefined();
  expect(skillDocumentUrl(null)).toBeUndefined();
});
