import type { AiSkillRow } from "./aiWindow";

// 입력칸 글에서 캐럿 앞의 `$이름` 조각: `$`가 글 처음이거나 공백 뒤에 있고, 캐럿까지 공백이 없을 때
export type DollarToken = { start: number; query: string };

export function dollarToken(text: string, caret: number): DollarToken | null {
  const m = /(^|\s)\$([^\s$]*)$/.exec(text.slice(0, caret));
  return m ? { start: m.index + m[1]!.length, query: m[2]! } : null;
}

// `$…` 조각을 `$이름 `으로 바꾼다. 캐럿은 그 뒤
export function replaceToken(text: string, caret: number, tok: DollarToken, name: string) {
  const ins = `$${name} `;
  return { text: text.slice(0, tok.start) + ins + text.slice(caret), caret: tok.start + ins.length };
}

// 단추로 고르면 글 끝에 붙인다(앞 글이 공백으로 끝나지 않으면 한 칸 띄운다)
export function appendMention(text: string, name: string) {
  const out = `${text}${text && !/\s$/.test(text) ? " " : ""}$${name} `;
  return { text: out, caret: out.length };
}

export const filterSkills = (rows: AiSkillRow[], query: string): AiSkillRow[] => {
  const q = query.toLowerCase();
  return rows.filter((r) => r.name.toLowerCase().includes(q));
};

// 스킬 단추 글: 다 받았으면 "스킬 2개", 아니면 "스킬 2개 중 1개". 스킬이 없으면 ""
export function skillButtonLabel(rows: AiSkillRow[]): string {
  if (!rows.length) return "";
  const ok = rows.filter((r) => r.ok).length;
  return ok === rows.length ? `스킬 ${rows.length}개` : `스킬 ${rows.length}개 중 ${ok}개`;
}
