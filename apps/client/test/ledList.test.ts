import { ALL_SCENES, APP_ICON_KEY, LIVE_SCENE, PIC_CODE, type Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { blankPic } from "../src/renderer/model/picEdit";
import { appKeys, padText, syncText } from "../src/renderer/model/ledList";

const base = (): Snapshot => structuredClone(FIXTURES.good!);

it("appKeys는 기본 아이콘 앱 · 지금 창의 앱 · 그림 있는 앱을 중복 없이 가나다순으로 합친다", () => {
  const s = base();
  s.windows = [{ ...s.windows[0], app: "내 앱" }];
  s.led.apps = { 새앱: blankPic(), "내 앱": blankPic() };
  const keys = appKeys(s);
  expect(new Set(keys).size).toBe(keys.length);
  for (const k of [...Object.keys(APP_ICON_KEY), "내 앱", "새앱"]) expect(keys).toContain(k);
  expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b, "ko")));
});

it("syncText: 고른 장면의 올리는 중 · 실패 · 모두 ok(101은 padText가 알린다)", () => {
  const s = base();
  const [a, b, c] = s.cubes;
  s.ledSync = [
    { cubeId: a.mac4, scene: 6, state: "sending" },
    { cubeId: b.mac4, scene: 6, state: "sending" },
    { cubeId: c.mac4, scene: 7, state: "failed", code: PIC_CODE.cut },
    { cubeId: a.mac4, scene: 8, state: "failed", code: PIC_CODE.unsupported },
    { cubeId: a.mac4, scene: 9, state: "ok" },
  ];
  const scene = (n: number) => syncText(s, { kind: "scene", scene: n });
  expect(scene(6)).toBe("큐브 2개에 올리는 중");
  expect(scene(7)).toBe(`큐브 ${c.name} 올리기 실패`);
  expect(scene(8)).toBeNull();
  expect(scene(9)).toBeNull();
  expect(scene(10)).toBeNull();
  expect(padText(s)).toBe("패드 펌웨어가 그림을 받지 못해요");
});

it("syncText 프리셋: 그 프리셋을 지금 세팅으로 둔 AI 모드 큐브의 장면 0 줄만 본다", () => {
  const s = base();
  const [a, b, , , , f] = s.cubes; // a: 창 모드(세팅 u3), b: AI 모드(지금 u1, 둘째 u3), f: AI 모드(u1)
  s.ledSync = [
    { cubeId: b.mac4, scene: LIVE_SCENE, state: "failed", code: PIC_CODE.storeFail },
    { cubeId: a.mac4, scene: LIVE_SCENE, state: "failed", code: PIC_CODE.storeFail },
    { cubeId: f.mac4, scene: 9, state: "failed", code: PIC_CODE.storeFail },
  ];
  expect(syncText(s, { kind: "preset", usage: "u1" })).toBe(`큐브 ${b.name} 올리기 실패`);
  expect(syncText(s, { kind: "preset", usage: "u3" })).toBeNull();
});

it("전부 지우기(255)가 실패한 큐브는 모든 장면에서 실패로 보인다(그 뒤 장면을 올리지 않으므로)", () => {
  const s = base();
  const [a, b] = s.cubes;
  s.ledSync = [
    { cubeId: a.mac4, scene: ALL_SCENES, state: "failed", code: PIC_CODE.timeout },
    { cubeId: b.mac4, scene: 9, state: "ok" },
  ];
  expect(syncText(s, { kind: "scene", scene: 9 })).toBe(`큐브 ${a.name} 올리기 실패`);
  expect(syncText(s, { kind: "scene", scene: 30 })).toBe(`큐브 ${a.name} 올리기 실패`);
  expect(padText(s)).toBeNull();
});

it("그림을 받지 못하는 패드(core가 남기는 줄: 전부 지우기 · 장면 0이 101)는 padText 한 줄로만 알린다", () => {
  const s = base();
  const [a] = s.cubes;
  s.ledSync = [
    { cubeId: a.mac4, scene: ALL_SCENES, state: "failed", code: PIC_CODE.unsupported },
    { cubeId: a.mac4, scene: LIVE_SCENE, state: "failed", code: PIC_CODE.unsupported },
  ];
  expect(padText(s)).toBe("패드 펌웨어가 그림을 받지 못해요");
  expect(syncText(s, { kind: "scene", scene: 9 })).toBeNull();
  expect(syncText(s, { kind: "app", app: "VS Code" })).toBeNull();
});

it("앱 항목은 지금 그 앱 창을 맡은 창 모드 큐브의 장면 0 줄을 본다", () => {
  const s = base();
  const [a, , c] = s.cubes; // A ↔ VS Code(w1), C ↔ 카카오톡(w3)
  s.ledSync = [
    { cubeId: a.mac4, scene: LIVE_SCENE, state: "sending" },
    { cubeId: c.mac4, scene: LIVE_SCENE, state: "failed", code: PIC_CODE.storeFail },
  ];
  expect(syncText(s, { kind: "app", app: "VS Code" })).toBe("큐브 1개에 올리는 중");
  expect(syncText(s, { kind: "app", app: "카카오톡" })).toBe(`큐브 ${c.name} 올리기 실패`);
  expect(syncText(s, { kind: "app", app: "메모장" })).toBeNull();
  // 장면 0 줄은 캐릭터 장면 항목에 보이지 않는다
  expect(syncText(s, { kind: "scene", scene: 6 })).toBeNull();
});
