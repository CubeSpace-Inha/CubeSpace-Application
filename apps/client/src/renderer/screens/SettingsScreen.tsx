import { useEffect, useRef } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import type { LayoutContext } from "../layout/AppLayout";
import { useGlide } from "../hooks/useGlide";
import { errText } from "../model/errText";
import { rise } from "../parts/motion";
import { AiGroup } from "./settings/AiGroup";
import { AppGroup } from "./settings/AppGroup";
import { CubeGroup } from "./settings/CubeGroup";
import { DeviceGroup } from "./settings/DeviceGroup";
import { GameGroup } from "./settings/GameGroup";
import { TestGroup } from "./settings/TestGroup";
import "./SettingsScreen.css";

// 설정(시안 settings()): 왼쪽에 묶음 이름, 오른쪽에 그 묶음의 줄. 열린 묶음은 ?group=cube|device|ai|app|game|test이고 없으면 큐브 동작이다.
// 값 · 조작 · 거절은 묶음마다 api를 직접 부르고, 거절은 알림 글로 알린다. 결과는 스냅샷으로 온다.
const GROUPS = [
  ["cube", "큐브 동작", CubeGroup],
  ["device", "장치", DeviceGroup],
  ["ai", "AI", AiGroup],
  ["app", "앱", AppGroup],
  ["game", "게임", GameGroup],
  ["test", "테스트", TestGroup],
] as const;

export function SettingsScreen() {
  const { snapshot: s, api, toast } = useOutletContext<LayoutContext>();
  const [params, setParams] = useSearchParams();
  const [key, name, Group] = GROUPS.find(([k]) => k === params.get("group")) ?? GROUPS[0];
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  useGlide(nav, '[aria-current="true"]');

  // 화면이 열릴 때는 묶음 이름과 줄이 차례로 올라오고, 묶음을 바꾸면 줄만 올라온다(시안 move)
  const first = useRef(true);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const nav = first.current;
    first.current = false;
    if (nav) rise(el.querySelectorAll(".sg button"));
    rise(el.querySelectorAll(".sp > *"), nav ? 60 : 0);
    el.querySelector(".sp")?.scrollTo?.(0, 0);
  }, [key]);

  return (
    <div ref={root} className="set">
      <h1 className="sr-only">설정</h1>
      <nav ref={nav} className="sg" aria-label="설정 묶음">
        {GROUPS.map(([k, text]) => (
          <button
            key={k}
            type="button"
            aria-current={k === key}
            onClick={() => setParams({ group: k }, { replace: true })}
          >
            {text}
          </button>
        ))}
      </nav>
      <section className="sp">
        <h2>{name}</h2>
        <Group s={s} api={api} toast={toast} fail={(e) => toast(errText(e))} />
      </section>
    </div>
  );
}
