export const MARKS: Record<string, { color: string; path: string }> = {
  "개발 도구": { color: "var(--z1)", path: "m7 6-4 4 4 4m6-8 4 4-4 4m-2-11-2 14" },
  "화면 디자인": { color: "var(--z4)", path: "M3 4h14v11H3zM3 8h14M8 8v7" },
  "브랜드·테마": { color: "var(--z2)", path: "M3 4h5v12H3zM8 12l5-7 4 3-7 9H5" },
  "문서·커뮤니케이션": { color: "var(--accent-ink)", path: "M5 2.5h7l3 3v12H5zM8 9h4m-4 4h4" },
  "학습·검토": { color: "var(--ok)", path: "m2 7 8-4 8 4-8 4zM5 9v5l5 3 5-3V9" },
  "개발·작업 관리": { color: "var(--z1)", path: "M3 5l1.5 1.5L7 3.5M10 5h7M3 11l1.5 1.5L7 9.5M10 11h7M3 16h14" },
  "API·개발자 문서": {
    color: "var(--z1)",
    path: "M7 3Q5 3 5 5v3Q5 10 3 10Q5 10 5 12v3Q5 17 7 17M13 3Q15 3 15 5v3Q15 10 17 10Q15 10 15 12v3Q15 17 13 17",
  },
  "소프트웨어 테스트·QA": {
    color: "var(--z1)",
    path: "M7 7a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM3 9h4M13 9h4M3 15l4-2M17 15l-4-2M8 4L6 2M12 4l2-2",
  },
  "성능 측정·최적화": { color: "var(--z1)", path: "M3 15a7 7 0 1 1 14 0M10 15l4-5M3 15h2M15 15h2" },
  "데이터베이스·SQL": {
    color: "var(--z1)",
    path: "M4 5C4 2 16 2 16 5v10c0 3-12 3-12 0zM4 5c0 3 12 3 12 0M4 10c0 3 12 3 12 0",
  },
  "디자인·시각화": { color: "var(--z4)", path: "M3 3v14h14M6 14v-4M10 14V6M14 14V9" },
  "UI 모션·애니메이션": { color: "var(--z4)", path: "M8 5l8 5-8 5zM2 7h3M2 10h3M2 13h3" },
  "디자인 토큰·컴포넌트 체계": {
    color: "var(--z4)",
    path: "M3 3h6v6H3zM17 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM3 17l3-6 3 6zM12 12h5v5h-5z",
  },
  "브랜드 가이드·제작물": {
    color: "var(--z4)",
    path: "M10 2l2.4 5 5.6.7-4.1 3.8 1.1 5.5L10 14.3 5 17l1.1-5.5L2 7.7 7.6 7z",
  },
  "접근성 점검": {
    color: "var(--z4)",
    path: "M11.5 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM4 7h12M10 7v4M7 17l3-6 3 6",
  },
  "게임 설계·제작": {
    color: "var(--z4)",
    path: "M5 6h10q3 0 3 4l-1 4q-1 2-3 0l-1-2H7l-1 2q-2 2-3 0l-1-4q0-4 3-4zM6 8v3M4.5 9.5h3M13 9h.01M15 11h.01",
  },
  "기획·조사": { color: "var(--z3)", path: "M7 14v-1.5A5 5 0 1 1 13 12.5V14zM8 17h4" },
  "제품 로드맵·우선순위": { color: "var(--z3)", path: "M4 3v14M4 4h10l-2 3 2 3H4" },
  "제품 요구사항·인수 기준": { color: "var(--z3)", path: "M5 2.5h10v15H5zM8 7l1.5 1.5L12 6M8 13h4" },
  "고객 조사·인터뷰": {
    color: "var(--z3)",
    path: "M10 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM2 17q0-6 5-6t5 6zM13 3h5v4h-2.5L13 9z",
  },
  "실험·측정": { color: "var(--z3)", path: "M8 3h4M9 3v5l-5 8q-.5 1 .7 1h10.6q1.2 0 .7-1l-5-8V3M6.5 12h7" },
  "업무 흐름·구조 도식화": { color: "var(--z3)", path: "M7 3h6v4H7zM3 13h5v4H3zM12 13h5v4h-5zM10 7v3M5.5 13v-3h9v3" },
  "마케팅·문서": { color: "var(--accent-ink)", path: "M3 8h3l8-4v12l-8-4H3zM6 12l1 4h2l-1-4" },
  "출시·변경 공지": { color: "var(--accent-ink)", path: "M5 14V9a5 5 0 0 1 10 0v5l1.5 1.5h-13zM8.5 18h3" },
  "이메일·뉴스레터 제작": { color: "var(--accent-ink)", path: "M2.5 5h15v11h-15zM2.5 5l7.5 6 7.5-6" },
  "회의·협업 기록": { color: "var(--accent-ink)", path: "M3 5h14v12H3zM3 9h14M7 3v4M13 3v4M6 13h4" },
  "지식 관리·위키": { color: "var(--accent-ink)", path: "M3 4q4-1 7 1v12q-3-2-7-1zM17 4q-4-1-7 1v12q3-2 7-1z" },
  "번역·현지화": { color: "var(--accent-ink)", path: "M2.5 3h9v6h-5L4 11.5V9H2.5zM8.5 11h9v5.5H16v2l-2.5-2h-5z" },
  "검색 유입·SEO": {
    color: "var(--accent-ink)",
    path: "M8.5 3a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM12.5 14l4.5 4M8.5 11V6M6.5 8l2-2 2 2",
  },
  "음성·자막 제작": {
    color: "var(--z2)",
    path: "M7.5 3h5v8a2.5 2.5 0 0 1-5 0zM4.5 9v1a5.5 5.5 0 0 0 11 0V9M10 15.5V18",
  },
  "교육·강의 설계": { color: "var(--ok)", path: "M3 3h14v10H3zM7 17l3-4 3 4M6 7h8M6 10h5" },
  "취업·면접 준비": { color: "var(--ok)", path: "M3 7h14v10H3zM7 7V4h6v3M3 12h14" },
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
