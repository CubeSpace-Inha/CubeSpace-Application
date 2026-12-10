import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRunArchive, type AiHistoryRecord } from "@cubespace/protocol";

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object";
const text = (v: unknown) => typeof v === "string";
const optionalText = (v: unknown) => v === undefined || text(v);
const validPhase = new Set(["run", "ask", "done", "halt", "fail", "interrupted"]);
function valid(r: unknown, id: string): r is AiHistoryRecord {
  return (
    object(r) &&
    r.id === id &&
    Number.isSafeInteger(r.slot) &&
    Number.isFinite(r.started) &&
    [r.task, r.name, r.mac4, r.cube].every(text) &&
    typeof r.phase === "string" &&
    validPhase.has(r.phase) &&
    Number.isSafeInteger(r.at) &&
    optionalText(r.error) &&
    Array.isArray(r.attachmentNames) &&
    r.attachmentNames.every(text) &&
    Array.isArray(r.stages) &&
    r.stages.every(
      (s: unknown) =>
        object(s) &&
        text(s.title) &&
        optionalText(s.result) &&
        optionalText(s.partial) &&
        (s.tasks === undefined || (Array.isArray(s.tasks) && s.tasks.every(text))),
    ) &&
    Array.isArray(r.questions) &&
    r.questions.every(
      (q: unknown) =>
        object(q) &&
        [q.id, q.stage, q.question].every(text) &&
        optionalText(q.answer) &&
        optionalText(q.error) &&
        (q.attachmentNames === undefined || (Array.isArray(q.attachmentNames) && q.attachmentNames.every(text))),
    )
  );
}

const verbs = new Set(["list", "read", "search", "run", "edit"]);
const changeKinds = new Set(["add", "update", "delete", null]);
const validFiles = (v: unknown) =>
  Array.isArray(v) && v.every((f: unknown) => object(f) && text(f.path) && changeKinds.has(f.kind as string | null));
function validRow(f: unknown) {
  if (!object(f) || !text(f.id)) return false;
  if (f.kind === "say" || f.kind === "end") return text(f.text);
  if (f.kind === "skill") return text(f.skill) && (f.by === "self" || f.by === "user") && typeof f.busy === "boolean";
  return (
    f.kind === "act" &&
    text(f.text) &&
    verbs.has(f.verb as string) &&
    typeof f.busy === "boolean" &&
    (f.changes === undefined || validFiles(f.changes))
  );
}
// 새 필드는 모양이 틀리면 그 필드만 버린다. 대화 번호가 없는 옛 기록은 작업 하나짜리 대화로 본다
function tidy(r: AiHistoryRecord) {
  const raw = r as unknown as Record<string, unknown>;
  if (!text(raw.conversation) || !raw.conversation) r.conversation = r.id;
  if (!optionalText(raw.workDir)) delete r.workDir;
  if (!optionalText(raw.range)) delete r.range;
  if (raw.flow !== undefined && !(Array.isArray(raw.flow) && raw.flow.every(validRow))) delete r.flow;
  if (raw.files !== undefined && !validFiles(raw.files)) delete r.files;
  if (raw.ended !== undefined && !(typeof raw.ended === "number" && Number.isFinite(raw.ended))) delete r.ended;
  if (raw.suggestions !== undefined && !(Array.isArray(raw.suggestions) && raw.suggestions.every(text)))
    delete r.suggestions;
}

// 한 실행의 변경만 임시 파일에 완성한 뒤 교체한다. 다른 core가 물러난 뒤에만 복구한다.
export function openAiArchive(dataDir: string) {
  const dir = join(dataDir, "ai-history");
  const unsaved = new Map<string, AiHistoryRecord>();
  const ensureDirectory = () => {
    if (!lstatSync(dir).isDirectory()) throw new Error("작업 기록 폴더를 읽을 수 없어요.");
  };
  const read = (id: string): AiHistoryRecord => {
    const fallback = unsaved.get(id);
    if (fallback) return structuredClone(fallback);
    const file = join(dir, id + ".json");
    ensureDirectory();
    if (!lstatSync(file).isFile()) throw new Error("작업 기록 파일을 읽을 수 없어요.");
    const record: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!valid(record, id)) throw new Error("작업 기록 형식을 읽을 수 없어요.");
    tidy(record);
    return record;
  };
  const archive = createRunArchive({
    read,
    // ai-history/<id>.json만 지운다. 폴더가 없거나 폴더가 아니면 디스크에 남은 것이 없다
    remove(id) {
      if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("작업 기록 번호를 확인해 주세요.");
      if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) rmSync(join(dir, id + ".json"), { force: true });
      unsaved.delete(id);
    },
    write(record) {
      let tmp: string | undefined;
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        ensureDirectory();
        const file = join(dir, record.id + ".json");
        tmp = file + "." + randomUUID() + ".tmp";
        delete record.unsaved;
        writeFileSync(tmp, JSON.stringify(record), { mode: 0o600, flag: "wx" });
        renameSync(tmp, file);
        unsaved.delete(record.id);
      } catch {
        record.unsaved = true;
        if (!unsaved.has(record.id)) console.warn("[core] AI 작업 기록을 디스크에 저장하지 못했어요.");
        unsaved.set(record.id, structuredClone(record));
        if (tmp) {
          try {
            rmSync(tmp, { force: true });
          } catch {
            // 읽을 때 완성된 JSON만 불러온다.
          }
        }
      }
    },
  });
  let files: string[];
  try {
    ensureDirectory();
    files = readdirSync(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.warn("[core] AI 작업 기록 폴더를 읽지 못했어요.");
    return archive;
  }
  for (const file of files) {
    if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
    try {
      archive.restore(read(file.slice(0, -5)));
    } catch {
      console.warn("[core] 손상된 AI 작업 기록을 읽지 못했어요.");
    }
  }
  return archive;
}
