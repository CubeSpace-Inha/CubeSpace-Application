// 로고 자산이 있는 회사. 없는 회사는 빈 마스크(검은 사각형) 대신 첫 글자로 표시한다
const ICONS = new Set(["github", "openai", "anthropic", "obsidian", "google", "microsoft", "cloudflare", "expo"]);

// GitHub Brand Toolkit의 Invertocat과 Simple Icons의 회사별 심벌을 로컬 자산으로 표시한다.
export function ArchiveBrandMark({ brand, label }: { brand: string; label?: string }) {
  const key = brand.toLowerCase();
  const a11y = {
    role: label ? "img" : undefined,
    "aria-label": label,
    "aria-hidden": label ? undefined : true,
    title: label,
  } as const;
  if (!ICONS.has(key)) {
    return (
      <span className="archiveBrandInitial" {...a11y}>
        {brand.charAt(0).toUpperCase()}
      </span>
    );
  }
  return <span className="archiveBrandMark" data-brand={key} {...a11y} />;
}
