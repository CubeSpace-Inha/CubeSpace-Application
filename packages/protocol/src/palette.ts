export type Rgb = [number, number, number];

export const rgbKey = (c: Rgb) => (c[0] << 16) | (c[1] << 8) | c[2];
export const rgbHex = (c: Rgb) => "#" + rgbKey(c).toString(16).padStart(6, "0").toUpperCase();
export const colorDistance = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// 중앙값 자르기(median cut): 가장 넓게 퍼진 채널의 가중 중앙에서 나누고, 묶음마다 가중 평균을 대표색으로 쓴다
export function reducePalette(counts: Map<number, number>, max: number) {
  type Item = { c: Rgb; n: number };
  const items: Item[] = [...counts].map(([k, n]) => ({ c: [(k >> 16) & 255, (k >> 8) & 255, k & 255], n }));
  if (items.length <= max) return items;
  const boxes: Item[][] = [items];
  const range = (box: Item[]) => {
    let best = { ch: 0, span: -1 };
    for (let ch = 0; ch < 3; ch++) {
      const v = box.map((i) => i.c[ch]);
      const span = Math.max(...v) - Math.min(...v);
      if (span > best.span) best = { ch, span };
    }
    return best;
  };
  while (boxes.length < max) {
    let pick = -1;
    let pickSpan = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      const { span } = range(b);
      if (span > pickSpan) {
        pick = i;
        pickSpan = span;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const { ch } = range(box);
    box.sort((a, b) => a.c[ch] - b.c[ch]);
    const total = box.reduce((s, i) => s + i.n, 0);
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i].n;
      cut = i + 1;
      if (acc >= total / 2) break;
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }
  return boxes.map((box) => {
    const total = box.reduce((s, i) => s + i.n, 0);
    const avg = (ch: number) => Math.round(box.reduce((s, i) => s + i.c[ch] * i.n, 0) / total);
    return { c: [avg(0), avg(1), avg(2)] as Rgb, n: total };
  });
}
