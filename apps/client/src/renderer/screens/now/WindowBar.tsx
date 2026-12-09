import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOutletContext } from "react-router";
import { pickable, windowAppPic, windowChoices, windowName, type Cube, type Snapshot } from "@cubespace/protocol";
import { LedIcon } from "../../cube/LedIcon";
import { ICON_ROWS, picPixels, toPixels } from "../../cube/led";
import type { WindowDrag } from "../../hooks/useWindowDrag";
import type { LayoutContext } from "../../layout/AppLayout";
import { errText } from "../../model/errText";
import { rise } from "../../parts/motion";

type Win = Snapshot["windows"][number];

// 홈 오른쪽 바의 창 목록(프리셋 바와 같은 자리 · 모양).
// target이 없으면 둘러보기: 고르기 후보 창을 모두 보이고, 줄을 꾹 눌러 큐브 그림에 끌어다 놓으면 그 큐브에 묶는다(프리셋 끌기와 같다).
// target이 있으면 큐브 정보 창의 창 변경: 그 큐브에 묶을 수 있는 창 + 묶지 않음. 줄을 누르면 바꾸고(앞 창은 최소화) 닫는다. 취소 · Esc로 닫는다
export function WindowBar({
  s,
  target,
  drag,
  head,
  onClose,
}: {
  s: Snapshot;
  target?: Cube;
  drag?: WindowDrag;
  head?: ReactNode;
  onClose: () => void;
}) {
  const { api, toast } = useOutletContext<LayoutContext>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const choices = target ? windowChoices(s, target) : s.windows.filter((w) => pickable(s, w));
  const dragged = drag?.on ? s.windows.find((w) => w.id === drag.id) : undefined;
  const targetMac = target?.mac4;
  useEffect(() => {
    if (!ref.current) return;
    rise(ref.current.querySelectorAll(".prow"), 200, 30);
    if (!targetMac) return;
    const button =
      ref.current.querySelector<HTMLButtonElement>('.prow[aria-current="true"]') ??
      ref.current.querySelector<HTMLButtonElement>(".prow");
    button?.focus();
  }, [targetMac]);

  async function choose(id: string | null, title: string) {
    if (!target) return;
    setBusy(true);
    try {
      await api.setCubeWindow(target.slot, id);
      toast(id === null ? `큐브 ${target.name}의 창을 풀었어요` : `큐브 ${target.name}의 창을 ${title}(으)로 바꿨어요`);
      onClose();
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const icon = (w: Win, size = 22) => {
    const pic = windowAppPic(s.led.apps, w, s.appIconCatalog);
    return <LedIcon pixels={pic ? picPixels(pic) : toPixels(ICON_ROWS.frame)} size={size} />;
  };

  // 앱 이름 줄(제목과 같으면 뺀다) · 최소화됨. 둘 다 없으면 줄을 두지 않는다
  const meta = (sub: string, min: boolean) =>
    (sub || min) && <span className="pmeta">{[sub, min && "최소화됨"].filter(Boolean).join(" · ")}</span>;

  const row = (w: Win) => {
    const { title, sub } = windowName(w);
    if (target)
      return (
        <li key={w.id}>
          <button
            type="button"
            className="prow"
            aria-current={target.window === w.id || undefined}
            disabled={busy}
            onClick={() => void choose(w.id, title)}
          >
            {icon(w)}
            <b>{title}</b>
            {meta(sub, w.status === "minimized")}
          </button>
        </li>
      );
    const cls = ["prow", drag?.id === w.id && (drag.on ? "dsrc" : "press")].filter(Boolean).join(" ");
    return (
      <li key={w.id}>
        <button
          type="button"
          className={cls}
          data-window={w.id}
          data-cubes={w.owner ?? ""}
          aria-label={`${title} 창, ${w.owner ? `큐브 ${w.owner}에 묶임` : "묶인 큐브 없음"}. 꾹 눌러 큐브에 끌어다 놓으면 묶어요`}
          {...drag?.rowProps(w.id)}
        >
          {icon(w)}
          <b>{title}</b>
          {meta(sub, w.status === "minimized")}
          {w.owner && (
            <span className="pcus">
              <span className="pcu">큐브 {w.owner}</span>
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <aside
      className={target ? "pside choosing-preset" : "pside"}
      aria-label={target ? `큐브 ${target.name} 창 변경` : "창"}
      onKeyDown={(e) => {
        if (target && e.key === "Escape" && !busy) onClose();
      }}
    >
      <div ref={ref} className="pscroll">
        {head}
        <div className="psh">
          {target ? "묶을 창" : "열린 창"}
          <i>{choices.length}</i>
          {target && (
            <button className="btn sm ghost preset-cancel" type="button" disabled={busy} onClick={onClose}>
              취소
            </button>
          )}
        </div>
        <ul className="plist">
          {choices.length === 0 && <li className="pnone">고를 수 있는 창이 없어요. 창을 열면 여기에 나와요.</li>}
          {choices.map(row)}
          {target && (
            <li>
              <button
                type="button"
                className="prow"
                aria-current={target.window === null || undefined}
                disabled={busy}
                onClick={() => void choose(null, "")}
              >
                <span className="pempty" aria-hidden="true" />
                <b>묶지 않음</b>
                <span className="pmeta">큐브를 놓아도 창을 배치하지 않아요</span>
              </button>
            </li>
          )}
        </ul>
      </div>
      {dragged &&
        drag &&
        createPortal(
          <div className="dghost" style={{ translate: `${drag.x + 10}px ${drag.y + 16}px` }} aria-hidden="true">
            <span>
              {icon(dragged, 20)}
              {windowName(dragged).title}
            </span>
          </div>,
          document.body,
        )}
    </aside>
  );
}
