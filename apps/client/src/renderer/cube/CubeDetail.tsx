import type { CSSProperties, ReactNode } from "react";
import { Select } from "../components/Select";
import { appPixels } from "./appIcons";
import type { CubeInfo } from "./CubeList";
import { CubeState } from "./CubeState";
import { LedIcon } from "./LedIcon";
import "./CubeDetail.css";

type Props = {
  cube: CubeInfo;
  monitor?: string;
  last?: string;
  fix?: string;
  programs: string[];
  onFix: (app: string | undefined) => void;
  children?: ReactNode; // 묶인 창 줄 오른쪽 버튼
  picker?: ReactNode; // 묶인 창 줄 아래 고르기 목록
};

// 고른 큐브 하나의 설정: 머리 · 묶인 창 · 지난번 / 고정 프로그램.
export function CubeDetail({ cube: c, monitor, last, fix, programs, onFix, children, picker }: Props) {
  const on = c.state !== "out";

  return (
    <div className="cdet" style={{ "--sel": c.color } as CSSProperties}>
      <div className="cch">
        <LedIcon pixels={c.pixels} size={40} />
        <span className="hmain">
          <b className="num">큐브 {c.name} 설정</b>
          <small>
            {on ? "패드 위" : "패드 밖"} · 배터리 {c.pct}%
          </small>
        </span>
        <CubeState kind={c.state} color={c.color} />
      </div>
      {on && (
        <div className="ccw">
          {c.win ? (
            <LedIcon pixels={appPixels(c.win)} size={24} />
          ) : (
            <span className="aic" style={{ "--z": "24px" } as CSSProperties} />
          )}
          <span className="cn">
            {c.win ?? "묶인 창 없음"}
            {c.win && monitor && <small> · {monitor}</small>}
          </span>
          <span className="wa">{children}</span>
        </div>
      )}
      {picker}
      <div className="ccs">
        <div className="opt">
          <span>지난번 프로그램</span>
          <span className="lastv">
            {last ? (
              <>
                <LedIcon pixels={appPixels(last)} size={22} />
                {last}
              </>
            ) : (
              "아직 없음"
            )}
          </span>
        </div>
        <div className="opt">
          <span>
            고정 프로그램<small>빈 곳에 놓으면 고르지 않고 바로 열어요</small>
          </span>
          <Select aria-label="고정 프로그램" value={fix ?? ""} onChange={(e) => onFix(e.target.value || undefined)}>
            <option value="">없음</option>
            {programs.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        </div>
      </div>
    </div>
  );
}
