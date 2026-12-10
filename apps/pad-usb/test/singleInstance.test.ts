import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:net";
import { claimSingleInstance, lockPath } from "../src/singleInstance";

const open: Server[] = [];
const close = (s: Server) => new Promise<void>((r) => s.close(() => r()));

afterEach(async () => {
  await Promise.all(open.splice(0).map(close));
});

describe("claimSingleInstance", () => {
  it("먼저 잡은 쪽만 주인이다", async () => {
    const path = lockPath(`t${process.pid}a`);
    const first = await claimSingleInstance(path);
    expect(first).not.toBeNull();
    if (first) open.push(first);
    expect(await claimSingleInstance(path)).toBeNull();
  });

  it("주인이 끝나면 다음이 잡는다", async () => {
    const path = lockPath(`t${process.pid}b`);
    const first = await claimSingleInstance(path);
    expect(first).not.toBeNull();
    await close(first!);
    const next = await claimSingleInstance(path);
    expect(next).not.toBeNull();
    if (next) open.push(next);
  });
});
