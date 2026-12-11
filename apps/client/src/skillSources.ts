// 공개 GitHub REST API에서 확인한 저장소 단위 스타 수다.
const REPOSITORIES = [
  { repo: "anthropics/skills", company: "Anthropic", directory: /^skills\/[\w-]+$/, stars: 205413 },
  {
    repo: "anthropics/claude-plugins-official",
    company: "Anthropic",
    directory: /^plugins\/[\w-]+\/skills\/[\w-]+$/,
    stars: 49359,
  },
  { repo: "openai/skills", company: "OpenAI", directory: /^skills\/\.(curated|system)\/[\w-]+$/, stars: 29366 },
  {
    repo: "obsidianmd/obsidian-skills",
    company: "Obsidian",
    directory: /^plugins\/obsidian\/skills\/[\w-]+$/,
    stars: 57034,
  },
  { repo: "phuryn/pm-skills", company: null, directory: /^pm-[\w-]+\/skills\/[\w-]+$/, stars: 28595 },
];
const checked = "2026-12-08";

export function githubRepository(url: string | null) {
  return url?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?:\/|$)/i)?.[1]?.toLowerCase();
}

export function repositoryStars(repo: string | undefined) {
  return REPOSITORIES.find((item) => item.repo === repo)?.stars;
}

const TREE_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/([a-f0-9]{40})\/([\w./-]+)$/;

export function skillDocumentUrl(url: string | null) {
  const match = url?.match(TREE_URL);
  if (match) return `https://github.com/${match[1]}/blob/${match[2]}/${match[3]}/SKILL.md`;
}

export function catalogSkillSource(url: string | null) {
  const match = url?.match(TREE_URL);
  if (!match) return;
  const source = REPOSITORIES.find((item) => item.repo === match[1] && item.directory.test(match[3]!));
  if (source) return { ...source, checked, documentUrl: skillDocumentUrl(url)! };
}

export function officialSkillSource(url: string | null) {
  const source = catalogSkillSource(url);
  return source?.company ? source : undefined;
}

export function isCatalogSkillDocument(url: string) {
  const tree = url.replace("/blob/", "/tree/").replace(/\/SKILL\.md$/, "");
  return catalogSkillSource(tree)?.documentUrl === url;
}
