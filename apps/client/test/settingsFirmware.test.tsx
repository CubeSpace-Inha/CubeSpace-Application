import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const NEW = "a1b2c3d4e5f60718";
const OLD = "09cd112233445566";
const UNSEEN = "3c4d5e6f77889900";
const MTIME = new Date(2026, 11, 14, 15, 32).getTime();
const OLD_MTIME = new Date(2026, 11, 13, 22, 10).getTime();

// good을 복사해 펌웨어 상황을 얹는다: 큐브 A 최신 · B 옛 빌드 · C 처음 보는 빌드 · D 모름, 나머지는 끊김
function scene(fn?: (s: Snapshot) => void): Snapshot {
  const s = structuredClone(FIXTURES.good!);
  s.pad = { ...s.pad, fw: "pad-1", hash: "7f3e9a0100000000" };
  s.settings.prefs.firmwareDir = "/fw";
  s.firmware = { dir: "/fw", hash: NEW, mtime: MTIME, ok: true, history: { [NEW]: MTIME, [OLD]: OLD_MTIME } };
  s.cubes.forEach((c, i) => {
    c.link = i < 4 ? "up" : "down";
  });
  s.cubes[0]!.fwHash = NEW;
  s.cubes[1]!.fwHash = OLD;
  s.cubes[2]!.fwHash = UNSEEN;
  fn?.(s);
  return s;
}

function open(s: Snapshot) {
  const fake = createFakeApi(s);
  fake.api.updateCube = vi.fn(() => Promise.resolve());
  fake.api.updateAllCubes = vi.fn(() => Promise.resolve());
  render(
    <MemoryRouter initialEntries={["/settings?group=device"]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  return fake;
}
const row = async (title: string) =>
  (await screen.findByText(title, { selector: ".row b" })).closest(".row")! as HTMLElement;

it("패드와 큐브의 빌드 해시를 앞 8자리로 보이고 최신 여부를 가른다", async () => {
  open(scene());
  expect((await row("최신 빌드")).textContent).toContain("a1b2c3d4 · 12-14 15:32");
  expect((await row("패드 펌웨어")).textContent).toContain("pad-1 · 7f3e9a01");
  const a = await row("큐브 A 펌웨어");
  expect(a.textContent).toContain("a1b2c3d4 · 12-14 15:32");
  expect(a.textContent).toContain("✓ 최신");
  expect(within(a).queryByRole("button")).toBeNull();
  const b = await row("큐브 B 펌웨어");
  expect(b.textContent).toContain("09cd1122 · 12-13 22:10");
  expect(b.textContent).toContain("최신 아님");
  expect((await row("큐브 C 펌웨어")).textContent).toContain("3c4d5e6f (처음 보는 빌드)");
  const d = await row("큐브 D 펌웨어");
  expect(d.textContent).toContain("모름");
  expect(d.textContent).toContain("최신 아님");
});

it("[올리기]는 그 칸으로 updateCube를 부르고 거절은 알린다", async () => {
  const t = open(scene());
  const b = await row("큐브 B 펌웨어");
  fireEvent.click(within(b).getByRole("button", { name: "올리기" }));
  expect(t.api.updateCube).toHaveBeenCalledWith(FIXTURES.good!.cubes[1]!.slot);
  vi.mocked(t.api.updateAllCubes).mockRejectedValueOnce(new Error("올릴 큐브가 없습니다"));
  fireEvent.click(screen.getByRole("button", { name: "최신 아닌 큐브 모두 올리기" }));
  expect(t.api.updateAllCubes).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByText(/올릴 큐브가 없습니다/)).toBeTruthy());
});

it("펌웨어 검사에 실패하면 이유를 보이고 버튼을 끈다", async () => {
  open(scene((s) => (s.firmware = { dir: "/fw", ok: false, reason: "표식이 없음" })));
  expect((await row("최신 빌드")).textContent).toContain("올바르지 않음: 표식이 없음");
  const b = await row("큐브 B 펌웨어");
  expect(within(b).getByRole("button", { name: "올리기" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "최신 아닌 큐브 모두 올리기" }).hasAttribute("disabled")).toBe(true);
});

it("펌웨어 저장소가 없으면 해시만 보이고 최신 여부 · 올리기 버튼은 없다", async () => {
  open(
    scene((s) => {
      s.settings.prefs.firmwareDir = "";
      delete s.firmware;
    }),
  );
  const b = await row("큐브 B 펌웨어");
  expect(b.textContent).toContain("09cd1122");
  expect(b.textContent).not.toContain("최신 아님");
  expect(b.textContent).not.toContain("처음 보는 빌드"); // 기록은 펌웨어 폴더가 있을 때만 안다
  expect(within(b).queryByRole("button")).toBeNull();
  expect((await row("큐브 A 펌웨어")).textContent).not.toContain("최신");
  expect(screen.queryByRole("button", { name: "최신 아닌 큐브 모두 올리기" })).toBeNull();
  expect((await row("패드 펌웨어")).textContent).toContain("pad-1 · 7f3e9a01");
});

it("끊긴 큐브 · 올리는 중인 큐브는 버튼이 꺼지고, 대상이 없으면 모두 올리기도 꺼진다", async () => {
  open(
    scene((s) => {
      s.cubes[1]!.ota = { state: "sending", got: 39, total: 50 };
      s.cubes[2]!.link = "down";
      s.cubes[3]!.fwHash = NEW;
    }),
  );
  const b = await row("큐브 B 펌웨어");
  expect(b.textContent).toContain("올리는 중 78%");
  expect(within(b).getByRole("button", { name: "올리기" }).hasAttribute("disabled")).toBe(true);
  expect(
    within(await row("큐브 C 펌웨어"))
      .getByRole("button", { name: "올리기" })
      .hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByRole("button", { name: "최신 아닌 큐브 모두 올리기" }).hasAttribute("disabled")).toBe(true);
});

it("올리기 상태 문구", async () => {
  open(
    scene((s) => {
      s.cubes[0]!.ota = { state: "queued" };
      s.cubes[1]!.ota = { state: "confirming" };
      s.cubes[2]!.ota = { state: "rolledBack", reason: "x" };
      s.cubes[3]!.ota = { state: "failed", reason: "배터리가 부족해요" };
      s.cubes[4]!.ota = { state: "confirmed" };
    }),
  );
  expect((await row("큐브 A 펌웨어")).textContent).toContain("대기 중");
  expect((await row("큐브 B 펌웨어")).textContent).toContain("확정 기다리는 중");
  expect((await row("큐브 C 펌웨어")).textContent).toContain("이전 펌웨어로 돌아감");
  expect((await row("큐브 D 펌웨어")).textContent).toContain("실패: 배터리가 부족해요");
  expect((await row("큐브 E 펌웨어")).textContent).toContain("확정됨");
});

it("펌웨어 저장소 경로를 바꾸면 setPrefs로 저장한다", async () => {
  const t = open(scene());
  const r = await row("펌웨어 저장소");
  const input = within(r).getByRole("textbox", { name: "펌웨어 저장소 경로" }) as HTMLInputElement;
  expect(input.value).toBe("/fw");
  fireEvent.change(input, { target: { value: "/other/fw" } });
  fireEvent.click(within(r).getByRole("button", { name: "바꾸기" }));
  await waitFor(async () => expect((await t.api.getSnapshot()).settings.prefs.firmwareDir).toBe("/other/fw"));
});
