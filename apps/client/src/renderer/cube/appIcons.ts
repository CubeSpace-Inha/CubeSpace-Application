import { APP_ICONS, appIconPic } from "@cubespace/protocol";
import { picPixels, type Pixels } from "./led";

export { APP_ICONS };
type Glyph = { palette: readonly string[]; rows: string };

// 큐브 LED가 상태를 보여줄 때
export const ST_ICONS: Record<string, Glyph> = {
  "연결 끊김": {
    palette: ["#F0605D", "#5A6672"],
    rows: "1.1..... .1...... 1.1...22 ......22 ...22.22 ...22.22 22.22.22 22.22.22",
  },
  "배터리 10% 미만": {
    palette: ["#8A96A3", "#E5484D"],
    rows: "........ 1111111. 12....1. 12....11 12....11 12....1. 1111111. ........",
  },
  "배터리 25% 미만": {
    palette: ["#8A96A3", "#F5A524"],
    rows: "........ 1111111. 122...1. 122...11 122...11 122...1. 1111111. ........",
  },
  "창 없음": {
    palette: ["#9AA5B1", "#D5DCE3"],
    rows: "..2111.. .21..11. .....11. ....11.. ...11... ...11... ........ ...11...",
  },
  "창 켜짐": {
    palette: ["#C9D1D9", "#F4F7FA"],
    rows: "..2211.. .2....1. 2..11..1 2.1111.1 1.1111.1 1..11..1 .1....1. ..1111..",
  },
  "창 꺼짐": { palette: ["#6B7885"], rows: "...11... .1.11.1. 1..11..1 1..11..1 1......1 1......1 .1....1. ..1111.." },
};

export function glyphPixels(g: Glyph): Pixels {
  return g.rows
    .replace(/ /g, "")
    .split("")
    .map((ch) => (ch === "." ? null : (g.palette[Number(ch) - 1] ?? null)));
}

// 아이콘 없는 프로그램은 "창 켜짐"(◎)
export function appPixels(name: string): Pixels {
  const pic = appIconPic(name);
  return pic ? picPixels(pic) : glyphPixels(ST_ICONS["창 켜짐"]);
}
