import type { AiRun } from "@cubespace/protocol";
import type { Codex } from "./codex";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const SUGGEST_MAX_LEN = 60;
export const SUGGEST_MS = 20_000;

// 답은 JSON 문자열 배열이어야 한다. 60자 넘는 것 · 빈 것은 빼고 앞의 3개까지 받는다. 2개 미만이면 던진다
function parse(text: string): string[] {
  const body = /\[[\s\S]*\]/.exec(text)?.[0];
  let list: unknown;
  try {
    list = JSON.parse(body ?? text);
  } catch {
    throw new Error("추천 형식이 틀려요.");
  }
  if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) throw new Error("추천 형식이 틀려요.");
  const ok = (list as string[]).map((x) => x.trim()).filter((x) => x && x.length <= SUGGEST_MAX_LEN);
  if (ok.length < 2) throw new Error("쓸 만한 추천이 없어요.");
  return ok.slice(0, 3);
}

// 끝난 작업의 다음 할 일을 읽기 전용 별도 대화로 묻는다. Codex 띄우기까지 시간 안에 넣고, 지나면 던진다
export async function suggestCodex(
  open: () => Promise<Codex>,
  ai: AiRun,
  earlier: string[],
  timeoutMs = SUGGEST_MS,
): Promise<string[]> {
  const opening = open();
  let off: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false; // 시간이 지나 끝난 뒤 늦게 뜬 Codex로는 아무것도 묻지 않는다
  try {
    const run = (async () => {
      const codex = await opening;
      if (over) throw new Error("추천 시간이 지났어요.");
      const t = await codex.call<{ thread: { id: string } }>("thread/start", {
        cwd: ai.workDir,
        sandbox: "read-only",
        approvalPolicy: "never",
        ephemeral: true,
        config: { web_search: "disabled" },
        ...(ai.runSettings?.model && { model: ai.runSettings.model }),
        developerInstructions:
          "끝난 작업을 보고 사용자가 이어서 시킬 만한 일을 제안한다. 파일을 수정하거나 작업을 수행하지 않는다. " +
          `한국어 한 줄(${SUGGEST_MAX_LEN}자 이내) 2~3개를 JSON 문자열 배열로만 답한다.`,
      });
      const threadId = t?.thread?.id;
      if (!threadId) throw new Error("추천 대화를 열지 못했어요.");
      let final = "";
      let latest = "";
      const reply = new Promise<string>((resolve, reject) => {
        void codex.exited.then(() => reject(new Error("추천 중 Codex가 종료됐어요.")));
        off = codex.onNote((method, params) => {
          if (!isObject(params) || params.threadId !== threadId) return;
          const item = params.item;
          if (
            method === "item/completed" &&
            isObject(item) &&
            item.type === "agentMessage" &&
            typeof item.text === "string" &&
            item.text.trim()
          ) {
            if (item.phase === "final_answer") final = item.text;
            else latest = item.text;
          }
          const turn = params.turn;
          if (method === "turn/completed" && isObject(turn)) {
            if (turn.status === "completed" && (final || latest)) resolve(final || latest);
            else reject(new Error("추천을 받지 못했어요."));
          }
        });
      });
      const result = ai.flow.findLast((row) => row.kind === "say" || row.kind === "end")?.text ?? "";
      const context = { 요청: ai.task, 마지막결과: result.slice(0, 4000), 앞요청: earlier.slice(-5) };
      const start = codex.call("turn/start", {
        threadId,
        input: [{ type: "text", text: JSON.stringify(context) }],
        effort: "low",
      });
      const [, text] = await Promise.all([start, reply]);
      return parse(text);
    })();
    // 시간이 먼저 지나면 늦게 나는 오류가 처리되지 않은 거절로 남지 않게 한다
    run.catch(() => {});
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("추천 시간이 지났어요.")), timeoutMs);
    });
    return await Promise.race([run, limit]);
  } finally {
    over = true;
    clearTimeout(timer);
    off?.();
    // 시간이 지난 뒤에 뜬 Codex도 닫는다
    void opening.then(
      (codex) => codex.close(),
      () => {},
    );
  }
}
