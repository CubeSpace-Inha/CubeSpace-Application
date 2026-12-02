import { afterEach, expect, it } from "vitest";
import { connect, pipePath, type Conn } from "@cubespace/protocol/pipe";
import type { Envelope, ItemResult, LayoutItem, WinInfo } from "@cubespace/protocol";
import { startFakeWin } from "../src/fakeWin";

const open: { close(): void }[] = [];
afterEach(() => open.splice(0).forEach((x) => x.close()));

// 가짜 창 서버를 켜고 core 노릇으로 붙는다. 받은 메시지는 got에 쌓인다
async function start(tag: string) {
  let changes = 0;
  const fw = await startFakeWin(pipePath("win", tag), () => changes++);
  open.push({ close: fw.stop });
  await fw.enable(true);
  const core: Conn = await connect(pipePath("win", tag));
  open.push(core);
  const got: Envelope[] = [];
  core.onMessage((e) => got.push(e));
  await new Promise((r) => setTimeout(r, 30));
  return { fw, core, got, changes: () => changes };
}

it("붙으면 hello를 보내고, 모니터 둘(1이 주)과 견본 창 10개(응답 없음 칸 없이)를 준다", async () => {
  const { core, got } = await start(`fw1${process.pid}`);
  expect(got[0]).toMatchObject({ type: "hello", payload: { role: "win" } });

  expect(await core.request("listMonitors", {})).toEqual([
    { no: 1, primary: true, work: [0, 0, 1920, 1080] },
    { no: 2, primary: false, work: [1920, 0, 1920, 1080] },
  ]);
  const list = await core.request<WinInfo[]>("listWindows", { monitor: 1 });
  expect(list).toHaveLength(10);
  expect(list.filter((w) => w.elevated).map((w) => [w.hwnd, w.exe])).toEqual([["1008", "taskmgr.exe"]]);
  expect(list.filter((w) => w.minimized)).toHaveLength(1);
  expect(list.some((w) => "noResponse" in w)).toBe(false);
});

it("응답 안 함 창과 없는 창은 배치 결과에 오류로 돌려주고, 받은 배치를 남긴다", async () => {
  const { fw, core, changes } = await start(`fw2${process.pid}`);
  fw.setNoResponse("1001", true);
  const before = changes();
  const items: LayoutItem[] = [
    { hwnd: "1001", rect: [0, 0, 0.5, 1] },
    { hwnd: "1002", rect: [0.5, 0, 1, 1] },
    { hwnd: "0", rect: [0, 0, 1, 1] },
  ];
  expect(await core.request<ItemResult[]>("applyLayout", { monitor: 1, items })).toEqual([
    { hwnd: "1001", ok: false, error: "응답 없음" },
    { hwnd: "1002", ok: true },
    { hwnd: "0", ok: false, error: "없는 창" },
  ]);
  expect(fw.layout()).toEqual(items);
  expect(changes()).toBeGreaterThan(before);
});

it("command close는 창을 지우고 windowClosed를, launch는 windowOpened를 보낸다. min · minOnly는 최소화를 바꾼다", async () => {
  const { fw, core, got } = await start(`fw3${process.pid}`);
  await core.request("command", { hwnd: "1003", cmd: "close", monitor: 1 });
  expect(got.at(-1)).toMatchObject({ type: "windowClosed", payload: { hwnd: "1003" } });
  expect(await core.request<WinInfo[]>("listWindows", { monitor: 1 })).toHaveLength(9);

  await core.request("launch", { exe: "notepad.exe", args: [] });
  expect(got.at(-1)).toMatchObject({ type: "windowOpened", payload: { exe: "notepad.exe", minimized: false } });
  expect(fw.windows()).toHaveLength(10);

  const min = () => fw.windows().find((w) => w.hwnd === "1001")!.minimized;
  await core.request("command", { hwnd: "1001", cmd: "min", monitor: 1 });
  expect(min()).toBe(true);
  await core.request("command", { hwnd: "1001", cmd: "min", monitor: 1 });
  expect(min()).toBe(false);
  await core.request("command", { hwnd: "1001", cmd: "minOnly", monitor: 1 });
  await core.request("command", { hwnd: "1001", cmd: "minOnly", monitor: 1 });
  expect(min()).toBe(true);
});

it("끄면 붙은 연결이 끊기고 connect가 실패한다", async () => {
  const { fw, core } = await start(`fw4${process.pid}`);
  const closed = new Promise<void>((r) => core.onClose(r));
  await fw.enable(false);
  await closed;
  expect(fw.enabled()).toBe(false);
  await expect(connect(pipePath("win", `fw4${process.pid}`))).rejects.toThrow();
});

it("창은 처음에 모니터 1에 있고, 배치를 받으면 그 모니터로 옮긴다. 창 자리는 물은 모니터 기준이다(패드 옆 버튼 시연)", async () => {
  const { core } = await start(`fw4${process.pid}`);
  const rect = async (monitor: number, hwnd: string) =>
    (await core.request<WinInfo[]>("listWindows", { monitor })).find((w) => w.hwnd === hwnd)!.rect;
  expect(await rect(1, "1001")).toEqual([0, 0, 1, 1]);
  expect(await rect(2, "1001")).toEqual([-1, 0, 0, 1]); // 모니터 2 왼쪽 밖
  await core.request("applyLayout", { monitor: 2, items: [{ hwnd: "1001", rect: [0, 0, 0.5, 1] }] });
  expect(await rect(2, "1001")).toEqual([0, 0, 1, 1]);
  expect(await rect(1, "1001")).toEqual([1, 0, 2, 1]);
});

// 소켓 자리에 이미 누가 듣고 있으면(진짜 창 프로그램) 켜지 않고 알린다
it("이미 누가 듣고 있으면 켜지 않고 알림을 남긴다", async () => {
  const notes: string[] = [];
  const fw = await startFakeWin(pipePath("win", `fw4${process.pid}`), () => {}, {
    listening: () => Promise.resolve(true),
    note: (m) => notes.push(m),
  });
  await fw.enable(true);
  expect(fw.enabled()).toBe(false);
  expect(notes).toEqual(["진짜 창 프로그램이 돌고 있어 가짜 창을 켜지 않았어요"]);
});

// 이 갈래는 소켓을 연다(샌드박스에서는 EPERM)
it("아무도 없으면 지금처럼 켜진다", async () => {
  const notes: string[] = [];
  const fw = await startFakeWin(pipePath("win", `fw5${process.pid}`), () => {}, {
    listening: () => Promise.resolve(false),
    note: (m) => notes.push(m),
  });
  open.push({ close: fw.stop });
  await fw.enable(true);
  expect(fw.enabled()).toBe(true);
  expect(notes).toEqual([]);
});
