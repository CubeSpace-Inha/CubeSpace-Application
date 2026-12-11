import icons from "../../../docs/LED아이콘_8x8_RGB.json";
import { checkPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import {
  adjustFrame,
  fitFrame,
  removeBackground,
  type FrameAdjust,
  convertFrames,
  DEFAULT_PREFS,
  importNote,
  replaceWithConverted,
  sortImageFiles,
  type ImageFrame,
} from "../src/renderer/model/imageToPic";
import { addColor, addFrame, blankPic, paint, setFrameMs } from "../src/renderer/model/picEdit";

// 앱처럼 지금 그림과 상관없이 빈 그림에서 시작한 것으로 바꾼 뒤 지금 그림을 통째로 바꾼다
function applyImages(p: ReturnType<typeof blankPic>, frames: ImageFrame[]) {
  const c = convertFrames(frames, { ...DEFAULT_PREFS, removeBg: false }, {}, { ...blankPic(), loop: p.loop });
  return replaceWithConverted(
    p,
    c,
    frames.map((f) => f.ms),
    frames.length - c.px.length,
  );
}
function imageToPic(frames: ImageFrame[], loop: boolean) {
  return applyImages({ ...blankPic(), loop }, frames).pic;
}

type Px = [number, number, number, number];

function img(w: number, h: number, at: (x: number, y: number) => Px, ms = 100): ImageFrame {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set(at(x, y), (y * w + x) * 4);
  return { rgba, width: w, height: h, ms };
}

it("16 × 16 두 색 체크무늬는 8 × 8 두 색 그림", () => {
  const f = img(16, 16, (x, y) => (((x >> 1) + (y >> 1)) % 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const p = imageToPic([f], true);
  expect([...p.palette].sort()).toEqual(["#0000FF", "#FF0000"]);
  const px = p.frames[0].px;
  expect(new Set(px).size).toBe(2);
  expect(px[0]).not.toBe(px[1]);
  expect(px[0]).toBe(px[9]);
  expect(checkPic(p)).toBe(true);
});

it("장이 없으면(빈 디코드 결과) 꺼진 한 장짜리 올바른 그림", () => {
  const p = imageToPic([], false);
  expect(checkPic(p)).toBe(true);
  expect(p.loop).toBe(false);
  expect(p.frames).toHaveLength(1);
  expect(p.frames[0].px.every((v) => v === 0)).toBe(true);
});

it("투명한 칸은 꺼짐", () => {
  const f = img(8, 8, (x) => (x < 4 ? [0, 255, 0, 255] : [0, 0, 0, 0]));
  const p = imageToPic([f], true);
  expect(p.frames[0].px.slice(0, 8)).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
});

it("20색 이미지는 15색 이하로 줄인다", () => {
  const f = img(20, 8, (x) => [x * 12, 255 - x * 12, (x * 37) % 256, 255]);
  const p = imageToPic([f], true);
  expect(p.palette.length).toBeLessThanOrEqual(15);
  expect(p.palette.length).toBeGreaterThan(1);
  expect(checkPic(p)).toBe(true);
});

it("정사각형이 아니어도 8 × 8로 나온다", () => {
  for (const [w, h] of [
    [30, 10],
    [5, 50],
    [3, 3],
  ]) {
    const p = imageToPic([img(w, h, () => [10, 20, 30, 255])], false);
    expect(p.frames[0].px).toHaveLength(64);
    expect(p.loop).toBe(false);
    expect(checkPic(p)).toBe(true);
  }
});

it("17장이면 앞 16장, 장 시간 0은 100 ms", () => {
  const frames = Array.from({ length: 17 }, (_, i) => img(8, 8, () => [i, 0, 0, 255], i === 0 ? 0 : 40));
  const p = imageToPic(frames, true);
  expect(p.frames).toHaveLength(16);
  expect(p.frames[0].ms).toBe(100);
  expect(p.frames[1].ms).toBe(40);
});

it("모두 투명해도 결과는 checkPic을 지난다", () => {
  expect(checkPic(imageToPic([img(8, 8, () => [0, 0, 0, 0])], true))).toBe(true);
});

it("아주 어두운 칸은 불투명해도 꺼짐", () => {
  const p = imageToPic([img(8, 8, () => [1, 1, 1, 255])], true);
  expect(p.frames[0].px.every((v) => v === 0)).toBe(true);
  expect(checkPic(p)).toBe(true);
  // 어둡지만 보이는 색은 켠다
  const q = imageToPic([img(8, 8, (x) => (x < 4 ? [16, 16, 16, 255] : [0, 0, 40, 255]))], true);
  expect(q.frames[0].px.slice(0, 8)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
});

it.each(
  Object.entries(icons.patterns).flatMap(([name, rows]) =>
    [
      [64, 7.5, 2, 0],
      [64, 8, 0, 1],
      [256, 30, 8, 0],
    ].map(([side, scale, off, gap]) => ({ name, rows, side, scale, off, gap })),
  ),
)("$name 아이콘 $side px · 틈 $gap 의 팔레트와 64칸을 복원한다", ({ rows, side, scale, off, gap }) => {
  const palette: Record<string, number[]> = icons.palette;
  const f = img(side, side, (x, y) => {
    const fx = (x - off) / scale,
      fy = (y - off) / scale;
    const cx = Math.floor(fx),
      cy = Math.floor(fy);
    const ch = fx - cx >= gap / scale && fy - cy >= gap / scale ? rows[cy]?.[cx] : undefined;
    return [...palette[ch ?? "."], 255] as Px;
  });
  const p = imageToPic([f], true);
  const expected = rows
    .join("")
    .split("")
    .map((ch) =>
      ch === "."
        ? null
        : "#" +
          palette[ch]
            .map((v) => v.toString(16).padStart(2, "0"))
            .join("")
            .toUpperCase(),
    );
  expect(new Set(p.palette)).toEqual(new Set(expected.filter(Boolean)));
  expect(p.frames[0].px.map((v) => p.palette[v - 1] ?? null)).toEqual(expected);
});

it("보이는 픽셀이 더 많으면 색이 여러 무리로 흩어져도 켠다", () => {
  // 칸마다 투명 2열 + 서로 다른 회색 6열
  const f = img(64, 64, (x) =>
    x % 8 < 2 ? [0, 0, 0, 0] : [16 + 32 * (x % 8), 16 + 32 * (x % 8), 16 + 32 * (x % 8), 255],
  );
  expect(imageToPic([f], true).frames[0].px.every((v) => v > 0)).toBe(true);
});

it("반투명 픽셀은 알파만큼 세고, 투명과 보이는 픽셀이 반반이면 켠다", () => {
  const half = img(64, 64, (x) => (x % 8 < 5 ? [255, 255, 255, 127] : [255, 255, 255, 255]));
  expect(imageToPic([half], true).frames[0].px.every((v) => v > 0)).toBe(true);
  const even = imageToPic([img(64, 64, (x) => (x % 8 < 4 ? [0, 0, 0, 0] : [255, 0, 0, 255]))], true);
  expect(even.palette).toEqual(["#FF0000"]);
  expect(even.frames[0].px.every((v) => v === 1)).toBe(true);
});

const solid = (c: Px, ms = 0) => img(8, 8, () => c, ms);
const RED: Px = [255, 0, 0, 255],
  BLUE: Px = [0, 0, 255, 255],
  GREEN: Px = [0, 255, 0, 255];

it("빈 그림이면 넣은 장으로 바꾸고 반복은 지킨다", () => {
  const r = applyImages({ ...blankPic(), loop: false }, [solid(RED), solid(BLUE)]);
  expect(r).toMatchObject({ first: 0, added: 2, cut: 0 });
  expect(r.pic.frames).toHaveLength(2);
  expect(r.pic.loop).toBe(false);
  expect(r.pic.frames[0].ms).toBe(100);
});

it("그림이 있으면 지우고 이미지로 만든 장 · 색만 남기고 반복은 지킨다", () => {
  const base = { ...paint(addColor(blankPic(), "#00FF00"), 0, 0, 2), loop: false }; // 팔레트 [#FFFFFF, #00FF00]
  const r = applyImages(base, [solid(RED)]);
  expect(r).toMatchObject({ first: 0, added: 1, cut: 0 });
  expect(r.pic.frames).toHaveLength(1);
  expect(r.pic.palette).toEqual(["#FF0000"]);
  expect(r.pic.palette[r.pic.frames[0].px[0] - 1]).toBe("#FF0000");
  expect(r.pic.loop).toBe(false);
});

it("정지 이미지는 100 ms, GIF 장은 제 시간(지금 그림의 장 시간은 이어받지 않는다)", () => {
  const base = setFrameMs(paint(blankPic(), 0, 0, 1), 0, 400);
  const r = applyImages(base, [solid(RED), solid(BLUE, 70)]);
  expect(r.pic.frames.map((f) => f.ms)).toEqual([100, 70]);
});

it("지금 팔레트가 15색이어도 이미지 색으로 새로 만든다", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 13; i++) base = addColor(base, "#101010");
  base = addColor(base, "#F00000"); // 15색
  const r = applyImages(base, [solid(RED)]);
  expect(r.pic.palette).toEqual(["#FF0000"]);
  expect(r.pic.palette[r.pic.frames[0].px[0] - 1]).toBe("#FF0000");
});

it("지금 그림이 15장이어도 이미지는 16장까지 모두 들어간다", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 14; i++) base = addFrame(base); // 15장
  const r = applyImages(base, [solid(RED), solid(BLUE), solid(GREEN)]);
  expect(r).toMatchObject({ first: 0, added: 3, cut: 0 });
  expect(r.pic.frames).toHaveLength(3);
});

it("sortImageFiles는 이미지가 아닌 파일을 빼고 숫자를 크기대로 센다", () => {
  const f = (name: string, type = "image/png") => ({ name, type });
  expect(
    sortImageFiles([f("10.png"), f("memo.txt", "text/plain"), f("2.png"), f("1.gif", "image/gif")]).map((x) => x.name),
  ).toEqual(["1.gif", "2.png", "10.png"]);
});

it("sortImageFiles는 PNG · GIF · JPG · WebP이고 10 MB 이하인 파일만 받는다", () => {
  const f = (name: string, type: string, size = 1) => ({ name, type, size });
  expect(
    sortImageFiles([
      f("a.png", "image/png"),
      f("b.jpg", "image/jpeg"),
      f("c.webp", "image/webp"),
      f("d.gif", "image/gif"),
      f("e.svg", "image/svg+xml"),
      f("f.bmp", "image/bmp"),
      f("g.heic", "image/heic"),
      f("big.gif", "image/gif", 10 * 1024 * 1024 + 1),
    ]).map((x) => x.name),
  ).toEqual(["a.png", "b.jpg", "c.webp", "d.gif"]);
});

it("importNote: 바꾼 장 수 · 뺀 장 · 못 읽은 파일", () => {
  const pic = blankPic();
  expect(importNote({ pic, first: 0, added: 3, cut: 0 }, 0)).toBe("이미지 3장으로 그림을 바꿨어요.");
  expect(importNote({ pic, first: 0, added: 1, cut: 2 }, 1)).toBe(
    "이미지 1장으로 그림을 바꿨어요. 16장까지라 2장은 뺐어요. 1장은 읽지 못했어요.",
  );
  expect(importNote({ pic, first: 15, added: 0, cut: 2 }, 0)).toBe("장은 16장까지라 더 넣지 못했어요.");
});

it("여러 번 넣어도 마지막 이미지의 색만 남는다", () => {
  let p = paint(blankPic(), 0, 0, 1);
  p = applyImages(p, [solid(RED), solid(BLUE)]).pic;
  expect(p.palette).toEqual(["#FF0000", "#0000FF"]);
  const r = applyImages(p, [solid(GREEN)]);
  expect(r.pic.frames).toHaveLength(1);
  expect(r.pic.palette).toEqual(["#00FF00"]);
});

it("배경 지우기: 모서리와 이어진 비슷한 색만 투명, 떨어진 같은 색은 남는다", () => {
  // 흰 바탕 64 × 64, 가운데 빨간 사각형(16~47), 그 안 가운데 흰 점(30~33)
  const f = img(64, 64, (x, y) => {
    const inRed = x >= 16 && x < 48 && y >= 16 && y < 48;
    const inDot = x >= 30 && x < 34 && y >= 30 && y < 34;
    return inRed && !inDot ? [255, 0, 0, 255] : [250, 250, 250, 255];
  });
  const out = removeBackground(f);
  const a = (x: number, y: number) => out.rgba[(y * 64 + x) * 4 + 3];
  expect(a(0, 0)).toBe(0);
  expect(a(20, 20)).toBe(255);
  expect(a(31, 31)).toBe(255); // 모서리와 이어지지 않은 흰 점
  expect(f.rgba[3]).toBe(255); // 입력은 그대로
});

it("배경 지우기: 투명 모서리를 지나 그 안쪽 바탕도 지운다", () => {
  const f = img(64, 64, (x, y) =>
    x < 4 || y < 4 ? [0, 0, 0, 0] : x >= 24 && x < 40 && y >= 24 && y < 40 ? [0, 0, 255, 255] : [240, 240, 240, 255],
  );
  const out = removeBackground(f);
  expect(out.rgba[(10 * 64 + 10) * 4 + 3]).toBe(0);
  expect(out.rgba[(30 * 64 + 30) * 4 + 3]).toBe(255);
});

it("배경 지우기: 모두 지워지는 단색 이미지는 그대로 둔다", () => {
  const f = img(8, 8, () => [255, 0, 0, 255]);
  expect(removeBackground(f).rgba[3]).toBe(255);
});

it("fitFrame: 가로로 긴 원본은 위아래가 투명하고, 확대 · 위치가 적용된다", () => {
  const wide = img(128, 64, (x) => (x < 64 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const base = fitFrame(wide, { zoom: 100, x: 0, y: 0 });
  expect([base.width, base.height]).toEqual([64, 64]);
  expect(base.rgba[(0 * 64 + 10) * 4 + 3]).toBe(0); // 맨 위 줄은 비어 있다
  expect([...base.rgba.slice((32 * 64 + 10) * 4, (32 * 64 + 10) * 4 + 4)]).toEqual([255, 0, 0, 255]);
  const zoomed = fitFrame(wide, { zoom: 200, x: 0, y: 0 });
  expect(zoomed.rgba[(0 * 64 + 10) * 4 + 3]).toBe(255); // 두 배면 위까지 찬다
  const moved = fitFrame(wide, { zoom: 100, x: 0.5, y: 0 });
  expect(moved.rgba[(32 * 64 + 10) * 4 + 3]).toBe(0); // 오른쪽으로 32px 밀려 왼쪽이 빈다
});

it("adjustFrame: 0이면 그대로, 밝기 · 대비 · 채도가 시안 필터 식을 따른다", () => {
  const f = img(1, 1, () => [100, 150, 200, 255]);
  const px = (a: Partial<FrameAdjust>) => [
    ...adjustFrame(f, { bright: 0, contrast: 0, sat: 0, ...a }).rgba.slice(0, 3),
  ];
  expect(px({})).toEqual([100, 150, 200]);
  expect(px({ bright: 50 })).toEqual([200, 255, 255]);
  expect(px({ contrast: -50 })).toEqual([128, 128, 128]);
  expect(px({ sat: -50 })).toEqual(Array(3).fill(Math.round(0.299 * 100 + 0.587 * 150 + 0.114 * 200)));
});

const gradientIcon = () =>
  // 64 × 64, 둘레 4px 투명, 대각선 5색 그라데이션(#6a4fd0 → #a23aa8 → #e0457a → #f7984f → #f9c55e), 가운데 반지름 12 흰 원
  img(64, 64, (x, y) => {
    if (Math.min(x, y, 63 - x, 63 - y) < 4) return [0, 0, 0, 0];
    if (Math.hypot(x - 31.5, y - 31.5) <= 12) return [255, 255, 255, 255];
    const stops = [
      [106, 79, 208],
      [162, 58, 168],
      [224, 69, 122],
      [247, 152, 79],
      [249, 197, 94],
    ];
    const t = ((x + y) * 4) / 126,
      n = Math.floor(t);
    return [...stops[n].map((v, i) => Math.round(v + (stops[n + 1][i] - v) * (t - n))), 255] as Px;
  });

it("자동 색 수: 그라데이션 아이콘은 4~6색이고 가운데 흰 원이 흰색으로 남는다", () => {
  const c = convertFrames([gradientIcon()], { ...DEFAULT_PREFS, removeBg: false }, {}, blankPic());
  expect(c.palette.length).toBeGreaterThanOrEqual(4);
  expect(c.palette.length).toBeLessThanOrEqual(6);
  const white = c.px[0][3 * 8 + 3];
  expect(c.palette[white - 1]).toMatch(/^#F[0-9A-F]F[0-9A-F]F[0-9A-F]$/);
  expect([c.px[0][3 * 8 + 4], c.px[0][4 * 8 + 3], c.px[0][4 * 8 + 4]]).toEqual([white, white, white]);
  expect(c.auto).toBe(c.palette.length);
});

it("색 수를 고르면 그 수, 끼울 때는 남은 자리까지만", () => {
  const g = [gradientIcon()];
  expect(convertFrames(g, { ...DEFAULT_PREFS, count: 3 }, {}, blankPic()).palette).toHaveLength(3);
  const base = {
    ...blankPic(),
    palette: Array.from({ length: 13 }, (_, i) => `#0000${(i + 16).toString(16)}`.toUpperCase()),
  };
  const based = paint(base, 0, 0, 1);
  const c = convertFrames(g, { ...DEFAULT_PREFS, count: 5 }, {}, based);
  expect(c.added).toBeLessThanOrEqual(2);
  expect(c.palette.slice(0, 13)).toEqual(based.palette);
});

it("지금 색만: 새 색 없이 지금 팔레트 중 가까운 색으로", () => {
  const base = paint({ ...blankPic(), palette: ["#FFFFFF", "#FF0000"] }, 0, 0, 1);
  const c = convertFrames(
    [img(64, 64, () => [250, 10, 10, 255])],
    { ...DEFAULT_PREFS, keepColors: true, removeBg: false },
    {},
    base,
  );
  expect(c.palette).toEqual(["#FFFFFF", "#FF0000"]);
  expect(c.added).toBe(0);
  expect(c.px[0].every((v) => v === 2)).toBe(true);
});

it("남은 색 자리가 0이면 색 수와 상관없이 지금 색으로만", () => {
  const full = paint(
    {
      ...blankPic(),
      palette: Array.from({ length: 15 }, (_, i) =>
        i === 0 ? "#FF0000" : `#00${(i * 16).toString(16).padStart(2, "0")}00`.toUpperCase(),
      ),
    },
    0,
    0,
    1,
  );
  const c = convertFrames(
    [img(64, 64, () => [0, 0, 255, 255])],
    { ...DEFAULT_PREFS, count: 4, removeBg: false },
    {},
    full,
  );
  expect(c.palette).toEqual(full.palette);
  expect(c.added).toBe(0);
});

it("장마다 고친 값은 그 장에만 적용된다", () => {
  const red = img(64, 64, () => [200, 0, 0, 255]);
  const c = convertFrames([red, red], { ...DEFAULT_PREFS, removeBg: false }, { 1: { bright: -25 } }, blankPic());
  expect(c.px[0][0]).not.toBe(0);
  expect(c.palette[c.px[0][0] - 1]).not.toBe(c.palette[c.px[1][0] - 1]);
});

it("넣으면 칠해 둔 칸과 색이 모두 사라지고 이미지로 만든 것만 남는다", () => {
  const p = paint(paint({ ...blankPic(), palette: ["#FFFFFF", "#00FF00"] }, 0, 5, 2), 0, 6, 1);
  const c = convertFrames([gradientIcon()], DEFAULT_PREFS, {}, { ...blankPic(), loop: p.loop });
  const r = replaceWithConverted(p, c, [0], 0);
  expect(r.pic.frames).toHaveLength(c.px.length);
  expect(r.pic.frames[0].px).toEqual(c.px[0]);
  expect(r.pic.palette).toEqual(c.palette);
  expect(r.first).toBe(0);
});

it("배경 지우기가 켜지면 흰 바탕 아이콘의 바탕 칸이 꺼진다", () => {
  const f = img(64, 64, (x, y) => (x >= 16 && x < 48 && y >= 16 && y < 48 ? [255, 0, 0, 255] : [255, 255, 255, 255]));
  const on = convertFrames([f], DEFAULT_PREFS, {}, blankPic());
  expect(on.px[0][0]).toBe(0);
  expect(on.palette).toEqual(["#FF0000"]);
  const off = convertFrames([f], { ...DEFAULT_PREFS, removeBg: false }, {}, blankPic());
  expect(off.px[0][0]).not.toBe(0);
});
