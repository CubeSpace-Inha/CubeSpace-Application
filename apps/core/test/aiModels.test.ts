import { describe, expect, it, vi } from "vitest";
import type { AiModel } from "@cubespace/protocol";
import { cachedAiModels } from "../src/aiModels";

const list: AiModel[] = [{ model: "gpt", name: "GPT", isDefault: true, efforts: ["low"] }];

describe("cachedAiModels", () => {
  it("두 번째 호출은 Codex를 다시 열지 않는다", async () => {
    const load = vi.fn(() => Promise.resolve(list));
    const get = cachedAiModels(load);
    expect(await get()).toBe(list);
    expect(await get()).toBe(list);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("동시에 부르면 한 번만 읽는다", async () => {
    const load = vi.fn(() => Promise.resolve(list));
    const get = cachedAiModels(load);
    await Promise.all([get(), get()]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("실패는 기억하지 않아 다음 호출이 다시 읽는다", async () => {
    const load = vi.fn<() => Promise<AiModel[]>>().mockRejectedValueOnce(new Error("x")).mockResolvedValue(list);
    const get = cachedAiModels(load);
    await expect(get()).rejects.toThrow("x");
    await Promise.resolve();
    expect(await get()).toBe(list);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("refresh면 성공한 뒤에도 다시 읽는다", async () => {
    const load = vi.fn(() => Promise.resolve(list));
    const get = cachedAiModels(load);
    await get();
    await get(true);
    expect(load).toHaveBeenCalledTimes(2);
    await get();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
