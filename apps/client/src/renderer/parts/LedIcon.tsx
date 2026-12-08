const toolStroke = { strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export type LedIconName =
  | "thumbUp"
  | "thumbDown"
  | "heart"
  | "pen"
  | "erase"
  | "fill"
  | "pick"
  | "mirror"
  | "undo"
  | "redo"
  | "play"
  | "close"
  | "grid"
  | "arrowRight"
  | "chevronDown"
  | "sourceImage"
  | "stop"
  | "onion"
  | "eraser"
  | "plus"
  | "minus"
  | "image"
  | "left"
  | "right"
  | "copy"
  | "trash"
  | "check"
  | "alert";

// 아이콘마다 시안의 굵기 · 끝 모양을 그대로 쓴다.
const STROKE = {
  pen: toolStroke,
  erase: toolStroke,
  fill: toolStroke,
  pick: toolStroke,
  mirror: toolStroke,
  undo: toolStroke,
  redo: toolStroke,
  close: { strokeWidth: 1.8, strokeLinecap: "round" },
  grid: { strokeWidth: 1.6 },
  arrowRight: { strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
  chevronDown: { strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
  sourceImage: { strokeWidth: 1.6, strokeLinejoin: "round" },
  thumbUp: { strokeWidth: 1.5, strokeLinejoin: "round" },
  thumbDown: { strokeWidth: 1.5, strokeLinejoin: "round" },
  heart: { strokeWidth: 1.6, strokeLinejoin: "round" },
  onion: { strokeWidth: 1.6 },
  eraser: { strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" },
  plus: { strokeWidth: 1.8, strokeLinecap: "round" },
  minus: { strokeWidth: 2, strokeLinecap: "round" },
  image: { strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
  left: { strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
  right: { strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
  copy: { strokeWidth: 1.6, strokeLinejoin: "round" },
  trash: { strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
  check: { strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
  alert: { strokeWidth: 1.8, strokeLinecap: "round" },
} as const;

function shape(name: LedIconName) {
  switch (name) {
    case "pen":
      return <path d="M4 16l1-4 8-8 3 3-8 8zM12 5l3 3" />;
    case "erase":
      return <path d="M8 16h8M4.5 12.5l6.8-6.8a1.5 1.5 0 012.1 0l1.4 1.4a1.5 1.5 0 010 2.1L9 16H7z" />;
    case "fill":
      return <path d="M4 10l6-6 6 6-6 6zM16 13.5c0 1 .7 2 1.5 2s1.5-1 1.5-2-1.5-2.5-1.5-2.5S16 12.5 16 13.5z" />;
    case "pick":
      return (
        <>
          <path d="m10.6 7.4-6.8 6.8-.8 2.8 2.8-.8 6.8-6.8" />
          <path d="m9.3 5.9 4.8 4.8" />
          <path fill="currentColor" d="m11 7.5 1.5-3.3a2.9 2.9 0 1 1 3.3 3.3L12.5 9z" />
        </>
      );
    case "mirror":
      return <path d="M10 3v14M7.5 6L3 10l4.5 4M12.5 6L17 10l-4.5 4" />;
    case "undo":
      return <path d="M7 5L3.5 8.5 7 12M4 8.5h8a4 4 0 010 8H9" />;
    case "redo":
      return <path d="M13 5l3.5 3.5L13 12M16 8.5H8a4 4 0 000 8h3" />;

    case "close":
      return <path d="M5 5l10 10M15 5L5 15" />;
    case "grid":
      return (
        <>
          <rect x="3" y="3" width="14" height="14" rx="2" />
          <path d="M7.7 3v14M12.3 3v14M3 7.7h14M3 12.3h14" />
        </>
      );
    case "arrowRight":
      return <path d="M4 10h12M11 5l5 5-5 5" />;
    case "chevronDown":
      return <path d="M5 7.5l5 5 5-5" />;
    case "sourceImage":
      return (
        <>
          <rect x="3" y="4" width="14" height="12" rx="2" />
          <circle cx="7.5" cy="8.5" r="1.5" />
          <path d="M3 14l4-4 3 3 2-2 5 5" />
        </>
      );
    case "thumbUp":
    case "thumbDown":
      return (
        <g transform={name === "thumbDown" ? "rotate(180 10 10)" : undefined}>
          <rect x="2.5" y="8" width="3" height="9" rx="1" />
          <path d="M5.5 9c2.3-1.5 4-4 4.5-6.5 2.2 0 3 1.5 2.4 3.7L12 8h3.7a1.8 1.8 0 0 1 1.7 2.2l-1.2 5.3a2 2 0 0 1-2 1.5H9l-3.5-1" />
        </g>
      );
    case "heart":
      return <path d="M10 17s-7.8-4.9-7.8-9.6a4.2 4.2 0 0 1 7.8-2 4.2 4.2 0 0 1 7.8 2C17.8 12.1 10 17 10 17z" />;
    case "play":
      return <polygon points="6,4 16,10 6,16" stroke="currentColor" strokeWidth="2.8" strokeLinejoin="round" />;
    case "stop":
      return <rect x="5" y="5" width="10" height="10" rx="1.5" />;
    case "onion":
      return (
        <>
          <rect x="2.5" y="2.5" width="10" height="10" rx="2" strokeDasharray="2 2" />
          <rect x="7.5" y="7.5" width="10" height="10" rx="2" fill="currentColor" fillOpacity=".25" />
        </>
      );
    case "eraser":
      return (
        <>
          <path d="M8 16.5L3.6 12a1.5 1.5 0 0 1 0-2.1l6.3-6.3a1.5 1.5 0 0 1 2.1 0l4.4 4.4a1.5 1.5 0 0 1 0 2.1L10.5 16.5" />
          <path d="M6.5 7.2l6.3 6.3M8 16.5h9" />
        </>
      );
    case "plus":
      return <path d="M10 4v12M4 10h12" />;
    case "minus":
      return <path d="M4 10h12" />;
    case "image":
      return (
        <>
          <rect x="3" y="4" width="14" height="12" rx="2" />
          <circle cx="7.5" cy="8.5" r="1.3" />
          <path d="M3.5 14l4-4 3 3 2-2 4 4" />
        </>
      );
    case "left":
      return <path d="M12 5l-5 5 5 5" />;
    case "right":
      return <path d="M8 5l5 5-5 5" />;
    case "copy":
      return (
        <>
          <rect x="6.5" y="6.5" width="10" height="10" rx="2" />
          <path d="M13.5 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v7A1.5 1.5 0 0 0 5 13.5h1.5" />
        </>
      );
    case "trash":
      return (
        <path d="M3.5 5.5h13M8 5.5V4h4v1.5M5.5 5.5l.8 10.2a1.5 1.5 0 0 0 1.5 1.3h4.4a1.5 1.5 0 0 0 1.5-1.3l.8-10.2" />
      );
    case "check":
      return (
        <>
          <circle cx="10" cy="10" r="7.5" />
          <path d="M6.8 10.2l2.2 2.2 4.2-4.6" />
        </>
      );
    case "alert":
      return (
        <>
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 6.2v4.6M10 13.6v.2" />
        </>
      );
  }
}

// 시안의 선 아이콘 모음. 이름은 단추가 aria-label이나 글자로 따로 준다.
export function LedIcon({ name, size = 16 }: { name: LedIconName; size?: number }) {
  const filled = name === "play" || name === "stop";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      {...(filled ? { fill: "currentColor" } : { fill: "none", stroke: "currentColor", ...STROKE[name] })}
    >
      {shape(name)}
    </svg>
  );
}
