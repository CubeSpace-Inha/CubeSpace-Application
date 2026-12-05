import { useState } from "react";
import { useOutletContext } from "react-router";
import type { LayoutContext } from "../layout/AppLayout";
import { LedEditor } from "../parts/LedEditor";
import type { LedPick } from "../model/ledList";
import { LedList } from "./led/LedList";
import { SyncState } from "./led/SyncState";
import "./LedScreen.css";

// LED 메뉴: 왼쪽에 장면 묶음과 앱, 오른쪽에 고른 것의 편집기. 결과는 스냅샷으로 온다
export function LedScreen() {
  const { snapshot: s, api } = useOutletContext<LayoutContext>();
  const [pick, setPick] = useState<LedPick>({ kind: "scene", scene: 1 });
  // 편집기는 initial 참조가 바뀔 때만 새로 시작하므로 스냅샷의 값을 그대로 넘긴다
  const initial = (pick.kind === "scene" ? s.led.scenes[pick.scene] : s.led.apps[pick.app]) ?? null;
  const save = (p: Parameters<typeof api.setScenePic>[1]) =>
    void (pick.kind === "scene" ? api.setScenePic(pick.scene, p) : api.setAppPic(pick.app, p));

  return (
    <div className="set led">
      <LedList s={s} pick={pick} onPick={setPick} />
      <div className="sp ledMain">
        <div className="ledTop">
          <button type="button" className="btn sm" onClick={() => void api.resendScenes()}>
            모든 큐브에 다시 올리기
          </button>
        </div>
        <SyncState s={s} pick={pick} />
        <LedEditor
          key={pick.kind === "scene" ? `s${pick.scene}` : `a${pick.app}`} // 그림 없는 두 항목(null)을 오가도 새로 시작하게
          initial={initial}
          note={pick.kind === "scene" ? "지금은 펌웨어 기본 눈" : "지금은 기본 아이콘"}
          onSave={save}
          onReset={() => save(null)}
        />
      </div>
    </div>
  );
}
