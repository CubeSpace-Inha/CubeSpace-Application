import type { PoolClient } from "pg";
import { expect, it, vi } from "vitest";
import { storeSkillRelease, storeSkillWhen } from "../src/pgRepo";

// 첫 질의부터 실패하는 가짜 연결(실제 Postgres 없이)
const failing = () => ({ query: vi.fn().mockRejectedValue(new Error("연결 끊김")) }) as unknown as PoolClient;

it.each([
  ["storeSkillWhen", storeSkillWhen],
  ["storeSkillRelease", storeSkillRelease],
])("%s는 표 확인이 실패해도 던지지 않는다", async (_name, fn) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(fn(failing())).resolves.toBeUndefined();
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
