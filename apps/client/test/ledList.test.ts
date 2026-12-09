import { ledCatalog } from "../src/renderer/model/ledCatalog";
import { scenePreview } from "../src/renderer/model/scenePreview";
import { SCENES, APP_ICONS, ALL_SCENES, APP_ICON_KEY, LIVE_SCENE, PIC_CODE, type Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { blankPic, paint } from "../src/renderer/model/picEdit";
import { appKeys, defaultAppPic, itemState, padText, statusLine, syncText } from "../src/renderer/model/ledList";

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

it("직접 저장한 미등록 앱도 기타 앱에서 찾을 수 있다", () => {
  const s = base();
  s.led.apps = { Arc: blankPic() };
  expect(ledCatalog("app", appKeys(s), "arc", "기타 앱").results[0].items[0].name).toBe("Arc");
});

it("기본 앱은 원래 배색을 쓰고 추가 앱은 OS에서 받은 8×8 그림을 쓴다", () => {
  const s = base();
  const os = paint(blankPic(), 0, 9, 1);
  s.windows = [{ ...s.windows[0], app: "추가 앱", icon: os }];
  expect(defaultAppPic("VS Code", s)?.palette).toEqual(["#2F80ED", "#1B5FB5"]);
  expect(defaultAppPic("추가 앱", s)).toEqual(os);
  expect(defaultAppPic("미확인 앱", s)).toBeNull();
  expect(appKeys(s)).toContain("추가 앱");
  expect(itemState(s, { kind: "app", app: "추가 앱" })).toBe("default");
});

it("itemState: 실패가 그림보다 앞서고, 앱은 도안 없음을 따로 본다", () => {
  const s = base();
  const [a] = s.cubes;
  const pic = blankPic();
  s.led.scenes = { 6: pic };
  const scene = (n: number) => itemState(s, { kind: "scene", scene: n });
  const app = (n: string) => itemState(s, { kind: "app", app: n });
  expect(scene(6)).toBe("mine");
  expect(scene(1)).toBe("default");
  expect(app("VS Code")).toBe("default");
  expect(app("미확인 앱")).toBe("noIcon");
  s.led.apps = { 카카오톡: pic };
  expect(app("카카오톡")).toBe("mine");
  s.ledSync = [{ cubeId: a.mac4, scene: 6, state: "failed", code: PIC_CODE.storeFail }];
  expect(scene(6)).toBe("failed");
  s.ledSync = [{ cubeId: a.mac4, scene: 6, state: "failed", code: PIC_CODE.unsupported }];
  expect(scene(6)).toBe("mine");
});

it("statusLine 우선순위: 패드 미지원 > 실패 > 올리는 중 > 올렸어요 · 붙으면 > 기본 문구", () => {
  const s = base();
  const [a, b] = s.cubes; // A ↔ VS Code, 카카오톡은 C
  const scene6 = { kind: "scene", scene: 6 } as const;
  const vs = { kind: "app", app: "VS Code" } as const;
  const kakao = { kind: "app", app: "카카오톡" } as const;
  const pad = { text: "패드 펌웨어가 그림을 받지 못해요", tone: "bad", retry: false };
  s.led.scenes = { 6: blankPic() };

  s.ledSync = [{ cubeId: a.mac4, scene: 6, state: "failed", code: PIC_CODE.unsupported }];
  expect(statusLine(s, scene6)).toEqual(pad);
  s.ledSync = [
    { cubeId: a.mac4, scene: 6, state: "failed", code: PIC_CODE.unsupported },
    { cubeId: b.mac4, scene: 6, state: "failed", code: PIC_CODE.storeFail },
  ];
  expect(statusLine(s, scene6)).toEqual(pad);
  s.ledSync = [
    { cubeId: b.mac4, scene: 6, state: "failed", code: PIC_CODE.storeFail },
    { cubeId: a.mac4, scene: 6, state: "sending" },
  ];
  expect(statusLine(s, scene6)).toEqual({ text: `큐브 ${b.name} 올리기 실패`, tone: "bad", retry: true });
  s.ledSync = [
    { cubeId: a.mac4, scene: 6, state: "sending" },
    { cubeId: b.mac4, scene: 6, state: "ok" },
  ];
  expect(statusLine(s, scene6)).toEqual({ text: "큐브 1개에 올리는 중", tone: "busy", retry: false });
  s.ledSync = [{ cubeId: a.mac4, scene: ALL_SCENES, state: "failed", code: PIC_CODE.timeout }];
  expect(itemState(s, scene6)).toBe("failed");
  expect(itemState(s, vs)).not.toBe("failed");
  s.ledSync = [
    { cubeId: a.mac4, scene: 6, state: "ok" },
    { cubeId: b.mac4, scene: 6, state: "ok" },
  ];
  expect(statusLine(s, scene6)).toEqual({ text: "큐브 A, B에 올렸어요", tone: "ok", retry: false });
  s.ledSync = [];
  expect(statusLine(s, scene6)).toEqual({ text: "큐브가 붙으면 올려요", tone: "plain", retry: false });
  expect(statusLine(s, { kind: "scene", scene: 7 }).text).toBe("바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요");
  expect(statusLine(s, vs).text).toBe("기본 아이콘을 쓰고 있어요");
  expect(statusLine(s, kakao).text).toBe("기본 아이콘을 쓰고 있어요");
  expect(statusLine(s, { kind: "app", app: "미확인 앱" }).text).toBe("기본 아이콘이 없어 큐브 등록 아이콘이 떠요");
});

it("서버에서 추가한 앱과 사이트는 기본 목록에 나오고 현재 큐브에 표시하는 그림만 전송 상태를 받는다", () => {
  const s = base();
  s.appIconCatalog = { "서버 앱": blankPic() };
  expect(appKeys(s)).toContain("서버 앱");
  expect(defaultAppPic("서버 앱", s)).toBe(s.appIconCatalog["서버 앱"]);
  const c = s.cubes[0];
  const w = s.windows.find((row) => row.id === c.window)!;
  w.app = "Chrome";
  w.site = "YouTube";
  s.led.apps = { Chrome: paint(blankPic(), 0, 0, 1), YouTube: paint(blankPic(), 0, 1, 1) };
  s.ledSync = [{ cubeId: c.mac4, scene: LIVE_SCENE, state: "sending" }];
  expect(syncText(s, { kind: "app", app: "YouTube" })).toBeNull();
  expect(syncText(s, { kind: "app", app: "Chrome" })).toBe("큐브 1개에 올리는 중");
});

it("공유 카탈로그의 앱 51개가 용도별로 한 번씩 나오고 미분류 앱도 찾을 수 있다", () => {
  const names = Object.keys(APP_ICONS);
  const { results } = ledCatalog("app", [...names, "나의 앱"], "", "");
  const known = results.filter((g) => g.group !== "기타 앱").flatMap((g) => g.items.map((i) => i.name));
  expect(known.sort()).toEqual(names.sort());
  expect(known).toHaveLength(51);
  expect(ledCatalog("app", ["나의 앱"], "나의", "기타 앱").results[0].items[0].name).toBe("나의 앱");
});

it("기본 표정 29개가 켜진 대표 프레임을 가지고 부팅의 픽셀과 잠의 긴 페이드 시간을 보존한다", () => {
  for (const { scene } of SCENES) {
    const preview = scenePreview(scene)!;
    expect(preview.thumbnail.frames[0].px).toHaveLength(64);
    expect(preview.thumbnail.frames[0].px.some(Boolean)).toBe(true);
  }
  const boot = scenePreview(1)!.animation;
  expect(boot.frames.map((f) => f.ms)).toEqual([210, 340]);
  expect(boot.palette[boot.frames[0].px[26] - 1]).toBe("#ffffff");
  expect(boot.palette[boot.frames[0].px[34] - 1]).toBe("#ffc395");
  const sleep = scenePreview(22)!.animation;
  expect(sleep.frames).toHaveLength(257);
  expect(sleep.frames.at(-1)!.px.every((v) => v === 0)).toBe(true);
});

it("마지막 미등록 앱이 닫혀도 고른 기타 앱 필터가 모든 용도로 바뀌어 보이지 않는다", () => {
  const { groups, results } = ledCatalog("app", ["Chrome"], "", "기타 앱");
  expect(groups).toContain("기타 앱");
  expect(results).toEqual([]);
});
