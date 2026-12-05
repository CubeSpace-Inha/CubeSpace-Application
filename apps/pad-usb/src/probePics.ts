// 전송 시간 측정에 쓰는 그림 둘: 가장 큰 것(15색 16장, 593바이트)과 가장 작은 것(1색 1장).
import type { LedPic } from "../../../packages/protocol/src/pic";

export function probePics(): { name: string; pic: LedPic }[] {
  const big: LedPic = {
    loop: true,
    palette: Array.from({ length: 15 }, (_, i) => `#${(i * 17 + 17).toString(16).padStart(2, "0").repeat(3)}`),
    frames: Array.from({ length: 16 }, (_, f) => ({
      ms: 100,
      px: Array.from({ length: 64 }, (_, i) => ((i + f) % 15) + 1),
    })),
  };
  const small: LedPic = {
    loop: false,
    palette: ["#FF0000"],
    frames: [{ ms: 1000, px: new Array<number>(64).fill(1) }],
  };
  return [
    { name: "15색 16장(593바이트)", pic: big },
    { name: "1색 1장", pic: small },
  ];
}
