import type { ReactNode } from "react";

// 설정의 줄(시안 row() · val()). value는 고칠 수 없는 값 칩, children은 조작
export function Row({
  title,
  desc,
  value,
  children,
}: {
  title: string;
  desc?: ReactNode;
  value?: string;
  children?: ReactNode;
}) {
  return (
    <div className="row">
      <div>
        <b>{title}</b>
        {desc && <small>{desc}</small>}
      </div>
      <div className="ctl">
        {value !== undefined && <span className="val">{value}</span>}
        {children}
      </div>
    </div>
  );
}
