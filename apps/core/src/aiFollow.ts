import { holdAiQueue, nextAiQueued, type AiQueued, type AiRun, type RunArchive, type Slot } from "@cubespace/protocol";
import type { Store } from "./store";

// 작업이 끝난 뒤의 일: 대기열 첫 줄 자동 시작, 없으면 다음 할 일 추천. 멈춤 · 실패면 줄을 붙잡아 둔다. 재시작한 큐브는 최근 대화를 본다.
// 구독 콜백 안에서 바로 고치지 않고 microtask로 미룬 뒤 작업 id · 단계를 다시 확인한다.

type Archive = {
  latest(mac4: string): string | null | undefined; // undefined = 기록이 아직 열리지 않음
  suggest(runId: string, list: string[]): void;
  conversation?: RunArchive["conversation"];
};

export type AiFollowOptions = {
  store: Store;
  archive: Archive;
  start(slot: Slot, item: AiQueued): Promise<void>;
  suggest?: (ai: AiRun, earlier: string[]) => Promise<string[]>;
};

const firstLine = (t: string) => t.split("\n")[0]!.trim().slice(0, 100);

export function createAiFollow(o: AiFollowOptions) {
  const handled = new Set<string>(); // 이미 처리한 done 작업 id
  // 대화마다 가장 늦게 시작한 작업 id. 다른 큐브가 이어 시작해도 앞 작업의 늦은 추천을 버리려고 처음 본 순서로 정한다
  const seen = new Set<string>();
  const newest = new Map<string, string>();
  const find = (slot: Slot) => o.store.get().cubes.find((c) => c.slot === slot);
  const edit = (slot: Slot, fn: (c: NonNullable<ReturnType<typeof find>>) => void) =>
    o.store.change((s) => {
      const c = s.cubes.find((x) => x.slot === slot);
      if (c) fn(c);
    });

  // 같은 대화의 앞 요청 첫 줄(최대 5개)
  function earlierOf(ai: AiRun): string[] {
    try {
      const runs = o.archive.conversation?.(ai.conversation ?? ai.id!).runs ?? [];
      return runs
        .filter((r) => r.id !== ai.id)
        .map((r) => firstLine(r.task))
        .slice(-5);
    } catch {
      return [];
    }
  }

  async function suggest(slot: Slot, ai: AiRun) {
    const id = ai.id!;
    edit(slot, (c) => {
      if (c.ai?.id === id) c.ai.suggestions = "wait";
    });
    let list: string[] | undefined;
    try {
      list = await o.suggest!(ai, earlierOf(ai));
    } catch {
      list = undefined; // 실패하면 추천 칸을 숨긴다
    }
    // 늦게 온 추천은 그 사이 시작된 다음 작업에 붙이지 않는다
    if (find(slot)?.ai?.id !== id) return;
    // 다른 큐브가 같은 대화를 이어 시작했으면 이 작업은 마지막이 아니다: 추천을 버리고 기다림 표시만 지운다
    if (newest.get(ai.conversation ?? id) !== id) list = undefined;
    edit(slot, (c) => {
      if (!c.ai) return;
      if (list) c.ai.suggestions = list;
      else delete c.ai.suggestions;
    });
    if (list) {
      try {
        o.archive.suggest(id, list);
      } catch (error) {
        console.warn("추천을 기록에 남기지 못했어요:", error);
      }
    }
  }

  async function finished(slot: Slot, id: string) {
    const c = find(slot);
    const ai = c?.ai;
    if (!c || !ai || ai.id !== id || ai.phase !== "done") return;
    const item = nextAiQueued(c, ai.conversation ?? id);
    if (item) {
      try {
        await o.start(slot, item);
        edit(slot, (x) => {
          if (!x.queue) return;
          x.queue = x.queue.filter((q) => q.id !== item.id);
          if (!x.queue.length) delete x.queue;
        });
      } catch (error) {
        // 거절된 줄은 이유를 남기고 자동으로 다시 시도하지 않는다
        const note = error instanceof Error ? error.message : String(error);
        edit(slot, (x) => {
          const q = x.queue?.find((y) => y.id === item.id);
          if (q) q.note = note;
        });
      }
      return;
    }
    if (o.suggest && o.store.get().account.state === "on") await suggest(slot, structuredClone(ai));
  }

  o.store.subscribe((s) => {
    for (const c of s.cubes) {
      const slot = c.slot;
      if (c.ai?.id && !seen.has(c.ai.id)) {
        seen.add(c.ai.id);
        newest.set(c.ai.conversation ?? c.ai.id, c.ai.id);
      }
      if (c.conversation === undefined)
        queueMicrotask(() => {
          const x = find(slot);
          if (!x || x.conversation !== undefined) return;
          const latest = o.archive.latest(x.mac4);
          if (latest !== undefined)
            edit(slot, (y) => {
              if (y.conversation === undefined) y.conversation = latest;
            });
        });
      const phase = c.ai?.phase;
      const id = phase === "done" || phase === "halt" || phase === "fail" ? c.ai!.id : undefined;
      if (id && !handled.has(id)) {
        handled.add(id);
        const conversation = c.ai!.conversation ?? id;
        // 멈춤 · 실패로 끝난 대화의 줄은 남기되 다음 done에도 저절로 가지 않는다("지금 보내기"만)
        if (phase !== "done") {
          if (c.queue?.some((q) => q.conversation === conversation && q.note === undefined))
            queueMicrotask(() => edit(slot, (x) => holdAiQueue(x, conversation)));
        } else queueMicrotask(() => void finished(slot, id));
      }
    }
  });
}
