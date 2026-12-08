// 장치 그림이 함께 쓰는 SVG 정의(시안 본문 맨 위): 몸체 검정 흐름 · 빛 번짐 · 패드 LED 점. 화면 틀에 한 번만 둔다.
export function HwDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <filter id="current-gallery-led-off" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 1 0" result="red" />
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 1 0 0 0  0 1 0 0 0  0 1 0 0 0  0 0 0 1 0"
            result="green"
          />
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0"
            result="blue"
          />
          <feBlend in="red" in2="green" mode="darken" result="min-rg" />
          <feBlend in="min-rg" in2="blue" mode="darken" result="min-rgb" />
          <feBlend in="red" in2="green" mode="lighten" result="max-rg" />
          <feBlend in="max-rg" in2="blue" mode="lighten" result="max-rgb" />
          <feComposite in="min-rgb" in2="max-rgb" operator="arithmetic" k2="3" k3="-2" result="unlit" />
          <feFlood floodColor="#181818" result="glass-tone" />
          <feBlend in="unlit" in2="glass-tone" mode="lighten" result="unlit-glass" />
          <feComposite in="unlit-glass" in2="SourceGraphic" operator="in" />
        </filter>
        <linearGradient id="gBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="s1" />
          <stop offset="1" className="s2" />
        </linearGradient>
        <linearGradient id="gSheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".07" />
          <stop offset=".42" stopColor="#fff" stopOpacity=".012" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id="bloom" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
        <filter id="bloomP" x="-10%" y="-14%" width="120%" height="128%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <pattern id="pLed" x="11.5" y="3.335" width="8.3333" height="8.3333" patternUnits="userSpaceOnUse">
          <circle cx="4.1667" cy="4.1667" r=".8" className="ledoff" />
        </pattern>
      </defs>
    </svg>
  );
}
