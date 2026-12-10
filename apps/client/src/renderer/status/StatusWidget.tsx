import { useLayoutEffect, useRef, type CSSProperties } from "react";
import cubeIcon from "../assets/widget-cube.png";
import { widgetSize, type DeviceStatus } from "../../main/deviceStatus";
import { useTheme } from "../hooks/useTheme";
import { cubeModels, padModel } from "../model/deviceModels";
import { SLOTS } from "../model/pairing";
import { Battery } from "../parts/Battery";

// 큐브 마크 색으로 연결 상태를 보여 준다. 따로 아이콘을 두지 않는다.
function markState(status: DeviceStatus) {
  if (status.state === "up") return "up";
  if (status.state === "waiting") return "wait";
  return status.title === "패드 연결 끊김" ? "pad" : "service";
}

export function StatusWidget({
  status,
  expanded,
  revision,
  compact,
  toggle,
  drag,
  menu,
}: {
  status: DeviceStatus;
  expanded: boolean;
  revision: number;
  compact(revision: number): void;
  toggle(): void;
  drag?(phase: "start" | "move" | "end"): void;
  menu?(): void;
}) {
  useTheme();
  const capsule = useRef<HTMLElement>(null);
  // 누른 자리와 끌었는지. 4px 넘게 움직이면 옮기기로 보고 뒤따르는 click으로 펼치지 않는다.
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    if (expanded || !revision || !capsule.current) return;
    let current = true;
    // 실제 전환이 끝난 뒤 네이티브 창을 줄인다. 동작 줄이기에서는 즉시 완료된다.
    const transitions = capsule.current.getAnimations().map((animation) => animation.finished);
    void Promise.allSettled(transitions).then(() => {
      if (current) compact(revision);
    });
    return () => {
      current = false;
    };
  }, [expanded, revision, compact]);
  const { cubes } = status;
  const { cols, rows } = widgetSize(cubes.length);
  return (
    <main
      ref={capsule}
      className={["status-widget", expanded && "open", rows === 2 && "rows-2"].filter(Boolean).join(" ")}
      style={{ "--cols": cols } as CSSProperties}
      onContextMenu={(e) => {
        e.preventDefault();
        menu?.();
      }}
    >
      <button
        className={drag ? "widget-toggle movable" : "widget-toggle"}
        type="button"
        onClick={() => {
          if (dragged.current) dragged.current = false;
          else toggle();
        }}
        onPointerDown={(e) => {
          if (!drag || e.button !== 0) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          press.current = { x: e.screenX, y: e.screenY, moved: false };
          dragged.current = false;
          drag("start");
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (!drag || !p) return;
          if (!p.moved && Math.hypot(e.screenX - p.x, e.screenY - p.y) < 4) return;
          p.moved = true;
          drag("move");
        }}
        onPointerUp={() => {
          if (!drag || !press.current) return;
          dragged.current = press.current.moved;
          press.current = null;
          drag("end");
        }}
        // 창이 포인터를 뺏기는 등 끌기가 취소되면 끝낸다. 아니면 버튼을 뗀 뒤에도 위젯이 포인터를 따라온다
        onPointerCancel={() => {
          if (!drag || !press.current) return;
          press.current = null;
          drag("end");
        }}
        aria-label={expanded ? "장치 상태 접기" : "장치 상태 보기"}
        aria-expanded={expanded}
        aria-controls="details"
        aria-describedby="signals"
      >
        <span className="widget-mark" data-state={markState(status)} style={{ maskImage: `url(${cubeIcon})` }} />
        <strong aria-hidden={!expanded}>{status.title}</strong>
        <span
          id="signals"
          className="slot-lights"
          role="img"
          aria-label={[status.title, status.subtitle].filter(Boolean).join(", ")}
        >
          <b className={status.state === "up" ? "on" : ""} />
          {SLOTS.map((slot) => (
            <i key={slot} className={cubes.some((c) => c.slot === slot && c.linked) ? "on" : ""} />
          ))}
        </span>
      </button>
      <ul id="details" aria-label="장치 상태" aria-hidden={!expanded}>
        <li>
          <img className={status.state === "up" ? "" : "dim"} src={padModel} alt="패드 모델" draggable={false} />
          <strong>Pad</strong>
          <small>
            {status.state === "up"
              ? "USB 연결됨"
              : status.state === "waiting"
                ? "확인 중"
                : status.title === "패드 연결 끊김"
                  ? "USB 연결 끊김"
                  : "연결 미확인"}
          </small>
        </li>
        {cubes.map((c, i) => (
          <li key={c.slot}>
            <img
              className={c.linked ? "" : "dim"}
              src={cubeModels[i % cubeModels.length]}
              alt={c.name + " 모델"}
              draggable={false}
            />
            <strong title={c.name}>{c.name}</strong>
            {c.pct === null ? (
              <small>잔량 미확인</small>
            ) : c.linked ? (
              <Battery pct={c.pct} kind={c.kind} />
            ) : (
              <small>마지막 {c.pct}%</small>
            )}
            {(!c.linked || c.kind === "chg" || c.kind === "hold") && <small>{c.text}</small>}
          </li>
        ))}
      </ul>
    </main>
  );
}
