import type { ScanHit } from "./scan";

export type Verdict = "ok" | "주의" | "거부";
export type ModelReview = {
  packageSha256: string;
  credential: Verdict;
  exfiltration: Verdict;
  remoteExec: Verdict;
  injection: Verdict;
  summary: string;
  access: "read" | "write";
};
export type FounderApproval = { sha256: string; verdicts: string };
export type ReviewEntry = {
  id: string;
  kind: "official" | "community";
  repo: string;
  commit: string;
  dir: string;
  files: string[];
  sha256: string;
  license: string | null;
  executables: string[];
  hits: ScanHit[];
  model: ModelReview | null;
  replacedBy?: string;
  replaces?: string;
  blocked?: string;
  manualBlock?: string;
  founderApproval?: FounderApproval;
};
export type Status = "공개" | "승인 필요" | "거부" | "검토 없음" | "라이선스 없음" | "공개 불가";

// 승인 시점의 네 판정과 정적 검사 건수. 둘 중 하나라도 바뀌면 승인이 무효가 된다
export const verdictKey = (e: ReviewEntry): string => {
  const m = e.model;
  return m ? [m.credential, m.exfiltration, m.remoteExec, m.injection, `hits=${e.hits.length}`].join("|") : "";
};

export function decide(e: ReviewEntry): { status: Status } {
  if (e.blocked || e.manualBlock) return { status: "공개 불가" };
  if (e.license === null) return { status: "라이선스 없음" };
  const m = e.model;
  if (!m || m.packageSha256 !== e.sha256) return { status: "검토 없음" };
  const vs = [m.credential, m.exfiltration, m.remoteExec, m.injection];
  // 런타임에 검증되지 않는 JSON이라 알 수 없는 판정은 공개로 흐르지 않게 검토 없음으로 본다
  if (vs.some((v) => v !== "ok" && v !== "주의" && v !== "거부")) return { status: "검토 없음" };
  if (vs.includes("거부")) return { status: "거부" };
  // 정적 검사에 걸렸으면 모델이 모두 ok라도 최소 주의로 본다
  if (vs.every((v) => v === "ok") && e.hits.length === 0) return { status: "공개" };
  const a = e.founderApproval;
  return { status: a && a.sha256 === e.sha256 && a.verdicts === verdictKey(e) ? "공개" : "승인 필요" };
}

const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderTable(entries: ReviewEntry[]): string {
  const rows = entries.map((e) => ({ e, status: decide(e).status }));
  rows.sort(
    (a, b) => Number(b.status === "승인 필요") - Number(a.status === "승인 필요") || a.e.id.localeCompare(b.e.id),
  );
  const head = [
    "| 스킬 | 종류 | 하는 일 | 파일 수 | 실행 파일 수 | 라이선스 | 권한 | 정적 검사 | 판정 | 요지 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const body = rows.map(({ e, status }) => {
    const m = e.model;
    const access = e.executables.length > 0 ? "write" : (m?.access ?? "-");
    const verdicts = m ? [m.credential, m.exfiltration, m.remoteExec, m.injection].join(" / ") : "-";
    const note = e.blocked ?? e.manualBlock ?? [...new Set(e.hits.map((h) => h.rule))].join(", ");
    const cols = [
      e.id,
      e.kind,
      m?.summary ?? "-",
      e.files.length,
      e.executables.length,
      e.license ?? "-",
      access,
      e.hits.length,
      `${status} (${verdicts})`,
      note || "-",
    ];
    return `| ${cols.map((c) => cell(String(c))).join(" | ")} |`;
  });
  return [...head, ...body].join("\n") + "\n";
}
