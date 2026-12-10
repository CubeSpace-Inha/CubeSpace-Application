// 임시(테스트): 큐브 없이 프리셋 실행. 하드웨어 철칙 예외라 출시 전 제거
import { useState } from "react";
import type { CubeSpaceApi, Snapshot, Usage } from "@cubespace/protocol";
import { errText } from "../../model/errText";

// 개발 빌드에서만: 이 프리셋을 담은 첫 큐브에 할 일을 바로 시킨다
export function DevRun({
  s,
  api,
  usage,
  toast,
}: {
  s: Snapshot;
  api: CubeSpaceApi;
  usage: Usage;
  toast: (text: string) => void;
}) {
  const [task, setTask] = useState("");
  // 코어는 큐브의 현재 줄(current)의 프리셋을 실행하므로, 이 프리셋을 지금 줄로 둔 큐브만 고른다
  const cube = s.cubes.find((c) => c.settings[c.current]?.usage === usage.id);
  const held = s.cubes.some((c) => c.settings.some((x) => x.usage === usage.id));
  const { model, effort } = usage.runSettings ?? {};
  const run = () => {
    if (!cube) return;
    void api.startAi(cube.slot, task, { ...(model && { model }), ...(effort && { effort }) }).then(
      () => setTask(""),
      (e) => toast(errText(e)),
    );
  };
  return (
    <div className="blk devRun" role="group" aria-label="테스트 실행">
      <h4>테스트 실행</h4>
      <small className="devRunHint">개발 빌드에서만 보여요</small>
      <div className="devRunRow">
        <input
          className="tin"
          aria-label="테스트로 시킬 일"
          value={task}
          disabled={!cube}
          onChange={(e) => setTask(e.target.value)}
        />
        <button type="button" className="btn sm" disabled={!cube || !task.trim()} onClick={run}>
          실행
        </button>
      </div>
      {!cube && (
        <small className="devRunHint">
          {held ? "이 프리셋을 지금 고른 큐브가 없어요" : "이 프리셋을 담은 큐브가 없어요"}
        </small>
      )}
    </div>
  );
}
