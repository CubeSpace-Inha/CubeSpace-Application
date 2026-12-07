import type { ImageFrame } from "../model/imageToPic";

const MAX_SIDE = 512; // 확대할 여유를 두면서 장마다 보관할 픽셀 수를 제한한다

type DecoderLike = {
  tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } };
  decode(o: { frameIndex: number }): Promise<{ image: VideoFrame }>;
  close(): void;
};
type DecoderCtor = new (init: { data: ArrayBuffer; type: string }) => DecoderLike;

function draw(src: CanvasImageSource, w: number, h: number, ms: number): ImageFrame {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const width = (canvas.width = Math.max(1, Math.round(w * scale)));
  const height = (canvas.height = Math.max(1, Math.round(h * scale)));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(src, 0, 0, width, height);
  return { rgba: ctx.getImageData(0, 0, width, height).data, width, height, ms };
}

// ImageDecoder가 있으면 움직이는 그림의 여러 장을, 없으면 첫 장만 읽는다
export async function readImageFrames(file: File): Promise<ImageFrame[]> {
  const Decoder = (globalThis as { ImageDecoder?: DecoderCtor }).ImageDecoder;
  if (Decoder) {
    try {
      const dec = new Decoder({ data: await file.arrayBuffer(), type: file.type });
      const frames: ImageFrame[] = [];
      try {
        await dec.tracks.ready;
        const count = Math.min(16, dec.tracks.selectedTrack?.frameCount ?? 1);

        for (let i = 0; i < count; i++) {
          const { image } = await dec.decode({ frameIndex: i });
          try {
            frames.push(draw(image, image.displayWidth, image.displayHeight, Math.round((image.duration ?? 0) / 1000)));
          } finally {
            image.close();
          }
        }
      } finally {
        dec.close();
      }
      if (frames.length) return frames;
    } catch {
      // 디코더가 이 형식을 못 읽으면 아래 <img> 길로 간다
    }
    // 장을 하나도 못 읽었어도 <img> 길로: 그 길은 한 장을 주거나 던진다(편집기가 실패 문구를 보인다)
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return [draw(img, img.naturalWidth, img.naturalHeight, 0)];
  } finally {
    URL.revokeObjectURL(url);
  }
}
