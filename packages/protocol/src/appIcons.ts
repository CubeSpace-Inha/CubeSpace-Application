import catalogV1 from "./app-icons-v1.json";
import catalogV2 from "./app-icons-v2.json";
import catalogV3 from "./app-icons-v3.json";
import { iconName } from "./iconName";
import { encodePic, type LedPic } from "./pic";
import type { AppWindow } from "./snapshot";

// DB 이전 4번도 이 버전의 원본을 읽는다. 도안이 바뀌면 새 버전의 파일을 만든다.
type AppGlyph = { readonly palette: readonly string[]; readonly rows: string };
export const APP_ICONS: Readonly<Record<string, AppGlyph>> = Object.freeze({
  ...catalogV1,
  ...catalogV2,
  ...catalogV3,
});

function picture(glyph: AppGlyph): LedPic {
  const { palette, rows } = Object.freeze(glyph);
  Object.freeze(palette);
  const px = [...rows.replaceAll(" ", "")].map((ch) => (ch === "." ? 0 : Number(ch)));
  const pic = { loop: false, palette: [...palette], frames: [{ ms: 100, px }] };
  // 매 스냅샷에서 재사용하는 기본 도안은 편집 중 실수로 바뀌지 않아야 한다.
  Object.freeze(px);
  Object.freeze(pic.frames[0]);
  Object.freeze(pic.frames);
  Object.freeze(pic.palette);
  return Object.freeze(pic);
}

const pictures = new Map<string, LedPic>();
// 라이브러리에 캐시된 공식 기본 도안은 현재 번들로 표시한다. 개인 그림에는 이 검사를 적용하지 않는다.
const bundledVersions = new Map<string, Set<string>>();
for (const catalog of [catalogV1, catalogV2, catalogV3]) {
  for (const [name, glyph] of Object.entries(catalog)) {
    const pic = picture(glyph);
    pictures.set(name, pic);
    const versions = bundledVersions.get(name) ?? new Set<string>();
    versions.add(encodePic(pic).join(","));
    bundledVersions.set(name, versions);
  }
}

export function isBundledAppPic(name: string, pic: LedPic): boolean {
  return bundledVersions.get(iconName(name))?.has(encodePic(pic).join(",")) ?? false;
}

export function appIconPic(name: string, catalog?: Record<string, LedPic>): LedPic | null {
  const key = iconName(name);
  return catalog && Object.hasOwn(catalog, key) ? catalog[key]! : (pictures.get(key) ?? null);
}

// 예전 설치는 OS에서 받은 표기 그대로 저장했다. 같은 앱의 여러 옛 그림은 해당 창의 표기를 먼저 쓴다.
export function savedAppPic(apps: Record<string, LedPic>, name: string): LedPic | undefined {
  if (Object.hasOwn(apps, name)) return apps[name];
  const key = iconName(name);
  if (Object.hasOwn(apps, key)) return apps[key];
  const old = Object.keys(apps).find((candidate) => iconName(candidate) === key);
  return old === undefined ? undefined : apps[old];
}

// 사용자가 저장·초기화한 앱만 하나의 이름으로 맞춘다.
export function withAppPic(apps: Record<string, LedPic>, name: string, pic: LedPic | null): Record<string, LedPic> {
  const key = iconName(name);
  const others = Object.fromEntries(Object.entries(apps).filter(([candidate]) => iconName(candidate) !== key));
  return pic ? { ...others, [key]: pic } : others;
}

export function windowAppPic(
  apps: Record<string, LedPic>,
  w: Pick<AppWindow, "app" | "site" | "icon">,
  catalog?: Record<string, LedPic>,
): LedPic | null {
  const own = savedAppPic(apps, w.app);
  if (own) return own;
  const site = w.site && (savedAppPic(apps, w.site) ?? appIconPic(w.site, catalog));
  return site || w.icon || appIconPic(w.app, catalog);
}
