import { useLayoutEffect, useRef } from "react";
import cubeIcon from "../assets/widget-cube.png";
import type { DeviceStatus } from "../../main/deviceStatus";
import { useTheme } from "../hooks/useTheme";
import { cubeModels, padModel } from "../model/deviceModels";
import { SLOTS } from "../model/pairing";
import { Battery } from "../parts/Battery";

export function StatusWidget({
  status,
  expanded,
  revision,
  compact,
  toggle,
}: {
  status: DeviceStatus;
  expanded: boolean;
  revision: number;
  compact(revision: number): void;
  toggle(): void;
}) {
  useTheme();
  const capsule = useRef<HTMLElement>(null);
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
  return (
    <main ref={capsule} className={expanded ? "status-widget open" : "status-widget"}>
      <button
        className="widget-toggle"
        type="button"
        onClick={toggle}
        aria-label={expanded ? "장치 상태 접기" : "장치 상태 보기"}
        aria-expanded={expanded}
        aria-controls="details"
        aria-describedby="signals"
      >
        <img src={cubeIcon} alt="" draggable={false} />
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
