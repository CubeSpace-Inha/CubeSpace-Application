import type { ImageFrame } from "../model/imageToPic";

const SIDE = 64; // 8 × 8로 줄일 거라 이 크기면 충분하다

type DecoderLike = {
  tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } };
  decode(o: { frameIndex: number }): Promise<{ image: VideoFrame }>;
  close(): void;
};
type DecoderCtor = new (init: { data: ArrayBuffer; type: string }) => DecoderLike;

function draw(src: CanvasImageSource): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(src, 0, 0, SIDE, SIDE);
  return ctx.getImageData(0, 0, SIDE, SIDE).data;
}

// ImageDecoder가 있으면 움직이는 그림의 여러 장을, 없으면 첫 장만 읽는다
export async function readImageFrames(file: File): Promise<ImageFrame[]> {
  const Decoder = (globalThis as { ImageDecoder?: DecoderCtor }).ImageDecoder;
  if (Decoder) {
    try {
      const dec = new Decoder({ data: await file.arrayBuffer(), type: file.type });
      await dec.tracks.ready;
      const count = Math.min(16, dec.tracks.selectedTrack?.frameCount ?? 1);
      const frames: ImageFrame[] = [];
      for (let i = 0; i < count; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        frames.push({
          rgba: draw(image),
          width: SIDE,
          height: SIDE,
          ms: Math.round((image.duration ?? 0) / 1000),
        });
        image.close();
      }
      dec.close();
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
    return [{ rgba: draw(img), width: SIDE, height: SIDE, ms: 100 }];
  } finally {
    URL.revokeObjectURL(url);
  }
}
