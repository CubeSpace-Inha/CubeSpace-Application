const MARKS: Record<string, { color: string; path: string }> = {
  "개발 도구": { color: "var(--z1)", path: "m7 6-4 4 4 4m6-8 4 4-4 4m-2-11-2 14" },
  "화면 디자인": { color: "var(--z4)", path: "M3 4h14v11H3zM3 8h14M8 8v7" },
  "브랜드·테마": { color: "var(--z2)", path: "M3 4h5v12H3zM8 12l5-7 4 3-7 9H5" },
  "문서·커뮤니케이션": { color: "var(--accent-ink)", path: "M5 2.5h7l3 3v12H5zM8 9h4m-4 4h4" },
  "학습·검토": { color: "var(--ok)", path: "m2 7 8-4 8 4-8 4zM5 9v5l5 3 5-3V9" },
};
const ALL = { color: "var(--accent-ink)", path: "M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z" };
const FOLDER = { color: "var(--muted)", path: "M2.5 5h6l2 2h7v9h-15z" };

export function SkillCategoryIcon({ category }: { category: string }) {
  const mark = category ? (Object.hasOwn(MARKS, category) ? MARKS[category]! : FOLDER) : ALL;
  return (
    <span className="archiveMark" style={{ color: mark.color }} aria-hidden="true">
      <svg viewBox="0 0 20 20">
        <path d={mark.path} />
      </svg>
    </span>
  );
}
