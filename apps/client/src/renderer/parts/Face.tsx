import { useEffect, useRef } from "react";
import { appIconPic, type LedPic } from "@cubespace/protocol";
import { usePicFrame } from "../hooks/usePicFrame";
import { ICON_ROWS, picPixels, toPixels, type Pixels } from "../cube/led";

// 아이콘 키는 두 가지다. 앱 이름(APP_ICONS의 키: 창 모드 큐브가 맡은 창의 앱)이면 앱 도안을, 아니면 LED 도안 이름
// (ICON_ROWS의 키: code · doc · q · dot · chg · full …)이면 그 도안을, 둘 다 아니면 빈 틀을 그린다. 앱 이름이 먼저다.
export function pixelsOf(icon: string | Pixels, pic?: LedPic | null, frame = 0): Pixels {
  if (pic) return picPixels(pic, frame);
  if (typeof icon !== "string") return icon;
  const app = appIconPic(icon);
  if (app) return picPixels(app);
  if (Object.hasOwn(ICON_ROWS, icon)) return toPixels(ICON_ROWS[icon as keyof typeof ICON_ROWS]);
  return toPixels(ICON_ROWS.frame);
}

const P = 27.2 / 8;
const f2 = (n: number) => Math.round(n * 100) / 100;

// 큐브 윗면(시안 face()): 검정 몸체, LED 창, 8 × 8 칸. 켜진 칸은 흐린 겹을 한 번 더 깔아 번지게 한다.
// tiny는 목록용 작은 그림(꺼진 칸과 번짐 없음), dim은 장치 연결이 끊기거나 작은 목록 그림을 흐리게 표시할 때.
export function Face({
  icon,
  pic,
  dim = false,
  tiny = false,
  brightness,
}: {
  icon: string | Pixels;
  pic?: LedPic | null;
  dim?: boolean;
  tiny?: boolean;
  brightness?: number;
}) {
  const frame = usePicFrame(pic);
  const intensity = brightness ?? (dim ? (tiny ? 0.34 : 0.52) : 1);
  const ref = useRef<SVGSVGElement>(null);
  const shown = useRef(`${icon}|${dim}`);
  // 그려 둔 큐브 그림이 바뀌면 한 번 번쩍인다(시안 FRESH: 0.5초, --p1o). 처음 그릴 때와 움직임 줄이기에서는 안 한다
  useEffect(() => {
    const now = `${icon}|${dim}`;
    if (shown.current === now) return;
    shown.current = now;
    const el = ref.current;
    if (tiny || !el?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ offset: 0, filter: "brightness(2.2)" }], {
      duration: 500,
      easing: getComputedStyle(document.documentElement).getPropertyValue("--p1o").trim(),
      fill: "backwards",
    });
  }, [icon, dim, tiny]);

  const off: React.ReactNode[] = [];
  const lit: React.ReactNode[] = [];
  pixelsOf(icon, pic, frame).forEach((color, i) => {
    const at = {
      x: f2(4.4 + (i % 8) * P + 0.38),
      y: f2(4.4 + Math.floor(i / 8) * P + 0.38),
      width: 2.64,
      height: 2.64,
      rx: 0.7,
    };
    if (color) lit.push(<rect key={i} {...at} fill={color} />);
    else if (!tiny) off.push(<rect key={i} {...at} />);
  });
  return (
    <svg ref={ref} className="face" viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="4.6" fill="url(#gBody)" />
      <rect className="rim" x=".35" y=".35" width="35.3" height="35.3" rx="4.3" />
      <rect className="well" x="3.6" y="3.6" width="28.8" height="28.8" rx="2.6" />
      {!tiny && <g className="off">{off}</g>}
      <g opacity={intensity}>
        {!tiny && !dim && (
          <g filter="url(#bloom)" opacity={intensity}>
            {lit}
          </g>
        )}
        <g className={!dim && !tiny ? "lit" : undefined}>{lit}</g>
      </g>
    </svg>
  );
}
