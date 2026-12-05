import type { ReactNode } from "react";

// 장치 창 머리(시안 popHtml()의 header): 그림, 이름과 한 줄 설명, 덧붙일 것(배터리), 닫기
export function PopHeader(p: {
  tile: ReactNode;
  title: string;
  sub: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <header>
      <span className="tile">{p.tile}</span>
      <div>
        <b>{p.title}</b>
        <small>{p.sub}</small>
      </div>
      {p.children}
      <button type="button" className="x" aria-label="닫기" onClick={p.onClose}>
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </header>
  );
}
