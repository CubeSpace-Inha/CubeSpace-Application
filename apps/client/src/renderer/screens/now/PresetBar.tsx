import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useOutletContext } from "react-router";
import type { Cube, Snapshot, Usage } from "@cubespace/protocol";
import type { PresetDrag } from "../../hooks/usePresetDrag";
import { DragGhost } from "../../parts/DragGhost";
import { Face } from "../../parts/Face";
import { rise } from "../../parts/motion";
import { frameIcon } from "../../model/held";
import { presetGroups, type PresetRow } from "../../model/presets";
import { CubeChips } from "./CubeChips";
import type { LayoutContext } from "../../layout/AppLayout";
import { errText } from "../../model/errText";
import { NowUi } from "./NowUi";

// 지금 화면 오른쪽 바(시안 presetBar()): 큐브 전환 목록은 줄마다 이름 · 틀과 판 · 담긴 큐브와 범위, 보관함은 이름만 흐리게.
// 줄을 누르면 그 프리셋을 연 프리셋 화면으로 간다. 줄을 꾹 눌러 끌면 놓을 자리가 떠서 담고 뺄 수 있다. 같은 큐브를 가리키는 다른 칸에 올리면 이 줄도 밝아진다(hot).
export function PresetBar({
  s,
  drag,
  target,
  head,
  onClose,
}: {
  s: Snapshot;
  drag: PresetDrag;
  target?: Cube;
  head?: ReactNode; // 목록 위에 둘 것(홈의 프리셋 · 창 고르기)
  onClose: () => void;
}) {
  const { api, toast } = useOutletContext<LayoutContext>();
  const [busy, setBusy] = useState(false);
  const targetMac = target?.mac4;
  const [disclosure, setDisclosure] = useState<{ target?: string; usage: string | null }>({
    target: targetMac,
    usage: null,
  });
  if (disclosure.target !== targetMac) setDisclosure({ target: targetMac, usage: null });
  const expanded = disclosure.usage;
  const navigate = useNavigate();
  const { hot, sel } = useContext(NowUi);
  const ref = useRef<HTMLDivElement>(null);
  const { used, unused } = presetGroups(s);
  const dragged = drag.on ? s.usages.find((u) => u.id === drag.id) : undefined;
  // 화면이 열릴 때 줄이 0.2초 뒤부터 차례로 올라온다
  useEffect(() => {
    if (ref.current) rise(ref.current.querySelectorAll(".prow"), 200, 30);
  }, []);
  useEffect(() => {
    if (!targetMac) return;
    const button =
      ref.current?.querySelector<HTMLButtonElement>('.prow[aria-current="true"]') ??
      ref.current?.querySelector<HTMLButtonElement>(".prow, .pnone button");
    button?.focus();
  }, [targetMac]);
  useEffect(() => {
    if (!expanded) return;
    const group = ref.current?.querySelector(".preset-stages");
    const button = group?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? group?.querySelector("button");
    button?.focus();
  }, [expanded]);
  function open(u: Usage) {
    if (!target) {
      navigate({ pathname: "/presets", search: `?open=${u.id}` });
      return;
    }
    setDisclosure({ target: targetMac, usage: expanded === u.id ? null : u.id });
  }
  async function apply(u: Usage, stage: string) {
    if (!target || busy) return;
    const bar = ref.current;
    setBusy(true);
    try {
      await api.selectCubePreset(target.slot, u.id, stage);
      const scope = u.stages.find((item) => item.key === stage)?.title ?? "전체 과정";
      toast(`큐브 ${target.name}에 ‘${u.name}’ 적용 · ${scope}`);
      if (bar?.isConnected && bar.dataset.target === target.mac4) onClose();
    } catch (error) {
      toast(errText(error));
    } finally {
      setBusy(false);
    }
  }
  const row = ({ u, holders }: PresetRow, un: boolean) => {
    const current = target?.settings[target.current];
    const isOpen = !!target && expanded === u.id;
    const names = [...new Set(holders.map((h) => h.cube.name))];
    const label = un
      ? `${u.name} 프리셋, 쓰지 않음`
      : `${u.name} 프리셋, ${holders.length === 0 ? "현재 배정된 큐브 없음" : holders.map((h) => `큐브 ${h.cube.name}에 ${h.label}${h.now ? ", 지금" : ""}`).join(", ")}`;
    const cls = [
      "prow",
      un && "un",
      names.some((n) => n === sel || hot.has(n)) && "hot",
      drag.id === u.id && (drag.on ? "dsrc" : "press"),
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <li
        key={u.id}
        data-preset-row={u.id}
        data-insert-edge={drag.placement?.anchor === u.id ? drag.placement.edge : undefined}
      >
        <button
          type="button"
          className={cls}
          data-preset={u.id}
          data-cubes={names.join(" ")}
          aria-label={label}
          aria-current={target && current?.usage === u.id ? true : undefined}
          aria-expanded={target ? isOpen : undefined}
          aria-controls={isOpen ? `preset-stages-${u.id}` : undefined}
          disabled={!!target && busy}
          onClick={() => open(u)}
          {...drag.rowProps(u.id)}
        >
          <Face icon={frameIcon(u.frame)} tiny dim={un} />
          <b>{u.name}</b>
          {!un && (
            <span className="pmeta">
              {s.frames.find((f) => f.id === u.frame)?.name ?? u.frame} 템플릿 · v{u.version}
            </span>
          )}
          {holders.length > 0 && (
            <span className="pcus">
              <CubeChips holders={holders} />
            </span>
          )}
        </button>
        {isOpen && (
          <div id={`preset-stages-${u.id}`} role="group" aria-label={`${u.name} 실행 범위`} className="preset-stages">
            <button
              type="button"
              className="preset-all"
              aria-pressed={current?.usage === u.id && current.stage === "all"}
              aria-disabled={busy}
              onClick={() => void apply(u, "all")}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20">
                <path d="m3 7 7-4 7 4-7 4zM3 10l7 4 7-4M3 13l7 4 7-4" />
              </svg>
              전체 과정
            </button>
            <div className="preset-stage-line">
              {u.stages.map(({ key, title }, index) => (
                <button
                  key={key}
                  type="button"
                  aria-label={title}
                  aria-pressed={current?.usage === u.id && current.stage === key}
                  aria-disabled={busy}
                  onClick={() => void apply(u, key)}
                >
                  <i aria-hidden="true">{index + 1}</i>
                  <span>{title}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </li>
    );
  };
  return (
    <aside
      data-drop-over={drag.on && typeof drag.over === "string" ? drag.over : undefined}
      className={target ? "pside choosing-preset" : "pside"}
      aria-label={target ? `큐브 ${target.name} 프리셋 변경` : "프리셋"}
      onKeyDown={(e) => {
        if (!target) return;
        if (e.key === "Escape" && !busy && !drag.on) onClose();
        if (e.key !== "Tab") return;
        const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <div ref={ref} className="pscroll" data-target={target?.mac4}>
        {head}
        <div
          className="psh"
          data-preset-list="rotation"
          data-insert-edge={drag.over === "rotation" && drag.placement?.anchor === null ? "after" : undefined}
        >
          {s.usages.length ? (
            <>
              큐브 전환 목록<i>{used.length}</i>
            </>
          ) : (
            "프리셋"
          )}
          {target && (
            <button className="btn sm ghost preset-cancel" type="button" disabled={busy} onClick={onClose}>
              취소
            </button>
          )}
        </div>
        {s.usages.length === 0 ? (
          <>
            <ul className="plist">
              <li className="pnone">
                아직 저장한 프리셋이 없어요.
                <button type="button" className="btn sm" onClick={() => navigate("/presets")}>
                  프리셋 만들기
                </button>
              </li>
            </ul>
          </>
        ) : (
          <>
            <ul className="plist" data-preset-list="rotation">
              {used.length ? (
                used.map((r) => row(r, false))
              ) : (
                <li className="pnone">큐브 전환 목록이 비어 있어요. 보관함에서 프리셋을 추가할 수 있어요.</li>
              )}
            </ul>
            {(unused.length > 0 || dragged) && (
              <>
                <div
                  className="psh un"
                  data-preset-divider=""
                  data-preset-list="unused"
                  data-insert-edge={drag.over === "unused" && drag.placement?.anchor === null ? "after" : undefined}
                >
                  보관함<i>{unused.length}</i>
                </div>
                <ul className="plist" data-preset-list="unused">
                  {unused.map((r) => row(r, true))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      {dragged && <DragGhost u={dragged} x={drag.x} y={drag.y} />}
    </aside>
  );
}
