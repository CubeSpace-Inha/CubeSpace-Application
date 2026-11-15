import {
  ACCESS_TEXT,
  FRAMES,
  USAGE_SAMPLES,
  providerOf,
  stageMd,
  type FrameId,
  type UsageDraft,
  type UsageSample,
} from "@cubespace/protocol";

// 세팅 만들기 첨삭 규칙(시안 pad-home.html의 sb* 함수). 모두 새 Edit을 돌려주는 순수 함수다.
export type Row = { kw: string; orig: string; from: string; mark: "그대로" | "고침" | "새로" };
export type Chip = { n: string; mark: "ai" | "new" };
export type Edit = {
  frame: FrameId;
  purpose: string;
  sample: UsageSample;
  pri: Chip[];
  checks: Chip[];
  dropped: string[];
  stages: { key: string; title: string; access: "read" | "write"; rows: Row[] }[];
};

export const NO_SAMPLE = "아직 AI를 부르지 않아 예시 두 개만 만들 수 있어요.";
export const NO_PURPOSE = "위 칸에 어떤 종류의 일에 쓸지(용도) 적어 주세요. 예: React와 TypeScript로 만드는 웹 앱 개발";

// 지시로 바꿀 수 없는 말(완성 AI의 unapplied 흉내)
const VAGUE = /천천히|빨리|느긋|서둘|여유롭|열심히|기분/;

export function sampleFor(purpose: string): FrameId | null {
  const p = purpose.trim();
  return (Object.keys(USAGE_SAMPLES) as FrameId[]).find((f) => USAGE_SAMPLES[f].purpose === p) ?? null;
}

export function draftSteps(frame: FrameId): string[] {
  return ["요구 카드 · 태도 제안", ...FRAMES[frame].stages.map(([, t, a]) => `${t}(${ACCESS_TEXT[a]}) 초안`)];
}

export function startEdit(frame: FrameId, purpose: string): Edit {
  const sample = USAGE_SAMPLES[frame];
  return {
    frame,
    purpose,
    sample,
    pri: sample.priorities.map((n) => ({ n, mark: "ai" })),
    checks: [],
    dropped: [],
    stages: sample.stages.map((s) => ({
      key: s.key,
      title: s.title,
      access: s.access,
      rows: s.tasks.map((t) => ({ kw: t.kw, orig: t.kw, from: t.from, mark: "그대로" })),
    })),
  };
}

export function removePri(e: Edit, n: string): { edit: Edit; removed: number } {
  const removed = e.stages.reduce((a, s) => a + s.rows.filter((r) => r.from === n).length, 0);
  const wasAi = e.pri.find((x) => x.n === n)?.mark === "ai";
  const edit: Edit = {
    ...e,
    pri: e.pri.filter((x) => x.n !== n),
    dropped: wasAi ? [...e.dropped, n] : e.dropped,
    stages: e.stages.map((s) => ({ ...s, rows: s.rows.filter((r) => r.from !== n) })),
  };
  return { edit, removed };
}

export function addPri(e: Edit, n: string): Edit {
  const v = n.trim().slice(0, 16);
  if (!v || e.pri.some((x) => x.n === v)) return e;
  return { ...e, pri: [...e.pri, { n: v, mark: "new" }] };
}

export function addCheck(e: Edit, n: string): Edit {
  const v = n.trim().slice(0, 20);
  if (!v || e.checks.some((x) => x.n === v)) return e;
  return { ...e, checks: [...e.checks, { n: v, mark: "new" }] };
}

export function removeCheck(e: Edit, n: string): Edit {
  return { ...e, checks: e.checks.filter((x) => x.n !== n) };
}

const withRows = (e: Edit, si: number, f: (rows: Row[]) => Row[]): Edit => ({
  ...e,
  stages: e.stages.map((s, i) => (i === si ? { ...s, rows: f(s.rows) } : s)),
});

export function renameRow(e: Edit, si: number, ri: number, kw: string): Edit {
  const v = kw.trim().slice(0, 16);
  if (!v) return e;
  return withRows(e, si, (rows) =>
    rows.map((r, i) =>
      i !== ri ? r : { ...r, kw: v, mark: r.mark === "새로" ? "새로" : v === r.orig ? "그대로" : "고침" },
    ),
  );
}

export function addRow(e: Edit, si: number, kw: string): Edit {
  const v = kw.trim().slice(0, 16);
  if (!v) return e;
  return withRows(e, si, (rows) => [...rows, { kw: v, orig: "", from: "", mark: "새로" }]);
}

export function moveRow(e: Edit, si: number, ri: number, d: -1 | 1): Edit {
  return withRows(e, si, (rows) => {
    const j = ri + d;
    if (j < 0 || j >= rows.length) return rows;
    const next = [...rows];
    [next[ri], next[j]] = [next[j]!, next[ri]!];
    return next;
  });
}

export function removeRow(e: Edit, si: number, ri: number): Edit {
  return withRows(e, si, (rows) => rows.filter((_, i) => i !== ri));
}

// 바뀐 단계 = 완성 호출 대상. 태도 · 점검 항목이 바뀌면 모든 단계를 부른다(지우기 · 순서만 바꾼 단계는 코드가 고친다).
export function callCount(e: Edit): number {
  const all = e.dropped.length > 0 || e.checks.length > 0 || e.pri.some((x) => x.mark === "new");
  return e.stages.filter((s) => all || s.rows.some((r) => r.mark !== "그대로")).length;
}

// 완성 흉내: 그대로 = 초안 문장, 고침 · 새로 = 키워드로 한 줄, 지시로 못 바꾸는 말은 반영 못 함. 점검 항목은 쓰기 단계 할 일 + 검토 단계 하지 말 것.
export function finish(e: Edit): { stages: UsageDraft["stages"]; unapplied: { kw: string; why: string }[] } {
  const unapplied: { kw: string; why: string }[] = [];
  for (const x of e.pri.filter((x) => VAGUE.test(x.n))) {
    unapplied.push({ kw: x.n, why: "지키는지 확인할 수 없어 어느 단계에도 줄로 바꾸지 못했어요" });
  }
  const stages = e.stages.map((x) => {
    const src = e.sample.stages.find((y) => y.key === x.key)!;
    const tasks: string[] = [];
    for (const r of x.rows) {
      if (VAGUE.test(r.kw)) {
        unapplied.push({ kw: r.kw, why: `${x.title}: 속도·기분은 지키는지 확인할 수 없어요` });
        continue;
      }
      tasks.push(
        r.mark === "그대로"
          ? src.tasks.find((t) => t.kw === r.orig)!.text
          : `‘${r.kw}’를 이 단계에서 하고, 한 내용을 결과에 적는다.`,
      );
    }
    const dont = [...src.dont];
    for (const c of e.checks) {
      if (x.access === "write") tasks.push(`‘${c.n}’를 확인하고 결과에 적는다.`);
      if (x.key === "review") dont.push(`‘${c.n}’의 근거 없이 통과로 적지 않는다.`);
    }
    const md = stageMd(e.frame, {
      key: x.key,
      title: x.title,
      access: x.access,
      role: src.role,
      tasks,
      dont,
      result: src.result,
    });
    return { key: x.key, title: x.title, access: x.access, provider: providerOf(x.access), md };
  });
  return { stages, unapplied };
}
