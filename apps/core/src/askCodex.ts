import type { AiRun } from "@cubespace/protocol";
import { attachmentInput, type PreparedAiFiles } from "./aiAttachments";
import type { Codex } from "./codex";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

// 질문 하나가 별도 프로세스와 대화를 소유한다. 턴 시작 응답보다 종료 알림이 먼저 올 수 있다.
export async function askCodex(
  open: () => Promise<Codex>,
  ai: AiRun,
  question: string,
  files?: PreparedAiFiles,
): Promise<string> {
  const codex = await open();
  let off: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const t = await codex.call<{ thread: { id: string } }>("thread/start", {
      cwd: files?.workDir ?? ai.workDir,
      sandbox: "read-only",
      approvalPolicy: "never",
      ephemeral: true,
      config: { web_search: "disabled" },
      ...(ai.runSettings?.model && { model: ai.runSettings.model }),
      developerInstructions:
        "진행 중인 작업에 대한 별도 질문이다. 작업 맥락을 읽고 질문에 답한다. 파일을 수정하거나 본 작업을 수행하지 않는다.",
    });
    const threadId = t?.thread?.id;
    if (!threadId) throw new Error("질문 대화를 열지 못했어요.");
    const context = {
      요청: ai.task,
      프리셋: ai.name,
      단계: ai.stages[ai.at]?.title,
      단계요청: ai.stages[ai.at]?.tasks,
      상태: ai.phase,
      이전단계: ai.flow.filter((row) => row.kind === "prev").slice(-4),
      최근진행: ai.flow.filter((row) => row.kind !== "prev").slice(-8),
      첨부이름: ai.attachmentNames ?? [],
      최근질문: (ai.questions ?? [])
        .filter((q) => q.answer)
        .slice(-4)
        .map((q) => ({
          단계: q.stage,
          질문: q.question.slice(0, 1000),
          답변: q.answer!.slice(0, 3000),
        })),
    };
    const fileInput = attachmentInput(files);
    let final = "";
    let latest = "";
    const reply = new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("질문 답변 시간이 지났어요.")), 120_000);
      void codex.exited.then(() => reject(new Error("답변 중 Codex가 종료됐어요.")));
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
          else reject(new Error("질문에 답하지 못했어요."));
        }
      });
    });
    const start = codex.call("turn/start", {
      threadId,
      input: [{ type: "text", text: JSON.stringify(context) }, { type: "text", text: question }, ...fileInput],
      ...(ai.runSettings?.effort && { effort: ai.runSettings.effort }),
    });
    const [, result] = await Promise.all([start, reply]);
    return result;
  } finally {
    clearTimeout(timer);
    off?.();
    codex.close();
  }
}
