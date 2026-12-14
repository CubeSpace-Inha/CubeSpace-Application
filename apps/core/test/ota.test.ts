import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FirmwareImage } from "../src/firmware";
import { A, B, C_OFF_PAD, D_DOWN, rig } from "./rig";

const LATEST = "1111111111111111";
const OLD = "0000000000000001";
const IMG: FirmwareImage = { path: "/fw/build/cube_fw/cube_fw.ino.bin", hash: LATEST, sha256: "ab".repeat(32) };
const IMG2: FirmwareImage = { ...IMG, hash: "2222222222222222", sha256: "cd".repeat(32) };
const start = (cubeId: string, img = IMG) => ({ cubeId, path: img.path, sha256: img.sha256 });
const USB = " · USB로 한 번 올려야 할 수 있습니다";

describe("펌웨어 올리기(core)", () => {
  let img: FirmwareImage | null;
  let r: Awaited<ReturnType<typeof rig>>;
  beforeEach(async () => {
    vi.useFakeTimers();
    img = IMG;
    r = await rig({}, { firmware: () => img });
    r.store.change((s) => {
      s.firmware = { dir: "/fw", ok: true, hash: LATEST, mtime: 1 };
    });
  });
  afterEach(() => vi.useRealTimers());

  const version = (cubeId: string, hash: string) => r.pad.send("version", { target: "cube", cubeId, hash });

  it("version: 패드 해시는 pad.hash, 큐브 해시는 그 큐브 fwHash. 큐브가 끊겨도 해시는 남는다", () => {
    r.pad.send("version", { target: "pad", hash: "abcdef0123456789" });
    version(A, OLD);
    expect(r.store.get().pad.hash).toBe("abcdef0123456789");
    expect(r.cube(A).fwHash).toBe(OLD);
    r.pad.send("sync", { cubes: [{ id: A, xy: null, link: "down", battPct: 80 }] });
    expect(r.cube(A).link).toBe("down");
    expect(r.cube(A).fwHash).toBe(OLD);
  });

  it("updateCube: otaStart를 보내고 queued → sending → confirming → confirmed", async () => {
    await r.api.updateCube(r.cube(A).slot);
    expect(r.pad.sent("otaStart")).toEqual([start(A)]);
    expect(r.cube(A).ota).toEqual({ state: "queued" });
    r.pad.send("otaProgress", { cubeId: A, got: 128, total: 1024 });
    expect(r.cube(A).ota).toEqual({ state: "sending", got: 128, total: 1024 });
    r.pad.send("otaProgress", { cubeId: A, got: 1024, total: 1024 });
    expect(r.cube(A).ota).toEqual({ state: "confirming", got: 1024, total: 1024 });
    r.pad.send("otaResult", { cubeId: A, result: "confirmed" });
    expect(r.cube(A).ota).toEqual({ state: "confirmed" });
  });

  it("끝 진행(got = total) 뒤의 되돌아감도 확정 기다림에서 바뀐다", async () => {
    await r.api.updateCube(r.cube(A).slot);
    r.pad.send("otaProgress", { cubeId: A, got: 300, total: 300 });
    expect(r.cube(A).ota).toEqual({ state: "confirming", got: 300, total: 300 });
    r.pad.send("otaResult", { cubeId: A, result: "rolledBack", reason: "확정이 오지 않았습니다" });
    expect(r.cube(A).ota).toEqual({ state: "rolledBack", reason: "확정이 오지 않았습니다" });
  });

  it("되돌아감 · 실패는 이유와 함께 남긴다", async () => {
    await r.api.updateCube(r.cube(A).slot);
    r.pad.send("otaResult", { cubeId: A, result: "rolledBack", reason: "새 펌웨어가 확정 전에 되돌아갔습니다" });
    expect(r.cube(A).ota).toEqual({ state: "rolledBack", reason: "새 펌웨어가 확정 전에 되돌아갔습니다" });
  });

  it("붙어 있지 않거나 이미 올리는 큐브는 거절한다", async () => {
    await expect(r.api.updateCube(r.cube(D_DOWN).slot)).rejects.toThrow();
    await r.api.updateCube(r.cube(A).slot);
    await expect(r.api.updateCube(r.cube(A).slot)).rejects.toThrow();
    expect(r.pad.sent("otaStart")).toEqual([start(A)]);
  });

  it("batch skips unknown hash: 붙어 있고 해시를 알며 최신과 다른 큐브만 차례로, 모르는 큐브는 개별로는 된다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    version(D_DOWN, OLD); // 끊김
    // B는 해시를 모른다
    r.store.change((s) => {
      s.cubes.find((c) => c.mac4 === C_OFF_PAD)!.fwHash = OLD;
    });
    await r.api.updateAllCubes();
    expect(r.pad.sent("otaStart")).toEqual([start(A)]); // 하나씩
    expect(r.cube(A).ota?.state).toBe("queued");
    expect(r.cube(C_OFF_PAD).ota?.state).toBe("queued");
    expect(r.cube(B).ota).toBeUndefined();
    expect(r.cube(D_DOWN).ota).toBeUndefined();
    r.pad.send("otaResult", { cubeId: A, result: "confirmed" });
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(C_OFF_PAD)]);
    r.pad.send("otaResult", { cubeId: C_OFF_PAD, result: "confirmed" });
    expect(r.pad.sent("otaStart")).toHaveLength(2);

    await r.api.updateCube(r.cube(B).slot);
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(C_OFF_PAD), start(B)]);
  });

  it("최신과 같은 큐브는 모두 올리기에서 빠지고, 올릴 큐브가 없으면 거절한다", async () => {
    version(A, LATEST);
    version(C_OFF_PAD, LATEST);
    await expect(r.api.updateAllCubes()).rejects.toThrow("올릴 큐브가 없습니다");
    expect(r.pad.sent("otaStart")).toEqual([]);
  });

  it("해시를 모르던 큐브가 실패하면 USB로 올려야 할 수 있다고 덧붙인다(해시를 알면 덧붙이지 않는다)", async () => {
    version(A, OLD);
    await r.api.updateCube(r.cube(B).slot);
    r.pad.send("otaResult", { cubeId: B, result: "failed", reason: "큐브가 답하지 않습니다" });
    expect(r.cube(B).ota).toEqual({ state: "failed", reason: "큐브가 답하지 않습니다" + USB });
    await r.api.updateCube(r.cube(A).slot);
    r.pad.send("otaResult", { cubeId: A, result: "failed", reason: "큐브가 답하지 않습니다" });
    expect(r.cube(A).ota).toEqual({ state: "failed", reason: "큐브가 답하지 않습니다" });
  });

  it("차례가 올 때의 최신 빌드를 올린다(도중에 새로 빌드되면 그것으로)", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    img = IMG2;
    r.pad.send("otaResult", { cubeId: A, result: "confirmed" });
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(C_OFF_PAD, IMG2)]);
  });

  it("차례가 올 때 빌드가 올바르지 않으면 그 큐브는 검사 이유로 실패하고 다음으로 간다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    await r.api.updateCube(r.cube(B).slot);
    img = null;
    r.store.change((s) => {
      s.firmware = { dir: "/fw", ok: false, hash: LATEST, reason: "큐브 펌웨어 표식이 없습니다" };
    });
    r.pad.send("otaResult", { cubeId: A, result: "confirmed" });
    expect(r.cube(C_OFF_PAD).ota).toEqual({ state: "failed", reason: "큐브 펌웨어 표식이 없습니다" });
    expect(r.cube(B).ota).toEqual({ state: "failed", reason: "큐브 펌웨어 표식이 없습니다" });
    expect(r.pad.sent("otaStart")).toEqual([start(A)]);
  });

  it("차례가 올 때 끊긴 큐브는 보내지 않고 실패로 두고 다음으로 간다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    await r.api.updateCube(r.cube(B).slot);
    r.pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "up", battPct: 80 },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(r.cube(C_OFF_PAD).link).toBe("down");
    r.pad.send("otaResult", { cubeId: A, result: "confirmed" });
    expect(r.cube(C_OFF_PAD).ota).toEqual({ state: "failed", reason: "큐브가 연결되어 있지 않습니다" });
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(B)]);
  });

  it("batch continues after failure: 실패 · 되돌아감이어도 다음 큐브로 간다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    r.pad.send("otaResult", { cubeId: A, result: "failed", reason: "배터리가 부족합니다" });
    expect(r.cube(A).ota).toEqual({ state: "failed", reason: "배터리가 부족합니다" });
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(C_OFF_PAD)]);
    expect(r.cube(C_OFF_PAD).ota?.state).toBe("queued");
  });

  it("batch stops on pad lost: 패드가 끊기면 지금 것과 남은 차례를 실패로 두고 다시 붙어도 보내지 않는다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    r.pad.send("otaProgress", { cubeId: A, got: 128, total: 1024 });
    r.pad.close();
    expect(r.cube(A).ota).toEqual({ state: "failed", reason: "패드 연결이 끊겼습니다" });
    expect(r.cube(C_OFF_PAD).ota).toMatchObject({ state: "failed", reason: expect.any(String) });
    expect(r.pad.sent("otaStart")).toEqual([start(A)]);
  });

  it("확정을 기다리던 큐브는 패드가 끊기면 확정을 확인하지 못했다고 남긴다", async () => {
    await r.api.updateCube(r.cube(A).slot);
    r.pad.send("otaProgress", { cubeId: A, got: 1024, total: 1024 });
    r.pad.close();
    expect(r.cube(A).ota).toEqual({ state: "failed", reason: "패드 연결이 끊겨 확정을 확인하지 못했습니다" });
  });

  it("pad-usb가 120 s 동안 진행도 결과도 보내지 않으면 실패로 두고 다음 큐브로 간다. 진행이 오면 다시 잰다", async () => {
    version(A, OLD);
    version(C_OFF_PAD, OLD);
    await r.api.updateAllCubes();
    vi.advanceTimersByTime(100_000);
    r.pad.send("otaProgress", { cubeId: A, got: 128, total: 1024 });
    vi.advanceTimersByTime(119_999);
    expect(r.cube(A).ota?.state).toBe("sending");
    vi.advanceTimersByTime(1);
    expect(r.cube(A).ota).toEqual({ state: "failed", reason: "패드에서 응답이 없습니다" });
    expect(r.pad.sent("otaStart")).toEqual([start(A), start(C_OFF_PAD)]);
    // 다음 큐브가 제때 끝나면 감시도 멈춘다
    r.pad.send("otaResult", { cubeId: C_OFF_PAD, result: "confirmed" });
    vi.advanceTimersByTime(200_000);
    expect(r.cube(C_OFF_PAD).ota).toEqual({ state: "confirmed" });
  });

  it("패드가 없으면 거절한다", async () => {
    r.pad.close();
    await expect(r.api.updateCube(r.cube(A).slot)).rejects.toThrow();
  });

  it("update disabled when firmware invalid: 올릴 빌드가 없으면 둘 다 거절하고 아무것도 보내지 않는다", async () => {
    version(A, OLD);
    img = null;
    r.store.change((s) => {
      s.firmware = { dir: "/fw", ok: false, hash: LATEST, reason: "표식이 없습니다" };
    });
    await expect(r.api.updateCube(r.cube(A).slot)).rejects.toThrow();
    await expect(r.api.updateAllCubes()).rejects.toThrow();
    expect(r.pad.sent("otaStart")).toEqual([]);
    expect(r.cube(A).ota).toBeUndefined();
  });
});
