import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { afterEach, expect, test, vi } from "vitest";
import { OK } from "../src/renderer/dev/fixtures";
import { PickerScreen } from "../src/renderer/screens/PickerScreen";
import { createFakeApi, FAKE_APP_ICON } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);

const withList: Snapshot = {
  ...OK,
  picker: {
    slot: 0,
    kind: "window",
    index: 1,
    level: 1,
    until: Date.now() + 1000,
    items: [
      { id: "w1", title: "cube-space", sub: "VS Code", app: "VS Code" },
      { id: "w2", title: "데이터시트", sub: "Edge", app: "Edge" },
      { id: "w3", title: "todo.txt", sub: "메모장", app: "메모장" },
      { id: "none", title: "묶지 않음", sub: "" },
    ],
  },
};

test("0으로 세워 확정을 기다리는 동안 강조 칸 둘레에 남은 시간 테두리가 돈다", async () => {
  const waiting: Snapshot = { ...withList, picker: { ...withList.picker!, level: 0, until: Date.now() + 1000 } };
  render(<PickerScreen api={createFakeApi(waiting).api} />);
  const options = await screen.findAllByRole("option");
  const ring = screen.getByRole("progressbar", { name: "확정까지 남은 시간" });
  expect(options[1]!.contains(ring)).toBe(true);
  expect(ring.querySelector("path")!.getAttribute("d")).toMatch(/^M56 1\.5/); // 위쪽 가운데에서 시작
});

test("목록: 칸 4개, 둘째만 선택, 마지막은 묶지 않음, 이름 줄. 돌려 둔 동안은 남은 시간 테두리가 없다", async () => {
  const { container } = render(<PickerScreen api={createFakeApi(withList).api} />);
  const options = await screen.findAllByRole("option");
  expect(options).toHaveLength(4);
  expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "true", "false", "false"]);
  expect(options[3]!.getAttribute("aria-label")).toBe("묶지 않음");
  expect(container.querySelector(".pcap b")!.textContent).toBe("데이터시트");
  // 돌려 둔 동안은 확정 시각이 없다. 남은 시간 테두리 · 막대 모두 없다
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(container.querySelector(".pbar")).toBeNull();
  expect(screen.getByRole("listbox").getAttribute("aria-label")).toBe("큐브 A · 창 고르기");
});

test("버튼이 하나도 없다", async () => {
  render(<PickerScreen api={createFakeApi(withList).api} />);
  await screen.findByRole("listbox");
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});

test("picker가 null이면 목록이 없다", async () => {
  const { api } = createFakeApi({ ...OK, picker: null });
  render(<PickerScreen api={api} />);
  await Promise.resolve();
  expect(screen.queryByRole("listbox")).toBeNull();
});

test("알림만 있으면 한 줄 글이 status로 보이고 목록은 없다", async () => {
  const { api } = createFakeApi({
    ...OK,
    picker: null,
    notice: { slot: 0, kind: "noWindows", until: Date.now() + 2500 },
  });
  render(<PickerScreen api={api} />);
  expect((await screen.findByRole("status")).textContent).toBe("큐브 A · 고를 창이 없어요");
  expect(screen.queryByRole("listbox")).toBeNull();
});

test("목록이 떠 있는 중에 온 알림은 목록 아래에 함께 보인다", async () => {
  const { api } = createFakeApi({ ...withList, notice: { slot: 0, kind: "cantMove", until: Date.now() + 2500 } });
  render(<PickerScreen api={api} />);
  expect((await screen.findByRole("status")).textContent).toBe("큐브 A · 옮길 수 없는 창이에요");
  expect(screen.getByRole("listbox")).toBeTruthy();
});

test("모르는 틀의 프리셋도 기본 아이콘으로 그린다", async () => {
  const s: Snapshot = {
    ...OK,
    usages: [...OK.usages, { ...OK.usages[0]!, id: "u9", name: "작은 틀", frame: "tiny" }],
    picker: {
      slot: 1,
      kind: "usage",
      index: 0,
      level: 1,
      until: Date.now() + 1000,
      items: [
        { id: "u9|all", title: "작은 틀", sub: "전체 과정" },
        { id: "u1|all", title: "웹 앱 개발", sub: "전체 과정" },
      ],
    },
  };
  render(<PickerScreen api={createFakeApi(s).api} />);
  const tile = await screen.findByRole("option", { name: "작은 틀 · 전체 과정" });
  expect(tile.classList.contains("none")).toBe(false);
  expect(screen.getAllByRole("option")).toHaveLength(2);
});

// 앱 아이콘: getAppIcon을 vi.fn으로 바꿔 호출을 센다
function withIcons(snapshot: Snapshot, answer?: (id: string) => Promise<string | null>) {
  const fake = createFakeApi(snapshot);
  const original = fake.api.getAppIcon;
  const ask = vi.fn(answer ?? ((id: string) => original(id)));
  fake.api.getAppIcon = ask;
  return { ...fake, ask };
}
const asked = (ask: { mock: { calls: unknown[][] } }) => ask.mock.calls.map((c) => c[0]).sort();

test("아이콘을 받은 칸은 img로 그린다", async () => {
  const { api } = withIcons(withList);
  render(<PickerScreen api={api} />);
  const options = await screen.findAllByRole("option");
  await waitFor(() => expect(options[0]!.querySelector("img")).not.toBeNull());
  const img = options[0]!.querySelector("img")!;
  expect(img.getAttribute("src")).toBe(FAKE_APP_ICON);
  expect(img.getAttribute("alt")).toBe("");
  expect(options[3]!.querySelector("img")).toBeNull();
});

test("거절되면 도트 그림", async () => {
  const rejects: Array<(e: Error) => void> = [];
  const { api } = withIcons(withList, () => new Promise((_, reject) => rejects.push(reject)));
  render(<PickerScreen api={api} />);
  const options = await screen.findAllByRole("option");
  await waitFor(() => expect(rejects).toHaveLength(3));
  await act(async () => {
    for (const r of rejects) r(new Error("실패"));
  });
  expect(options[0]!.querySelector("img")).toBeNull();
  expect(options[0]!.querySelector(".ledm")).not.toBeNull();
});

test("null로 끝나도 도트 그림", async () => {
  const { api, ask } = withIcons(withList, async () => null);
  render(<PickerScreen api={api} />);
  const options = await screen.findAllByRole("option");
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
  await act(async () => {});
  expect(options[0]!.querySelector("img")).toBeNull();
  expect(options[0]!.querySelector(".ledm")).not.toBeNull();
});

test("묶지 않음 칸은 묻지 않는다", async () => {
  const { api, ask } = withIcons(withList);
  render(<PickerScreen api={api} />);
  await waitFor(() => expect(ask).toHaveBeenCalled());
  await act(async () => {});
  expect(asked(ask)).toEqual(["w1", "w2", "w3"]);
});

test("프리셋 고르기는 묻지 않는다", async () => {
  const usage: Snapshot = {
    ...OK,
    picker: {
      slot: 1,
      kind: "usage",
      index: 0,
      level: 1,
      until: Date.now() + 1000,
      items: [{ id: "u1|all", title: "웹 앱 개발", sub: "전체 과정" }],
    },
  };
  const { api, ask } = withIcons(usage);
  render(<PickerScreen api={api} />);
  await screen.findByRole("listbox");
  await act(async () => {});
  expect(ask).not.toHaveBeenCalled();
});

test("아는 창은 다시 묻지 않는다", async () => {
  const { api, push, ask } = withIcons(withList);
  render(<PickerScreen api={api} />);
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
  await act(async () => push({ ...withList }));
  await act(async () => push({ ...withList }));
  expect(ask).toHaveBeenCalledTimes(3);
});

test("목록이 다시 뜨면 null 창만 다시 묻는다", async () => {
  const { api, push, ask } = withIcons(withList, async (id) => (id === "w2" ? null : FAKE_APP_ICON));
  render(<PickerScreen api={api} />);
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
  await act(async () => {});
  ask.mockClear();
  await act(async () => push({ ...withList, picker: null }));
  await act(async () => push({ ...withList }));
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  expect(asked(ask)).toEqual(["w2"]);
});

test("닫힌 창의 늦은 답은 버린다", async () => {
  const held: Array<(v: string | null) => void> = [];
  const { api, push, ask } = withIcons(withList, (id) =>
    id === "w1" && held.length === 0 ? new Promise((resolve) => held.push(resolve)) : Promise.resolve(null),
  );
  render(<PickerScreen api={api} />);
  const options = await screen.findAllByRole("option");
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
  await act(async () => push({ ...withList, windows: withList.windows.filter((w) => w.id !== "w1") }));
  await act(async () => held[0]!(FAKE_APP_ICON));
  await act(async () => push({ ...withList }));
  await waitFor(() => expect(asked(ask).filter((id) => id === "w1")).toHaveLength(2));
  await act(async () => {});
  expect(options[0]!.querySelector("img")).toBeNull();
});
