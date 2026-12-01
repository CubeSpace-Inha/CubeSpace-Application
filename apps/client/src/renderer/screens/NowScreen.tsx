import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router";
import type { LayoutContext } from "../layout/AppLayout";
import { cubeView, verdict } from "../model/devices";
import { zones } from "../model/zones";
import { Desk } from "./now/Desk";
import { Rail } from "./now/Rail";
import { Verdict } from "./now/Verdict";
import "./NowScreen.css";

// 지금(시안 home()): 판정 문장 · 연결 줄 · 책상 한 판. 오른쪽 프리셋 바 자리는 비워 둔다.
// 처음 열릴 때만 한 장면이 재생된다(.play): 글자가 서고, 선이 그어지고, 장치가 튀어 오르고, 큐브가 내려앉는다. 1.8초 뒤 뗀다.
export function NowScreen() {
  const { snapshot: s } = useOutletContext<LayoutContext>();
  const navigate = useNavigate();
  const [play, setPlay] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setPlay(false), 1800);
    return () => clearTimeout(t);
  }, []);
  const views = s.cubes.map((c) => cubeView(s, c));
  // 패드가 PC와 끊기면 창 자리 테두리는 켜지 않는다
  const zs = s.pad.session === "up" ? zones(s) : [];
  return (
    <>
      <h1 className="sr-only">지금</h1>
      <div className="homew">
        <div className={play ? "home play" : "home"}>
          <Verdict v={verdict(s)} onRegister={() => navigate({ pathname: "/settings", search: "?group=device" })} />
          <Rail s={s} views={views} zs={zs} />
          <Desk s={s} views={views} zs={zs} />
        </div>
        <div className="pside" />
      </div>
    </>
  );
}
