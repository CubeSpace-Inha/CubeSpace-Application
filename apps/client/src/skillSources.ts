// 공개 GitHub API에서 확인한 저장소 단위 스타 수다.
const REPOSITORIES = [
  { repo: "anthropics/skills", company: "Anthropic", directory: /^skills\/[\w-]+$/, stars: 206939 },
  {
    repo: "anthropics/claude-plugins-official",
    company: "Anthropic",
    directory: /^plugins\/[\w-]+\/skills\/[\w-]+$/,
    stars: 49621,
  },
  {
    repo: "anthropics/knowledge-work-plugins",
    company: "Anthropic",
    directory: /^[\w-]+\/skills\/[\w-]+$/,
    stars: 37877,
  },
  { repo: "openai/skills", company: "OpenAI", directory: /^skills\/\.(curated|system)\/[\w-]+$/, stars: 29441 },
  { repo: "openai/plugins", company: "OpenAI", directory: /^plugins\/[\w-]+\/skills\/[\w-]+$/, stars: 8644 },
  {
    repo: "obsidianmd/obsidian-skills",
    company: "Obsidian",
    directory: /^plugins\/obsidian\/skills\/[\w-]+$/,
    stars: 58037,
  },
  {
    repo: "google/skills",
    company: "Google",
    directory: /^(skills\/[\w-]+\/[\w-]+|plugins\/[\w-]+\/[\w-]+\/skills\/[\w-]+)$/,
    stars: 25944,
  },
  {
    repo: "google-labs-code/stitch-skills",
    company: "Google",
    directory: /^plugins\/[\w-]+\/skills\/[\w-]+$/,
    stars: 17797,
  },
  { repo: "google/elephant-goldfish-model", company: "Google", directory: /^[\w-]+\/skills\/[\w-]+$/, stars: 26691 },
  {
    repo: "microsoft/skills",
    company: "Microsoft",
    directory: /^\.github\/plugins\/[\w-]+\/skills\/[\w-]+$/,
    stars: 3331,
  },
  { repo: "cloudflare/skills", company: "Cloudflare", directory: /^skills\/[\w-]+$/, stars: 3653 },
  { repo: "expo/skills", company: "Expo", directory: /^plugins\/[\w-]+\/skills\/[\w-]+$/, stars: 4394 },
  { repo: "phuryn/pm-skills", company: null, directory: /^pm-[\w-]+\/skills\/[\w-]+$/, stars: 28694 },
];
const checked = "2026-12-11";

export function githubRepository(url: string | null) {
  return url?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?:\/|$)/i)?.[1]?.toLowerCase();
}

export function repositoryStars(repo: string | undefined) {
  return REPOSITORIES.find((item) => item.repo === repo)?.stars;
}

const TREE_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/([a-f0-9]{40})\/([\w./-]+)$/;

// 고정 커밋의 SKILL.md 주소. 경로에 . · .. 조각이 있으면 다른 파일을 가리킬 수 있어 받지 않는다
export function skillDocumentUrl(url: string | null) {
  const match = url?.match(TREE_URL);
  if (!match || match[3]!.split("/").some((part) => part === "." || part === "..")) return;
  return `https://github.com/${match[1]}/blob/${match[2]}/${match[3]}/SKILL.md`;
}

export function catalogSkillSource(url: string | null) {
  const match = url?.match(TREE_URL);
  if (!match) return;
  const source = REPOSITORIES.find((item) => item.repo === match[1] && item.directory.test(match[3]!));
  const documentUrl = skillDocumentUrl(url);
  if (source && documentUrl) return { ...source, checked, documentUrl };
}

export function officialSkillSource(url: string | null) {
  const source = catalogSkillSource(url);
  return source?.company ? source : undefined;
}

// 앱 창에서 열어도 되는 원문 주소: 어느 저장소든 github.com의 고정 커밋 SKILL.md만 시스템 브라우저로 연다
export function isCatalogSkillDocument(url: string) {
  const tree = url.replace("/blob/", "/tree/").replace(/\/SKILL\.md$/, "");
  return skillDocumentUrl(tree) === url;
}
