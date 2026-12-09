import archive from "@cubespace/protocol/cube-led-v1.json";
import type { LedPic } from "@cubespace/protocol";

const previews = new Map<number, { animation: LedPic; thumbnail: LedPic; timingNote?: string }>();

// 펌웨어 원본에는 16장을 넘는 표정도 있다. 미리보기에서는 사용자 그림의 저장 한도를 적용하지 않는다.
export function scenePreview(scene: number) {
  const cached = previews.get(scene);
  if (cached) return cached;
  const source = archive.find((row) => row.scene === scene)?.animation;
  const images = source?.images;
  if (!source?.frames || !images) return null;
  const palette: string[] = [];
  const indices = new Map<string, number>();
  const frames = source.frames.map(([ms, image, brightness]) => {
    const px = Array<number>(64).fill(0);
    for (const { mask, rgb, level } of images[image]) {
      const amount = (brightness * level) / (255 * 255);
      const color =
        "#" +
        rgb
          .slice(1)
          .match(/../g)!
          .map((ch) =>
            Math.round(parseInt(ch, 16) * amount)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("");
      let index = 0;
      if (color !== "#000000") {
        index = indices.get(color) ?? palette.length + 1;
        if (!indices.has(color)) {
          palette.push(color);
          indices.set(color, index);
        }
      }
      const bits = BigInt("0x" + mask)
        .toString(2)
        .padStart(64, "0");
      for (let i = 0; i < 64; i++) if (bits[i] === "1") px[i] = index;
    }
    return { ms, px };
  });
  const animation = { loop: source.loop, palette, frames };
  const thumbnail = { loop: false, palette, frames: [frames.find(({ px }) => px.some(Boolean)) ?? frames[0]] };
  let timingNote: string | undefined;
  if (scene === 22) {
    // 잠은 같은 눈 그림의 밝기를 낮출 때마다 펌웨어가 한 프레임을 기록한다.
    const eyeImages = new Set(source.frames.filter((_, i) => frames[i].px.some(Boolean)).map(([, image]) => image));
    const seconds = frames.reduce((sum, f) => sum + f.ms, 0) / 1000;
    timingNote = `눈 모양 ${eyeImages.size}개 · 밝기 변화 포함 ${frames.length}프레임 · 약 ${seconds.toFixed(1)}초`;
  }
  const result = { animation, thumbnail, timingNote };
  previews.set(scene, result);
  return result;
}
