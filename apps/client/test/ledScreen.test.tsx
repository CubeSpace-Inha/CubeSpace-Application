import { pickWhite } from "./pickWhite";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PIC_CODE, type Snapshot } from "@cubespace/protocol";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/renderer/App";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { appGroups } from "../src/renderer/model/ledList";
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
const APPS = appGroups(FIXTURES.good!).withIcon.length + appGroups(FIXTURES.good!).others.length;
const tab = (name: "상호작용" | "앱 아이콘") =>
  fireEvent.click(screen.getByRole("button", { name: name === "상호작용" ? "상호작용 29" : `앱 아이콘 ${APPS}` }));

it("메뉴에 'LED'가 있고 누르면 LED 화면", async () => {
  renderLed(undefined, "/home");
  const nav = await screen.findByRole("navigation", { name: "화면" });
  fireEvent.click(within(nav).getByRole("button", { name: "LED 설정" }));
  expect(await screen.findByRole("navigation", { name: "LED 목록" })).toBeTruthy();
});

it("장면 '미지정'을 골라 칠하고 저장하면 snapshot led.scenes[6]이 생긴다", async () => {
  const fake = renderLed();
  await pickItem("미지정");
  pickWhite();
  click("1행 1열");
  click("저장");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.scenes[6]).toBeTruthy());
  const pic = (await fake.api.getSnapshot()).led.scenes[6];
  expect(pic.frames[0].px[0]).toBe(1);
});

it("그림 없는 장면은 '바꾸지 않았어요' 안내, 그림이 있으면 올려요 안내와 어둡게 보인다는 안내", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[8] = paint(blankPic(), 0, 0, 1);
  renderLed(snap);
  await pickItem("미지정");
  expect(screen.getByText("바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요")).toBeTruthy();
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
  await pickItem("찾는 중");
  expect(screen.queryByText("바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요")).toBeNull();
  expect(screen.getByText("큐브가 붙으면 올려요")).toBeTruthy();
  expect(screen.getByText("큐브에서는 더 어둡게 보여요")).toBeTruthy();
});

it("'기본으로'면 led.scenes[6]이 사라진다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  const fake = renderLed(snap);
  await pickItem("미지정");
  click("기본으로");
  expect((await fake.api.getSnapshot()).led.scenes[6]).toBeTruthy();
  click("저장");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.scenes[6]).toBeUndefined());
});

it("앱 목록에 지금 창의 앱이 나오고, 앱 그림을 저장하면 led.apps에 들어간다", async () => {
  const fake = renderLed();
  await list();
  tab("앱 아이콘");
  await pickItem("카카오톡");
  expect(screen.getByText("기본 아이콘이 없어 큐브 등록 아이콘이 떠요")).toBeTruthy();
  pickWhite();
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
  tab("앱 아이콘");
  await pickItem("카카오톡");
  expect(screen.getByText(`큐브 ${c.name} 올리기 실패`)).toBeTruthy();
  await pickItem("VS Code");
  expect(screen.getByRole("status").textContent).toBe("기본 아이콘을 쓰고 있어요");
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
  await pickItem("찾는 중");
  expect(screen.getAllByText("패드 펌웨어가 그림을 받지 못해요")).toHaveLength(1);
  tab("앱 아이콘");
  for (const item of ["VS Code", "카카오톡"]) {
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

it("탭을 바꾸면 그 탭의 칸이 보이고 첫 항목을 고른다", async () => {
  renderLed();
  await list();
  expect(screen.queryByRole("button", { name: /^카카오톡, / })).toBeNull();
  tab("앱 아이콘");
  expect(screen.getByRole("button", { name: "카카오톡, 기본 아이콘 없음" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(appGroups(FIXTURES.good!).withIcon[0]);
  expect(screen.queryByRole("button", { name: "모든 큐브에 다시 올리기" })).toBeNull();
  for (const group of (await list()).getAllByRole("region")) {
    const items = within(group).queryAllByRole("button").length;
    expect(within(group).getByRole("heading", { name: `${group.getAttribute("aria-label")} ${items}개` })).toBeTruthy();
  }
  tab("상호작용");
  expect(screen.getByRole("button", { name: "부팅, 기본" }).getAttribute("aria-pressed")).toBe("true");
  const groups = (await list()).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
  expect(groups).toEqual(["연결8개", "움직임7개", "두드림6개", "배터리5개", "그 밖3개"]);
});

it("칸 이름에 상태가 붙고 요약이 바꾼 수를 센다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  snap.led.scenes[25] = paint(blankPic(), 0, 0, 1);
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 25, state: "failed", code: PIC_CODE.cut }];
  renderLed(snap);
  const l = await list();
  expect(l.getByRole("button", { name: "미지정, 바꾼 그림" })).toBeTruthy();
  expect(l.getByRole("button", { name: "흔들기, 큐브에 못 올림" })).toBeTruthy();
  expect(l.getByRole("button", { name: "부팅, 기본" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("29개 중 2개를 바꿨어요.")).toBeTruthy();
});

it("실패 줄의 '다시 올리기'는 모든 큐브에 다시 올리기와 같다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  for (const c of snap.cubes) c.sentScenes = { 6: 1 };
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 6, state: "failed", code: PIC_CODE.cut }];
  const fake = renderLed(snap);
  await pickItem("미지정");
  fireEvent.click(await screen.findByRole("button", { name: "다시 올리기" }));
  await waitFor(async () => {
    const s = await fake.api.getSnapshot();
    expect(s.cubes.every((c) => c.sentScenes === undefined)).toBe(true);
    expect(s.ledSync).toEqual([]);
  });
  expect(screen.queryByRole("button", { name: "다시 올리기" })).toBeNull();
});

it("앞 장 흐리게는 다른 항목으로 옮겨도 켜진 채다", async () => {
  renderLed();
  await pickItem("미지정");
  click("앞 장 흐리게");
  expect(screen.getByRole("button", { name: "앞 장 흐리게" }).getAttribute("aria-pressed")).toBe("true");
  await pickItem("찾는 중");
  expect(screen.getByRole("button", { name: "앞 장 흐리게" }).getAttribute("aria-pressed")).toBe("true");
});

it("머리에 묶음 · 이름 · 배지가 보인다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  renderLed(snap);
  await pickItem("미지정");
  expect(screen.getByText("상호작용 · 연결")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("미지정");
  expect(
    within(screen.getByRole("region", { name: "편집" })).getByText("바꾼 그림", { selector: ".ledBadge" }),
  ).toBeTruthy();
});

it("실패한 칸은 느낌표만, 실패 없는 그림 칸은 점만, 그림 없는 칸은 표시가 없다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[25] = paint(blankPic(), 0, 0, 1);
  snap.led.scenes[8] = paint(blankPic(), 0, 0, 1);
  snap.ledSync = [
    { cubeId: snap.cubes[1].mac4, scene: 25, state: "failed", code: PIC_CODE.cut },
    { cubeId: snap.cubes[1].mac4, scene: 6, state: "failed", code: PIC_CODE.cut },
  ];
  renderLed(snap);
  const l = await list();
  const withPic = l.getByRole("button", { name: "흔들기, 큐브에 못 올림" });
  const without = l.getByRole("button", { name: "미지정, 큐브에 못 올림" });
  const mine = l.getByRole("button", { name: "찾는 중, 바꾼 그림" });
  const plain = l.getByRole("button", { name: "부팅, 기본" });
  expect(withPic.getAttribute("data-state")).toBe("failed");
  expect(withPic.querySelector(".ledDot")).toBeNull();
  expect(withPic.querySelector(".ledBang")).toBeTruthy();
  expect(without.querySelector(".ledDot")).toBeNull();
  expect(without.querySelector(".ledBang")).toBeTruthy();
  expect(mine.querySelector(".ledDot")).toBeTruthy();
  expect(mine.querySelector(".ledBang")).toBeNull();
  expect(plain.querySelector(".ledDot")).toBeNull();
  expect(plain.querySelector(".ledBang")).toBeNull();
});

it("탭 이름에 개수가 붙는다", async () => {
  renderLed();
  await list();
  expect(screen.getByRole("button", { name: "상호작용 29" }).getAttribute("aria-pressed")).toBe("true");
});

it("견본 led에서 바꾼 그림 · 못 올림 칸이 보인다", async () => {
  renderLed(structuredClone(FIXTURES.led!));
  const l = await list();
  expect(l.getByRole("button", { name: "미지정, 바꾼 그림" })).toBeTruthy();
  expect(l.getByRole("button", { name: "흔들기, 큐브에 못 올림" })).toBeTruthy();
});

it("'다시 올리기' 단추는 상태 글(role=status) 밖에 있다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 6, state: "failed", code: PIC_CODE.cut }];
  renderLed(snap);
  await pickItem("미지정");
  const retry = await screen.findByRole("button", { name: "다시 올리기" });
  expect(screen.getByRole("status").contains(retry)).toBe(false);
});

it("상태 줄 종류가 data-kind로 보이고, 실패면 경고 아이콘과 글자 단추 '다시 올리기'", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 6, state: "failed", code: PIC_CODE.cut }];
  renderLed(snap);
  fireEvent.click((await list()).getByRole("button", { name: "미지정, 큐브에 못 올림" }));
  const box = screen.getByRole("status").parentElement!;
  expect(box.getAttribute("data-kind")).toBe("bad");
  expect(box.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  expect(screen.getByRole("button", { name: "다시 올리기" }).classList.contains("btn")).toBe(false);
  expect(screen.getByText("못 올림", { selector: ".ledBadge" })).toBeTruthy();
});

it("견본 led: 장면 6은 ok(확인 아이콘), 장면 8은 busy", async () => {
  renderLed(structuredClone(FIXTURES.led!));
  const l = await list();
  fireEvent.click(l.getByRole("button", { name: "미지정, 바꾼 그림" }));
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("ok");
  fireEvent.click(l.getByRole("button", { name: "찾는 중, 바꾼 그림" }));
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("busy");
});

it("그림이 없는 장면은 data-kind가 plain", async () => {
  renderLed();
  await list();
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("plain");
});

it("머리 동작 줄, 그리기 작업대, 큐브 상태와 타임라인이 한 편집기에 있다", async () => {
  renderLed(structuredClone(FIXTURES.led!));
  await pickItem("미지정");
  const actions = screen.getByRole("heading", { name: "미지정" }).closest(".ledActions");
  expect(actions).toBeTruthy();
  for (const n of ["되돌리기", "다시 하기", "기본으로", "저장"])
    expect(within(actions as HTMLElement).getByRole("button", { name: n })).toBeTruthy();
  const card = screen.getByLabelText("큐브 미리보기");
  expect(within(card).getByRole("status")).toBeTruthy();
  expect(within(card).getByRole("img", { name: "큐브에 보이는 모습" })).toBeTruthy();
  expect(screen.getByRole("toolbar", { name: "그리기 도구" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "팔레트" })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "장" })).getByRole("group", { name: "고른 장" })).toBeTruthy();
});
it("항목을 바꿔도 추가했던 색을 최근에서 다시 쓸 수 있다", async () => {
  renderLed();
  await pickItem("미지정");
  click("칠할 색 고르기");
  click("#AF52DE");
  click("선택");
  await pickItem("찾는 중");
  click("최근 색 #AF52DE 쓰기");
  expect(within(screen.getByRole("group", { name: "고른 색" })).getByText("#AF52DE")).toBeTruthy();
});

it("편집 중 항목 이동은 계속 편집, 저장하고 이동, 저장하지 않고 이동을 구분한다", async () => {
  const fake = renderLed();
  await pickItem("미지정");
  pickWhite();
  click("1행 1열");
  await pickItem("찾는 중");
  click("계속 편집");
  expect(screen.getByText("저장 안 함")).toBeTruthy();
  await pickItem("찾는 중");
  click("저장하고 이동");
  await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("찾는 중"));
  expect((await fake.api.getSnapshot()).led.scenes[6]?.frames[0].px[0]).toBe(1);
  click("이 장 복제");
  tab("앱 아이콘");
  click("저장하지 않고 이동");
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(appGroups(FIXTURES.good!).withIcon[0]);
});

it("저장하고 이동이 실패하면 편집을 보존하고 다시 저장할 수 있다", async () => {
  const fake = renderLed();
  await pickItem("미지정");
  pickWhite();
  click("1행 1열");
  vi.spyOn(fake.api, "setScenePic").mockRejectedValueOnce(new Error("저장 실패"));
  await pickItem("찾는 중");
  click("저장하고 이동");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "미지정" })).toBeTruthy();
  click("저장하고 이동");
  await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("찾는 중"));
  expect((await fake.api.getSnapshot()).led.scenes[6]?.frames[0].px[0]).toBe(1);
});
it("메뉴를 오가면 선택한 항목과 편집 중인 장, 색, 되돌리기가 복원된다", async () => {
  renderLed();
  await pickItem("미지정");
  pickWhite();
  click("이 장 복제");
  click("1행 1열");
  click("홈");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.keyDown(window, { key: "z", ctrlKey: true, metaKey: true });
  click("LED 설정");
  expect(screen.getByRole("heading", { name: "미지정" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "2장, 0.1초" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("#FFFFFF")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "1행 1열" }).style.background).toBeTruthy();
  await pickItem("찾는 중");
  click("계속 편집");
  click("되돌리기");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "1행 1열" }).style.background).toBe("");
});
it("일반 저장 실패는 되돌리기와 그림을 보존하고 재시도한다", async () => {
  const fake = renderLed();
  await pickItem("미지정");
  pickWhite();
  click("1행 1열");
  vi.spyOn(fake.api, "setScenePic").mockRejectedValueOnce(new Error("저장 실패"));
  click("저장");
  expect((await screen.findByRole("alert")).textContent).toContain("다시");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "되돌리기" }).disabled).toBe(false);
  click("저장");
  await waitFor(async () => expect((await fake.api.getSnapshot()).led.scenes[6]?.frames[0].px[0]).toBe(1));
  expect(screen.queryByRole("alert")).toBeNull();
});
