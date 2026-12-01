import { useEffect, useRef, useState } from "react";
import type { WorkSize } from "@cubespace/protocol";

const SIZES: readonly (readonly [WorkSize, string, string])[] = [
  ["big", "큰 작업", "기획부터 검토까지 과정 넷을 차례로 거쳐요"],
  ["small", "작은 작업", "한 번에 끝내요. 할 일은 키워드로 정해요"],
];

// 작업 크기 그림(시안 szGlyph): 큰 작업은 이어진 점 넷(과정 넷), 작은 작업은 점 하나
const Glyph = ({ size }: { size: WorkSize }) =>
  size === "big" ? (
    <svg className="szg" width="30" height="10" viewBox="0 0 30 10" aria-hidden="true">
      <path d="M3 5h24" />
      <circle cx="3" cy="5" r="2.5" />
      <circle cx="11" cy="5" r="2.5" />
      <circle cx="19" cy="5" r="2.5" />
      <circle cx="27" cy="5" r="2.5" />
    </svg>
  ) : (
    <svg className="szg" width="6" height="10" viewBox="0 0 6 10" aria-hidden="true">
      <circle cx="3" cy="5" r="2.5" />
    </svg>
  );

// 입력칸 아래의 작업 크기 고르기(시안 sizePick()). locked면(초안이 생겼거나 저장한 프리셋을 열었으면) 크기는 보이기만 한다.
// 열린 메뉴는 이 부품이 쥔다: 스냅샷이 와도 그대로다. Esc와 바깥 누름으로 닫히고, 위아래 화살표로 옮긴다.
export function SizePick({
  size,
  locked,
  onPick,
}: {
  size: WorkSize;
  locked: boolean;
  onPick: (size: WorkSize) => void;
}) {
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const open = menu && !locked;
  const name = SIZES.find((x) => x[0] === size)![1];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const key = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      setMenu(false);
      btn.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const its = [...root.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
      const i = its.indexOf(document.activeElement as HTMLElement);
      its[(i + (e.key === "ArrowDown" ? 1 : its.length - 1)) % its.length]?.focus();
    }
  };

  return (
    <div ref={root} className="szwrap" onKeyDown={key}>
      <button
        ref={btn}
        type="button"
        className="szb"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`작업 크기: ${name}${locked ? ", 만든 뒤에는 바꿀 수 없어요" : ""}`}
        disabled={locked}
        onClick={() => setMenu(!open)}
      >
        <Glyph size={size} />
        {name}
        {!locked && (
          <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
      </button>
      {open && (
        <div className="szm" role="menu" aria-label="작업 크기">
          {SIZES.map(([k, t, d]) => (
            <button
              key={k}
              type="button"
              role="menuitemradio"
              aria-checked={size === k}
              onClick={() => {
                setMenu(false);
                onPick(k);
              }}
            >
              <Glyph size={k} />
              <span>
                <b>{t}</b>
                <small>{d}</small>
              </span>
              {size === k ? (
                <svg className="ck" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : (
                <i />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
