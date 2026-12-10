import { isAbsolute, relative, sep } from "node:path";
import type { AiFileChange, AiFlow } from "@cubespace/protocol";

// Codex 대화 항목(ThreadItem, codex-cli 0.172.0) 하나를 AI 창 흐름 한 줄로 옮긴다. 화면에 실을 것이 없는 항목은 null.
// 스킬을 쓴 전용 사건은 없고, 임시 폴더에 둔 그 스킬의 SKILL.md를 읽는 명령으로 온다.

export const TEXT_MAX = 4_000; // 화면에 싣는 글 하나
const COMMAND_MAX = 120; // 실행 줄의 명령 글
export const CHANGES_MAX = 50; // 줄 하나와 작업 전체가 싣는 고친 파일 수

const str = (x: unknown) => (typeof x === "string" ? x : "");
const cut = (x: string) => x.slice(0, TEXT_MAX);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

// 작업 폴더 안의 절대 경로는 상대 경로로. 밖이면 받은 그대로 둔다
function inWork(path: string, workDir?: string): string {
  if (!workDir || !isAbsolute(path)) return path;
  const rel = relative(workDir, path);
  return rel && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel) ? rel : path;
}

export function flowOf(
  item: unknown,
  phase: "started" | "completed",
  ctx: { skillFiles: ReadonlyMap<string, string>; called: ReadonlySet<string>; workDir?: string }, // skillFiles = SKILL.md 경로 → 스킬 id
): AiFlow | null {
  if (!isObj(item) || typeof item.id !== "string") return null;
  const { id } = item;
  const busy = phase === "started";
  switch (item.type) {
    case "agentMessage": {
      const text = str(item.text);
      if (busy || !text.trim()) return null;
      return { id, kind: item.phase === "final_answer" ? "end" : "say", text: cut(text) };
    }
    case "commandExecution": {
      const actions = Array.isArray(item.commandActions) ? item.commandActions.filter(isObj) : [];
      // 폴더를 본 뒤 SKILL.md를 읽는 명령처럼 스킬 읽기가 첫 행동이 아니어도 스킬 줄이다
      for (const x of actions) {
        const skill = x.type === "read" ? ctx.skillFiles.get(str(x.path)) : undefined;
        if (skill !== undefined) return { id, kind: "skill", skill, by: ctx.called.has(skill) ? "user" : "self", busy };
      }
      const a = Array.isArray(item.commandActions) && isObj(item.commandActions[0]) ? item.commandActions[0] : {};
      if (a.type === "read") return { id, kind: "act", verb: "read", text: cut(str(a.name)), busy };
      if (a.type === "listFiles")
        return { id, kind: "act", verb: "list", text: cut(typeof a.path === "string" ? a.path : "."), busy };
      if (a.type === "search") return { id, kind: "act", verb: "search", text: cut(str(a.query)), busy };
      return { id, kind: "act", verb: "run", text: str(item.command).slice(0, COMMAND_MAX), busy };
    }
    case "fileChange": {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      const first = isObj(changes[0]) ? str(changes[0].path) : "";
      const more = changes.length > 1 ? ` 외 ${changes.length - 1}개` : "";
      const list: AiFileChange[] = changes
        .filter(isObj)
        .slice(0, CHANGES_MAX)
        .map((c) => ({
          path: inWork(str(c.path), ctx.workDir),
          kind:
            isObj(c.kind) && (c.kind.type === "add" || c.kind.type === "update" || c.kind.type === "delete")
              ? c.kind.type
              : null,
        }));
      return { id, kind: "act", verb: "edit", text: cut(first + more), busy, changes: list };
    }
    default:
      return null;
  }
}

// 한 명령이 읽은 스킬 id 모두(겹침 없이). flowOf는 명령당 첫 스킬만 줄로 보이므로 평가 대상은 이것으로 모은다
export function skillReads(item: unknown, skillFiles: ReadonlyMap<string, string>): string[] {
  if (!isObj(item) || item.type !== "commandExecution" || !Array.isArray(item.commandActions)) return [];
  const out = new Set<string>();
  for (const x of item.commandActions) {
    const skill = isObj(x) && x.type === "read" ? skillFiles.get(str(x.path)) : undefined;
    if (skill !== undefined) out.add(skill);
  }
  return [...out];
}
