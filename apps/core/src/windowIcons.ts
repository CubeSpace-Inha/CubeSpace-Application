import {
  appIconPic,
  iconName,
  colorDistance,
  reducePalette,
  rgbHex,
  rgbKey,
  type AppWindow,
  type LedPic,
  type Rgb,
  type WinInfo,
} from "@cubespace/protocol";
import { appOf } from "./apps";
import type { Store } from "./store";

type WindowLabel = Pick<AppWindow, "app" | "title">;
export type ResolveTab = (
  app: string,
  title: string,
  windows: readonly WindowLabel[],
) => { site?: string; rgba?: string } | null;

function iconFromRgba(raw: string): LedPic | undefined {
  if (raw.length !== 512 || !/^[0-9a-f]+$/i.test(raw)) return;
  const data = Buffer.from(raw, "hex");
  const counts = new Map<number, number>();
  const cells = Array.from({ length: 64 }, (_, i) => {
    const offset = i * 4;
    const alpha = data[offset + 3]! / 255;
    const channel = (c: number) => Math.round(data[offset + c]! * alpha);
    const rgb: Rgb = [channel(0), channel(1), channel(2)];
    if (Math.max(...rgb) <= 16) return null;
    const key = rgbKey(rgb);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return rgb;
  });
  if (!counts.size) return;
  const palette = reducePalette(counts, 15).map((group) => group.c);
  const px = cells.map((rgb) => {
    if (!rgb) return 0;
    let nearest = 0;
    let distance = Infinity;
    for (const [i, color] of palette.entries()) {
      const d = colorDistance(rgb, color);
      if (d < distance) {
        nearest = i;
        distance = d;
      }
    }
    return nearest + 1;
  });
  return { loop: true, palette: palette.map(rgbHex), frames: [{ ms: 100, px }] };
}

// poll에서 같은 그림을 다시 양자화하거나 스냅샷으로 내보내지 않는다.
// 창 목록에 있는 동안만 원본 256바이트를 기억한다.
export function createWindowIcons(store: Store, resolveTab?: ResolveTab) {
  const last = new Map<string, string>();
  return (list: readonly WinInfo[]) => {
    const { windows, appIconCatalog } = store.get();
    const labels = list.map((w) => ({ app: iconName(appOf(w.exe, w.app)), title: w.title }));
    const native = new Map(list.map((w) => [w.hwnd, { w, app: appOf(w.exe, w.app) }]));
    const changed = new Map<string, { title: string; site?: string; icon?: LedPic }>();
    for (const window of windows) {
      const entry = native.get(window.id);
      const w = entry?.app === window.app ? entry.w : undefined;
      const title = w?.title ?? window.title;
      const canonical = iconName(window.app);
      const tab = w && (canonical === "Chrome" || canonical === "Edge") ? resolveTab?.(canonical, title, labels) : null;
      const site = tab?.site && appIconPic(tab.site, appIconCatalog) ? tab.site : undefined;
      const rgba = site ? undefined : (tab?.rgba ?? (appIconPic(canonical, appIconCatalog) ? undefined : w?.iconRgba));
      const signature = JSON.stringify([window.app, site, rgba]);
      if (last.get(window.id) === signature && window.title === title) continue;
      last.set(window.id, signature);
      const icon = rgba ? iconFromRgba(rgba) : undefined;
      if (icon || window.icon || window.site !== site || window.title !== title)
        changed.set(window.id, { title, site, icon });
    }
    for (const id of last.keys()) if (!native.has(id)) last.delete(id);
    if (!changed.size) return;
    store.change((s) => {
      for (const window of s.windows) {
        const update = changed.get(window.id);
        if (!update) continue;
        window.title = update.title;
        if (update.site) window.site = update.site;
        else delete window.site;
        if (update.icon) window.icon = update.icon;
        else delete window.icon;
      }
    });
  };
}
