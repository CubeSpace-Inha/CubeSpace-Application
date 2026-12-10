import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router";
import type { Cube, CubeMode } from "@cubespace/protocol";
import type { LayoutContext } from "../layout/AppLayout";
import { usePresetDrag } from "../hooks/usePresetDrag";
import { useWindowDrag } from "../hooks/useWindowDrag";
import { dropCalls } from "../model/dragDrop";
import { cubeView } from "../model/devices";
import { errText } from "../model/errText";
import { presetGroups } from "../model/presets";
import { zones } from "../model/zones";
import { Hover } from "../parts/Hover";
import { CubeHover } from "./now/CubeHover";
import { CubePop } from "./now/CubePop";
import { Desk } from "./now/Desk";
import { NowUi } from "./now/NowUi";
import { PadPop } from "./now/PadPop";
import { PcPop } from "./now/PcPop";
import { PresetBar } from "./now/PresetBar";
import { WindowBar } from "./now/WindowBar";
import { PresetHover } from "./now/PresetHover";
import { Rail } from "./now/Rail";
import { Verdict } from "./now/Verdict";
import { DeviceGallery } from "./now/DeviceGallery";
import { NavIcon } from "../layout/NavIcon";
import { Seg } from "../parts/Seg";
import "./NowScreen.css";

const HOVER_MS = 130; // 올린 뒤 말풍선이 뜨기까지(시안 arm())
const FIND_MS = 2300; // 깜빡이기로 윗면이 깜빡이는 시간

const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
};

// 지금(시안 home()): 판정 문장 · 연결 줄 · 책상 한 판, 오른쪽 프리셋 바. 장치를 누르면 그 아래에 작은 창이 뜬다.
// 처음 열릴 때만 한 장면이 재생된다(.play): 글자가 서고, 선이 그어지고, 장치가 튀어 오르고, 큐브가 내려앉는다. 1.8초 뒤 뗀다.
export function NowScreen() {
  const { snapshot: s, api, toast, shell } = useOutletContext<LayoutContext>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const desk = params.get("view") === "desk";
  const [collapsed, setCollapsed] = useState(false);
  const drag = usePresetDrag(s, api, toast);
  const winDrag = useWindowDrag(s, api, toast);
  // 오른쪽 바에 보일 목록: 프리셋 또는 창(둘 다 줄을 큐브에 끌어다 놓아 배정한다)
  const [side, setSide] = useState<"preset" | "window">("preset");
  const [play, setPlay] = useState(true);
  const [open, setOpen] = useState<{ key: string; anchor: HTMLElement } | null>(null); // key: "pc" · "pad" · 큐브 이름
  const [targetMac, setTargetMac] = useState<string | null>(null);
  const target = s.cubes.find((c) => c.mac4 === targetMac);
  // 창 변경 중인 큐브(오른쪽 바가 프리셋 대신 창 목록). 창 모드에서만
  const [winTargetMac, setWinTargetMac] = useState<string | null>(null);
  const winTarget = s.cubes.find((c) => c.mac4 === winTargetMac && c.mode === "window");
  const presetsCollapsed = !desk && collapsed && !target && !winTarget;
  const pop = open?.key ?? null;
  const [hov, setHov] = useState<HTMLElement | null>(null);
  const [hot, setHot] = useState(""); // 밝힐 큐브 이름들(띄어쓰기로 잇는다)
  const [finding, setFinding] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const hovEl = useRef<HTMLElement | null>(null);
  const hovTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const findTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const t = setTimeout(() => setPlay(false), 1800);
    return () => {
      clearTimeout(t);
      clearTimeout(hovTimer.current);
      clearTimeout(findTimer.current);
    };
  }, []);

  const hide = useCallback(() => {
    clearTimeout(hovTimer.current);
    hovEl.current = null;
    setHov(null);
  }, []);
  const close = useCallback(() => {
    setOpen(null);
    hide();
  }, [hide]);
  // 창이 떠 있는 동안 Esc와 바깥 누름으로 닫는다
  useEffect(() => {
    if (!pop) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const press = (e: Event) => {
      if (!(e.target as Element).closest?.(".pop, button[data-dev], button[data-cube]")) close();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("click", press);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("click", press);
    };
  }, [pop, close]);

  const views = s.cubes.map((c) => cubeView(s, c));
  // 패드가 PC와 끊기면 창 자리 테두리는 켜지 않는다
  const zs = s.pad.session === "up" ? zones(s) : [];
  // 끄는 프리셋을 놓을 수 있는 큐브(이미 전체 과정으로 담긴 큐브는 아니다)
  const dropOn =
    drag.id && drag.over && typeof drag.over === "object" && dropCalls(s, drag.id, drag.over).add
      ? drag.overName
      : winDrag.on
        ? winDrag.overName
        : null;
  const ui = useMemo(
    () => ({ hot: new Set(hot.split(" ").filter(Boolean)), sel: pop, finding, over: dropOn }),
    [hot, pop, finding, dropOn],
  );

  // 끄는 동안에는 말풍선을 띄우지 않는다
  if ((drag.on || winDrag.on) && hov) setHov(null);

  const arm = (el: HTMLElement, now = false) => {
    if (drag.on || winDrag.on) return;
    if (hovEl.current === el && !now) return;
    clearTimeout(hovTimer.current);
    hovEl.current = el;
    const show = () => hovEl.current === el && el.isConnected && setHov(el);
    if (now) show();
    else hovTimer.current = setTimeout(show, HOVER_MS);
  };
  const over = (e: MouseEvent) => {
    const t = e.target as Element;
    const pe = t.closest<HTMLElement>("[data-preset]");
    if (pe) {
      setHot(pe.dataset.cubes ?? "");
      return arm(pe);
    }
    const el = t.closest<HTMLElement>("[data-cube]");
    if (!el) return;
    setHot(el.dataset.cube!);
    if (el.matches("button")) arm(el);
  };
  const out = (e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-preset], [data-cube]");
    if (!el || el.contains(e.relatedTarget as Node | null)) return;
    setHot("");
    if (hovEl.current === el) hide();
  };
  const focus = (e: React.FocusEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-preset], button[data-cube]");
    if (el && focusVisible(el)) arm(el, true);
  };
  const blur = (e: React.FocusEvent) => {
    if (hovEl.current && hovEl.current.contains(e.target)) hide();
  };
  const click = (e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("button[data-dev], button[data-cube]");
    if (!el) return;
    setTargetMac(null);
    setWinTargetMac(null);
    const key = el.dataset.dev ?? el.dataset.cube!;
    hide();
    // 연결 줄의 칸을 다시 누르면 닫히고, 책상 위 큐브를 누르면 그대로 떠 있는다
    if (!desk) {
      setOpen((o) => (o?.key === key ? null : { key, anchor: el }));
      return;
    }
    const anchor = root.current?.querySelector<HTMLElement>(`.node[data-dev="${key}"]`);
    setOpen((o) => (!anchor || (o?.key === key && !el.classList.contains("cube")) ? null : { key, anchor }));
  };

  const find = (c: Cube) =>
    api.findCube(c.slot).then(
      () => {
        setFinding(c.name);
        toast(`큐브 ${c.name}의 윗면이 깜빡여요`);
        clearTimeout(findTimer.current);
        findTimer.current = setTimeout(() => setFinding(null), FIND_MS);
      },
      () => toast(`큐브 ${c.name}와 연결이 끊겨 있어 찾을 수 없어요`),
    );
  // 큐브를 두 번 누르면 정보 창 없이 바로 깜빡인다(설정의 깜빡이기와 같다). 앞의 두 click이 연 창은 닫는다
  const dblclick = (e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("button[data-cube]");
    const c = el && s.cubes.find((x) => x.name === el.dataset.cube);
    if (!c) return;
    hide();
    setOpen(null);
    void find(c);
  };
  // 오른쪽 바를 닫으면 그 큐브의 연결 줄 칸으로 초점을 돌려준다
  const focusDev = (name: string) =>
    Array.from(root.current?.querySelectorAll<HTMLElement>("button[data-dev]") ?? [])
      .find((el) => el.dataset.dev === name)
      ?.focus();
  // AI 줄을 고르면 바뀐 모드만이 아니라 AI 창도 바로 보인다. 이미 AI 모드라 창을 X로 닫아 둔 경우도 다시 연다.
  // 창이 아직 없으면(방금 AI 모드로 바뀌어 곧 만들어지는 중) main이 아무 일도 하지 않고, 만들어질 때 저절로 뜬다
  const setMode = (c: Cube, mode: CubeMode) =>
    api
      .setMode(c.slot, mode)
      .then(() => (mode === "ai" && c.xy ? shell?.openAiWindow(c.slot) : undefined))
      .catch((e: unknown) => toast(errText(e)));

  const popCube = pop && s.cubes.find((c) => c.name === pop);
  const sideTabs = (
    <Seg
      label="오른쪽 목록"
      options={[
        ["preset", "프리셋"],
        ["window", "창"],
      ]}
      value={side}
      onChange={setSide}
    />
  );
  const popAnchor = open?.anchor;
  const hovPreset = hov?.dataset.preset;
  const hovRow = hovPreset
    ? [...presetGroups(s).used, ...presetGroups(s).unused].find((r) => r.u.id === hovPreset)
    : null;
  const hovCube = hov?.dataset.cube ? s.cubes.find((c) => c.name === hov.dataset.cube) : null;
  return (
    <NowUi.Provider value={ui}>
      <h1 className="sr-only">지금</h1>
      <div
        ref={root}
        className={desk ? "homew" : "current-gallery"}
        onMouseOver={over}
        onMouseOut={out}
        onFocus={focus}
        onBlur={blur}
        onClick={click}
        onDoubleClick={dblclick}
      >
        {desk && (
          <div className={play ? "home play" : "home"}>
            <Verdict snapshot={s} shell={shell} toast={toast} />
            <Rail s={s} views={views} zs={zs} />
            <Desk s={s} views={views} zs={zs} />
          </div>
        )}
        <div className={desk ? "desk-sidebar" : `gallery-layout ${presetsCollapsed ? "is-collapsed" : ""}`}>
          {!desk && <DeviceGallery s={s} onAdd={() => void navigate("/settings?group=device")} />}
          <div className={desk ? undefined : "preset-shell"}>
            {!desk && (
              <button
                type="button"
                className="preset-toggle"
                aria-expanded={!presetsCollapsed}
                aria-controls="home-presets"
                aria-label={presetsCollapsed ? "프리셋 펼치기" : "프리셋 접기"}
                disabled={!!target || !!winTarget}
                onClick={() => setCollapsed((value) => !value)}
              >
                <span>프리셋</span>
                <NavIcon name="panel" />
              </button>
            )}
            <div id="home-presets" inert={presetsCollapsed} aria-hidden={presetsCollapsed || undefined}>
              {winTarget ? (
                <WindowBar
                  s={s}
                  target={winTarget}
                  onClose={() => {
                    setWinTargetMac(null);
                    focusDev(winTarget.name);
                  }}
                />
              ) : side === "window" && !target ? (
                <WindowBar s={s} drag={winDrag} head={sideTabs} onClose={() => {}} />
              ) : (
                <PresetBar
                  s={s}
                  drag={drag}
                  head={target ? undefined : sideTabs}
                  target={target}
                  onClose={() => {
                    setTargetMac(null);
                    if (target) focusDev(target.name);
                  }}
                />
              )}
            </div>
          </div>
        </div>
        {popAnchor && pop === "pc" && <PcPop s={s} anchor={popAnchor} onClose={close} />}
        {popAnchor && pop === "pad" && (
          <PadPop
            s={s}
            anchor={popAnchor}
            onClose={close}
            onSettings={() => navigate({ pathname: "/settings", search: "?group=device" })}
          />
        )}
        {popAnchor && popCube && (
          <CubePop
            key={popCube.name}
            s={s}
            c={popCube}
            anchor={popAnchor}
            onClose={close}
            onMode={(m) => void setMode(popCube, m)}
            onFind={() => void find(popCube)}
            onOpenAi={
              shell
                ? () => {
                    close();
                    void shell.openAiWindow(popCube.slot).catch((e: unknown) => toast(errText(e)));
                  }
                : undefined
            }
            onPresets={() => {
              close();
              setWinTargetMac(null);
              setTargetMac(popCube.mac4);
            }}
            onWindows={() => {
              close();
              setTargetMac(null);
              setWinTargetMac(popCube.mac4);
            }}
          />
        )}
        {hov && !target && !winTarget && !pop && hovRow && (
          <Hover anchor={hov}>
            <PresetHover row={hovRow} />
          </Hover>
        )}
        {desk && hov && !target && !winTarget && !pop && hovCube && !hovRow && (
          <Hover anchor={hov}>
            <CubeHover s={s} c={hovCube} />
          </Hover>
        )}
      </div>
    </NowUi.Provider>
  );
}
