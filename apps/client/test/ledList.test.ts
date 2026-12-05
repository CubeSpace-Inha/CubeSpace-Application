import { APP_ICON_KEY, PIC_CODE, type Snapshot } from "@cubespace/protocol";
import { expect, it } from "vitest";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import { blankPic } from "../src/renderer/model/picEdit";
import { appKeys, syncText } from "../src/renderer/model/ledList";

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

it("syncText: 올리는 중 · 실패 · 펌웨어 미지원 · 모두 ok", () => {
  const s = base();
  const [a, b, c] = s.cubes;
  s.ledSync = [
    { cubeId: a.mac4, scene: 6, state: "sending" },
    { cubeId: b.mac4, scene: 6, state: "sending" },
    { cubeId: c.mac4, scene: 7, state: "failed", code: PIC_CODE.cut },
    { cubeId: a.mac4, scene: 8, state: "failed", code: PIC_CODE.unsupported },
    { cubeId: a.mac4, scene: 9, state: "ok" },
  ];
  expect(syncText(s, 6)).toBe("큐브 2개에 올리는 중");
  expect(syncText(s, 7)).toBe(`큐브 ${c.name} 올리기 실패`);
  expect(syncText(s, 8)).toBe("패드 펌웨어가 그림을 받지 못해요");
  expect(syncText(s, 9)).toBeNull();
  expect(syncText(s, 10)).toBeNull();
});
