import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PIC_CODE, type Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { blankPic, paint } from "../src/renderer/model/picEdit";

afterEach(cleanup);

function renderLed(snap: Snapshot = structuredClone(FIXTURES.good!), path = "/led") {
  const fake = createFakeApi(snap);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={fake.api} />
    </MemoryRouter>,
  );
  return fake;
}
const list = async () => within(await screen.findByRole("navigation", { name: "LED 목록" }));
const pickItem = async (name: string) =>
  fireEvent.click((await list()).getByRole("button", { name: new RegExp(`^${name}`) }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("메뉴에 'LED'가 있고 누르면 LED 화면", async () => {
  renderLed(undefined, "/home");
  const nav = await screen.findByRole("navigation", { name: "화면" });
  fireEvent.click(within(nav).getByRole("button", { name: "LED" }));
  expect(await screen.findByRole("navigation", { name: "LED 목록" })).toBeTruthy();
});

it("장면 '미지정'을 골라 칠하고 저장하면 snapshot led.scenes[6]이 생긴다", async () => {
  const fake = renderLed();
  await pickItem("미지정");
  click("1행 1열");
  click("저장");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.scenes[6]).toBeTruthy());
  const pic = (await fake.api.getSnapshot()).led.scenes[6];
  expect(pic.frames[0].px[0]).toBe(1);
});

it("그림 없는 장면은 '지금은 펌웨어 기본 눈' 안내, 그림이 있으면 그 안내 없이 어둡게 보인다는 안내만", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[8] = paint(blankPic(), 0, 0, 1);
  renderLed(snap);
  await pickItem("미지정");
  expect(screen.getByText("지금은 펌웨어 기본 눈")).toBeTruthy();
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
  await pickItem("찾는 중");
  expect(screen.queryByText("지금은 펌웨어 기본 눈")).toBeNull();
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});

it("'기본으로 되돌리기'면 led.scenes[6]이 사라진다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  const fake = renderLed(snap);
  await pickItem("미지정");
  click("기본으로 되돌리기");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.scenes[6]).toBeUndefined());
});

it("앱 목록에 지금 창의 앱이 나오고, 앱 그림을 저장하면 led.apps에 들어간다", async () => {
  const fake = renderLed();
  await pickItem("카카오톡");
  expect(screen.getByText("지금은 기본 아이콘")).toBeTruthy();
  click("2행 2열");
  click("저장");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.apps["카카오톡"]).toBeTruthy());
});

it("고른 장면 · 앱의 올리는 중 · 실패 문구가 보인다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  const [a, b, c] = snap.cubes; // C ↔ 카카오톡(w3)
  snap.ledSync = [
    { cubeId: a.mac4, scene: 1, state: "sending" },
    { cubeId: b.mac4, scene: 6, state: "failed", code: PIC_CODE.cut },
    { cubeId: c.mac4, scene: 0, state: "failed", code: PIC_CODE.storeFail },
  ];
  renderLed(snap);
  expect(await screen.findByText("큐브 1개에 올리는 중")).toBeTruthy();
  await pickItem("미지정");
  expect(screen.getByText(`큐브 ${b.name} 올리기 실패`)).toBeTruthy();
  await pickItem("카카오톡");
  expect(screen.getByText(`큐브 ${c.name} 올리기 실패`)).toBeTruthy();
  await pickItem("VS Code");
  expect(screen.queryByRole("status")).toBeNull();
});

it("그림을 받지 못하는 패드(전부 지우기 · 장면 0이 101)면 무엇을 골라도 패드 문구가 하나 보인다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  const [a] = snap.cubes;
  snap.ledSync = [
    { cubeId: a.mac4, scene: 255, state: "failed", code: PIC_CODE.unsupported },
    { cubeId: a.mac4, scene: 0, state: "failed", code: PIC_CODE.unsupported },
  ];
  renderLed(snap);
  expect(await screen.findByText("패드 펌웨어가 그림을 받지 못해요")).toBeTruthy();
  for (const item of ["찾는 중", "VS Code", "카카오톡"]) {
    await pickItem(item);
    expect(screen.getAllByText("패드 펌웨어가 그림을 받지 못해요")).toHaveLength(1);
  }
});

it("'모든 큐브에 다시 올리기'는 모든 큐브의 sentScenes와 올리기 실패 표시를 비운다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  for (const c of snap.cubes) c.sentScenes = { 6: 1 };
  const [a, b] = snap.cubes;
  snap.ledSync = [
    { cubeId: a.mac4, scene: 255, state: "failed", code: PIC_CODE.timeout },
    { cubeId: b.mac4, scene: 6, state: "ok" },
  ];
  const fake = renderLed(snap);
  fireEvent.click(await screen.findByRole("button", { name: "모든 큐브에 다시 올리기" }));
  await waitFor(async () => {
    const s = await fake.api.getSnapshot();
    expect(s.cubes.every((c) => c.sentScenes === undefined)).toBe(true);
    expect(s.ledSync).toEqual([{ cubeId: b.mac4, scene: 6, state: "ok" }]);
  });
});
