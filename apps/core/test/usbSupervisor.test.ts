import { EventEmitter } from "node:events";
import { expect, test, vi } from "vitest";
import { spawn } from "node:child_process";
import { connect } from "@cubespace/protocol/pipe";
import { supervise } from "../src/supervisor";
import { fakeConn } from "./fakeConn";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("@cubespace/protocol/pipe", () => ({ connect: vi.fn(), keepAlive() {} }));

test("USB 패드를 늦게 꽂거나 뽑아도 브리지를 유지하고, 브리지가 끝나면 다시 띄운다", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
  vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
  const { conn } = fakeConn();
  vi.mocked(connect).mockRejectedValue(new Error("아직 USB 연결 없음"));
  const onConn = vi.fn();
  const bridge = supervise({ name: "pad", pipe: "pad", cmd: "pad", waitForDevice: true, onConn });
  onTestFinished(() => {
    bridge.stop();
    vi.useRealTimers();
  });
  await vi.advanceTimersByTimeAsync(15_000);
  expect(child.kill).not.toHaveBeenCalled();
  expect(spawn).toHaveBeenCalledTimes(1);
  vi.mocked(connect).mockResolvedValueOnce(conn);
  await vi.advanceTimersByTimeAsync(2_100);
  expect(onConn).toHaveBeenCalledWith(conn);
  conn.close();
  await vi.advanceTimersByTimeAsync(8_000);
  expect(child.kill).not.toHaveBeenCalled();
  expect(spawn).toHaveBeenCalledTimes(1);
  child.emit("close", 1);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(spawn).toHaveBeenCalledTimes(2);
});
