import type { LibSkill } from "@cubespace/protocol";
import { itemHash, loadLibrary, type Published } from "../../src/library";

export type SkillText = { purpose?: string; features?: string[]; strengths?: string[]; limitations?: string[] };

const FIELDS = ["features", "strengths", "limitations"] as const;
const LIMITS = { features: [1, 3], strengths: [1, 2], limitations: [1, 2] } as const;
const LABEL = { features: "기능", strengths: "장점", limitations: "한계" } as const;
const BANNED = [
  "SKILL.md",
  "패키지",
  "배포 단위",
  "배포본",
  "본문에",
  "고정 커밋",
  "부속 파일",
  "파일 경로",
  "검증 대상",
];

// 위반 설명 목록. 비어 있으면 통과
export function checkSkillText(t: SkillText): string[] {
  const out: string[] = [];
  for (const f of FIELDS) {
    const lines = t[f] ?? [];
    const [min, max] = LIMITS[f];
    if (lines.length < min || lines.length > max)
      out.push(`${LABEL[f]}은 ${min}~${max}줄이어야 해요(${lines.length}줄)`);
    for (const line of lines) {
      const at = `${LABEL[f]} "${line}"`;
      const len = [...line].length;
      if (len < 1 || len > 60) out.push(`${at}: 1~60자여야 해요(${len}자)`);
      if (/[\r\n]/.test(line)) out.push(`${at}: 줄바꿈이 있어요`);
      if (!/[가-힣]/.test(line)) out.push(`${at}: 한글이 없어요`);
      if (!line.endsWith("다.")) out.push(`${at}: 다.로 끝나야 해요`);
      const lower = line.toLowerCase();
      for (const b of BANNED) if (lower.includes(b.toLowerCase())) out.push(`${at}: 금지 표현 "${b}"`);
      if (t.purpose !== undefined && line.trim() === t.purpose.trim()) out.push(`${at}: 하는 일 문장과 같아요`);
    }
  }
  return out;
}

type TextCols = Pick<LibSkill, (typeof FIELDS)[number]>;
export type SyncInput = {
  selection: { skills: ({ id: string } & TextCols)[] };
  releases: LibSkill[];
  bundled: LibSkill[];
  list: Omit<LibSkill, "version">[];
  published: Published;
  // 항목을 loadLibrary로 다듬어 해시를 잴 때 필요한 틀 목록
  frames: unknown[];
};

const copyText = <T extends TextCols>(to: T, from: TextCols): T => {
  const next = { ...to };
  for (const f of FIELDS) if (from[f] !== undefined) next[f] = from[f];
  return next;
};

export function syncText(input: SyncInput): {
  releases: LibSkill[];
  bundled: LibSkill[];
  list: Omit<LibSkill, "version">[];
  published: Published;
  changed: string[];
} {
  const sel = new Map(input.selection.skills.map((s) => [s.id, s]));
  const fill = (s: LibSkill): LibSkill => {
    const src = sel.get(s.id);
    return src ? copyText(s, src) : s;
  };
  const releases = input.releases.map(fill);
  const bundled = input.bundled.map(fill);
  const byId = new Map(bundled.map((s) => [s.id, s]));
  const list = input.list.map((s) => {
    const src = byId.get(s.id);
    return src ? copyText(s, src) : s;
  });

  const skills = input.published.skills.map((s) => ({ ...s, history: [...s.history] }));
  const changed: string[] = [];
  const bump = (s: LibSkill): LibSkill => {
    const entry = skills.find((p) => p.id === s.id);
    if (!entry || changed.includes(s.id)) return s;
    const hash = (x: LibSkill) => itemHash(loadLibrary({ frames: input.frames, skills: [x] }).skills[0]!);
    if (hash(s) === entry.history.at(-1)?.hash) return s;
    const next = { ...s, version: s.version + 1 };
    entry.history.push({ version: next.version, hash: hash(next) });
    changed.push(s.id);
    return next;
  };
  const outReleases = releases.map(bump);
  const outBundled = bundled.map(bump);
  return {
    releases: outReleases,
    bundled: outBundled,
    list,
    published: { ...input.published, skills },
    changed,
  };
}
