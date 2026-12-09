import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import { windowAppPic, windowChoices, type Cube, type Snapshot } from "@cubespace/protocol";
import { LedIcon } from "../../cube/LedIcon";
import { ICON_ROWS, picPixels, toPixels } from "../../cube/led";
import type { LayoutContext } from "../../layout/AppLayout";
import { errText } from "../../model/errText";
import { rise } from "../../parts/motion";

// 큐브 정보 창의 창 변경(프리셋 변경과 같은 자리 · 모양): 큐브를 돌려 고를 때와 같은 후보 창 + 묶지 않음.
// 줄을 누르면 그 창으로 바꾸고(앞 창은 최소화) 닫는다. 취소 · Esc로 닫는다
export function WindowBar({ s, target, onClose }: { s: Snapshot; target: Cube; onClose: () => void }) {
  const { api, toast } = useOutletContext<LayoutContext>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const choices = windowChoices(s, target);
  useEffect(() => {
    if (!ref.current) return;
    rise(ref.current.querySelectorAll(".prow"), 200, 30);
    const button =
      ref.current.querySelector<HTMLButtonElement>('.prow[aria-current="true"]') ??
      ref.current.querySelector<HTMLButtonElement>(".prow");
    button?.focus();
  }, [target.mac4]);

  async function choose(id: string | null, title: string) {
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

  const icon = (w: Snapshot["windows"][number]) => {
    const pic = windowAppPic(s.led.apps, w, s.appIconCatalog);
    return <LedIcon pixels={pic ? picPixels(pic) : toPixels(ICON_ROWS.frame)} size={22} />;
  };

  return (
    <aside
      className="pside choosing-preset"
      aria-label={`큐브 ${target.name} 창 변경`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) onClose();
      }}
    >
      <div ref={ref} className="pscroll">
        <div className="psh">
          묶을 창<i>{choices.length}</i>
          <button className="btn sm ghost preset-cancel" type="button" disabled={busy} onClick={onClose}>
            취소
          </button>
        </div>
        <ul className="plist">
          {choices.length === 0 && <li className="pnone">고를 수 있는 창이 없어요. 창을 열면 여기에 나와요.</li>}
          {choices.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                className="prow"
                aria-current={target.window === w.id || undefined}
                disabled={busy}
                onClick={() => void choose(w.id, w.title || w.app)}
              >
                {icon(w)}
                <b>{w.title || w.app}</b>
                <span className="pmeta">
                  {w.app}
                  {w.status === "minimized" && " · 최소화됨"}
                </span>
              </button>
            </li>
          ))}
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
        </ul>
      </div>
    </aside>
  );
}
