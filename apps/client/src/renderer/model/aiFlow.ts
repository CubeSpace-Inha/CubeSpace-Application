import type { AiFlow } from "@cubespace/protocol";

// 한 일의 동사 글: [끝남, 하는 중]
const VERB: Record<Extract<AiFlow, { kind: "act" }>["verb"], readonly [string, string]> = {
  list: ["목록", "목록 보는 중"],
  read: ["읽음", "읽는 중"],
  search: ["찾음", "찾는 중"],
  edit: ["고침", "고치는 중"],
  run: ["실행", "실행하는 중"],
};

export const actVerb = (verb: keyof typeof VERB, busy: boolean): string => VERB[verb][busy ? 1 : 0];

// 스킬 줄의 뒷글. 직접 불러도 스스로 불러도 먼저 읽는다
export const skillText = (by: "self" | "user", busy: boolean): string =>
  busy ? "읽는 중" : by === "user" ? "직접 불러 읽음" : "스스로 불러 읽음";

export type TextBlock = { kind: "p"; text: string } | { kind: "ol" | "ul"; items: string[] };

// 말 글을 문단과 목록으로 나눈다: "1. 글"은 번호 목록, "- 글"은 점 목록, 나머지는 문단
export function textBlocks(text: string): TextBlock[] {
  const out: TextBlock[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const num = /^\d+\.\s+(.*)$/.exec(line);
    const dot = /^[-*]\s+(.*)$/.exec(line);
    const kind = num ? "ol" : dot ? "ul" : "p";
    const body = (num ?? dot)?.[1] ?? line;
    const last = out.at(-1);
    if (kind !== "p" && last && last.kind === kind) last.items.push(body);
    else out.push(kind === "p" ? { kind, text: body } : { kind, items: [body] });
  }
  return out;
}
