import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

export type LongDragOpts = {
  holdMs: number; // 누르고 있어야 끌기가 시작되는 시간
  slop: number; // 이 안에 이만큼(px) 넘게 움직이면 끌기가 아니다
  onDrop: (target: Element | null, key: string, y: number) => void; // key는 start에 준 줄의 이름
  onCancel: () => void;
};

// 꾹 눌러 끌기(시안 pointerdown · pointermove · pointerup). start(e, key)를 줄의 onPointerDown에 달면,
// holdMs 동안 누르고 있을 때 끌기가 시작되고(phase "drag") 놓은 자리의 요소를 onDrop에 준다. 마우스는 누른 채 움직여도 바로 끌 수 있다.
// 끌고 난 뒤 따라오는 click은 swallow(줄의 onClickCapture)가 한 번 삼킨다. Esc와 pointercancel은 onCancel.
export function useLongDrag(opts: LongDragOpts) {
  const [now, setNow] = useState<{
    key: string;
    phase: "press" | "drag";
    x: number;
    y: number;
    at: Element | null;
  } | null>(null);
  const o = useRef(opts);
  useEffect(() => {
    o.current = opts;
  });
  const off = useRef<(() => void) | null>(null);
  const skip = useRef(false);
  useEffect(() => () => off.current?.(), []);

  const start = useCallback((e: PointerEvent, key: string) => {
    if (e.button) return; // 주 단추(0)만
    off.current?.();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let on = false;
    let x = x0;
    let y = y0;
    const under = () => document.elementFromPoint?.(x, y) ?? null;
    const end = () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("keydown", esc);
      off.current = null;
      setNow(null);
    };
    const begin = () => {
      clearTimeout(timer);
      on = true;
      skip.current = true;
      setNow({ key, phase: "drag", x, y, at: under() });
    };
    const timer = setTimeout(begin, o.current.holdMs);
    const move = (ev: globalThis.PointerEvent) => {
      x = ev.clientX;
      y = ev.clientY;
      if (on) setNow({ key, phase: "drag", x, y, at: under() });
      else if (Math.hypot(x - x0, y - y0) > o.current.slop) {
        if (e.pointerType === "touch") end();
        else begin();
      }
    };
    const up = (ev: globalThis.PointerEvent) => {
      x = ev.clientX ?? x;
      y = ev.clientY ?? y;
      const target = on ? under() : null;
      end();
      if (on) {
        o.current.onDrop(target, key, y);
        setTimeout(() => {
          skip.current = false;
        });
      }
    };
    const reset = () => setTimeout(() => (skip.current = false));
    const cancel = () => {
      const was = on;
      end();
      if (was) {
        o.current.onCancel();
        reset(); // pointercancel: 따라오는 click이 없다
      }
    };
    // Esc: 손은 아직 누르고 있으니 뗄 때까지 기다렸다가 따라오는 click을 삼킨 뒤 푼다
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      const was = on;
      end();
      if (!was) return;
      o.current.onCancel();
      document.addEventListener("pointerup", reset, { once: true });
    };
    off.current = end;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("keydown", esc);
    setNow({ key, phase: "press", x, y, at: null });
  }, []);

  const swallow = useCallback((e: MouseEvent) => {
    if (!skip.current) return;
    skip.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return { now, start, swallow };
}
