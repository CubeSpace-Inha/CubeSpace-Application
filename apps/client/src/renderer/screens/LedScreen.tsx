import { useState } from "react";
import { useOutletContext } from "react-router";
import type { LayoutContext } from "../layout/AppLayout";
import { LedEditor, DEFAULT_MEMO } from "../parts/LedEditor";
import type { LedPick } from "../model/ledList";
import { LedHead } from "./led/LedHead";
import { LedStatus } from "./led/LedStatus";
import { LedList } from "./led/LedList";
import "./LedScreen.css";

// LED 메뉴: 왼쪽에 탭 · 큐브 칸 격자, 오른쪽에 고른 것의 머리와 편집기. 결과는 스냅샷으로 온다
export function LedScreen() {
  const { snapshot: s, api } = useOutletContext<LayoutContext>();
  const [pick, setPick] = useState<LedPick>({ kind: "scene", scene: 1 });
  const [memo, setMemo] = useState(DEFAULT_MEMO); // 항목을 바꿔도 앞 장 흐리게는 그대로
  const resend = () => void api.resendScenes();
  // 편집기는 initial 참조가 바뀔 때만 새로 시작하므로 스냅샷의 값을 그대로 넘긴다
  const initial = (pick.kind === "scene" ? s.led.scenes[pick.scene] : s.led.apps[pick.app]) ?? null;
  const save = (p: Parameters<typeof api.setScenePic>[1]) =>
    void (pick.kind === "scene" ? api.setScenePic(pick.scene, p) : api.setAppPic(pick.app, p));

  return (
    <div className="led">
      <LedList s={s} pick={pick} onPick={setPick} onResend={resend} />
      <section className="ledMain" aria-label="편집">
        <LedEditor
          layout="screen"
          head={<LedHead s={s} pick={pick} />}
          status={<LedStatus s={s} pick={pick} onRetry={resend} />}
          key={pick.kind === "scene" ? `s${pick.scene}` : `a${pick.app}`} // 그림 없는 두 항목(null)을 오가도 새로 시작하게
          initial={initial}
          onSave={save}
          onReset={() => save(null)}
          memo={memo}
          onMemo={setMemo}
        />
      </section>
    </div>
  );
}
