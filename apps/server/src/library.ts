import {
  parseLibrary,
  type Access,
  type LibFrame,
  type LibSkill,
  type Library,
  type WorkSize,
} from "@cubespace/protocol";
import { sha256 } from "./http";

export type ServerLibrary = Library & { body: string };

// library/published.json: 한 번 낸 틀 · 스킬의 기록(덧붙이기만 한다). 바꾸지 않는 규칙을 시험이 이것과 비교한다
export type Published = {
  frames: {
    id: string;
    size: WorkSize;
    stages: [key: string, access: Access][];
    history: { version: number; hash: string }[];
  }[];
  skills: { id: string; history: { version: number; hash: string }[] }[];
};

// 숨김 · 철회와 판 자체는 내용이 아니라 빼고 잰다. 내용이 바뀌었는데 판을 안 올리면 시험이 잡는다
export function itemHash(item: LibFrame | LibSkill): string {
  const rest: Record<string, unknown> = { ...item };
  delete rest.version;
  delete rest.hidden;
  delete rest.state;
  return sha256(JSON.stringify(rest));
}

// 켤 때 한 번 부른다. 모양이 틀리면 던져서 서버가 켜지지 않는다
export function loadLibrary(raw: unknown): ServerLibrary {
  const x = raw as { frames?: unknown; skills?: unknown; appIcons?: unknown } | null;
  const lib = parseLibrary({ version: "", frames: x?.frames, skills: x?.skills, appIcons: x?.appIcons });
  if (!lib) throw new Error("library.json 모양이 틀렸어요");
  const contents = { frames: lib.frames, skills: lib.skills, ...(lib.appIcons && { appIcons: lib.appIcons }) };
  const version = sha256(JSON.stringify(contents)).slice(0, 16);
  return { version, ...contents, body: JSON.stringify({ version, ...contents }) };
}
