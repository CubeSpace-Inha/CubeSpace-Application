import type { LedPic } from "@cubespace/protocol";
import type { Pool } from "pg";

type Layer = { rgb: string; mask: string; level: number };

// 아카이브 RGB 기본 도안은 색마다 64비트 마스크 한 장이다. 개인 그림과 펌웨어 장면은 이 목록에 들지 않는다.
export async function readAppIcons(pool: Pick<Pool, "query">): Promise<Record<string, LedPic>> {
  const { rows } = await pool.query<{ name: string; layers: Layer[]; ms: number }>(
    `select distinct on (name) name, animation->'images'->0 as layers, (animation->'frames'->0->>0)::int as ms
       from cube_led_archive
      where id in ('app-rgb-v1/' || name, 'app-rgb-v2/' || name, 'app-rgb-v3/' || name) and scene is null
      order by name, (id = 'app-rgb-v3/' || name) desc, (id = 'app-rgb-v2/' || name) desc limit 256`,
  );
  return Object.fromEntries(
    rows.map(({ name, layers, ms }) => {
      if (!Array.isArray(layers) || !layers.length || layers.length > 15) throw new Error("앱 아이콘 색 수 오류");
      const px = Array<number>(64).fill(0);
      for (const [i, layer] of layers.entries()) {
        if (!/^#[\da-f]{6}$/i.test(layer.rgb) || !/^[\da-f]{16}$/i.test(layer.mask) || layer.level !== 255)
          throw new Error("앱 아이콘 마스크 오류");
        const bits = BigInt("0x" + layer.mask)
          .toString(2)
          .padStart(64, "0");
        for (let j = 0; j < 64; j++)
          if (bits[j] === "1") {
            if (px[j]) throw new Error("앱 아이콘 마스크 겹침");
            px[j] = i + 1;
          }
      }
      return [name, { loop: false, palette: layers.map((l) => l.rgb), frames: [{ ms, px }] }];
    }),
  );
}
