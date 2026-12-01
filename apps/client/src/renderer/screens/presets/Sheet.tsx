import { useState } from "react";
import { FRAMES, settingLabel, type Cube, type CubeSpaceApi, type Snapshot, type Usage } from "@cubespace/protocol";
import { frameIcon } from "../../model/held";
import { isUsed } from "../../model/presets";
import { Face } from "../../parts/Face";
import { Seg } from "../../parts/Seg";
import { LoadCubes } from "./LoadCubes";
import { StageDetail } from "./StageDetail";
import { StagePipe } from "./StagePipe";

const day = (ms: number) => `${new Date(ms).getMonth() + 1}월 ${new Date(ms).getDate()}일`;

// 프리셋 화면 오른쪽 칸(시안 sheet()의 저장한 프리셋 쪽): 머리 · 일하는 태도 · 과정 · 큐브에 담기와 지우기.
// 고른 과정과 지우기 준비는 이 칸이 쥐고(프리셋마다 새로 시작), 고른 범위는 화면이 쥔다.
export function Sheet({
  s,
  api,
  toast,
  preset: u,
  scope,
  onScope,
  onDeleted,
}: {
  s: Snapshot;
  api: CubeSpaceApi;
  toast: (text: string) => void;
  preset: Usage;
  scope: string;
  onScope: (key: string) => void;
  onDeleted: () => void;
}) {
  const [stage, setStage] = useState(0);
  const [armed, setArmed] = useState(false);
  const fail = (e: unknown) => toast(String(e));
  const range = u.stages.some((x) => x.key === scope) ? scope : "all";

  const toggle = (c: Cube, held: boolean) => {
    if (held) {
      // 이 큐브의 줄이 모두 빠지므로, 다른 큐브에 남아 있지 않으면 쓰지 않는 프리셋이 된다
      const left = s.cubes.some((x) => x.slot !== c.slot && x.settings.some((y) => y.usage === u.id));
      void api
        .removeCubeSetting(c.slot, u.id)
        .then(
          () => toast(`큐브 ${c.name}에서 ‘${u.name}’ 프리셋을 뺐어요${left ? "" : ". 이제 쓰지 않는 프리셋이에요"}`),
          fail,
        );
    } else {
      void api
        .addCubeSetting(c.slot, { usage: u.id, stage: range })
        .then(() => toast(`큐브 ${c.name}에 ‘${u.name}’ 프리셋을 담았어요. 범위는 ${settingLabel(u, range)}`), fail);
    }
  };
  const del = () => {
    if (!armed) return setArmed(true);
    void api.deleteUsage(u.id).then(() => {
      toast(`‘${u.name}’ 프리셋을 지웠어요. 담았던 큐브에서도 빠져요`);
      onDeleted();
    }, fail);
  };

  const st = u.stages[Math.min(stage, u.stages.length - 1)]!;
  return (
    <aside className="sheet" aria-label="프리셋">
      <div className="sh">
        <Face icon={frameIcon(u.frame)} />
        <div>
          <h2 className="nm">{u.name}</h2>
          <small>
            {isUsed(s, u.id) ? <i className="tag use">사용 중</i> : <i className="tag">쓰지 않음</i>}
            {FRAMES[u.frame].name} 틀
            <span>
              {u.version}판, {day(u.savedAt)} 저장
            </span>
          </small>
        </div>
      </div>
      <div className="blk">
        <h4>일하는 태도</h4>
        <div className="chips">
          {u.priorities.map((p) => (
            <span key={p} className="chipx ro">
              {p}
            </span>
          ))}
        </div>
      </div>
      <div className="blk">
        <h4>과정</h4>
        <StagePipe u={u} index={stage} onPick={setStage} />
        <StageDetail stage={st} skills={s.skills} />
      </div>
      <div className="blk">
        <h4>큐브에 담기</h4>
        <div className="scope">
          <Seg
            label="담을 범위"
            options={[["all", "전체 과정"], ...u.stages.map((x) => [x.key, x.title] as const)]}
            value={range}
            onChange={onScope}
          />
        </div>
        <LoadCubes s={s} u={u} onToggle={toggle} />
        <p className="note">
          담으면 그 큐브의 전환 목록에 들어가요. AI 모드에서 큐브를 돌리면 이 목록에서 골라요. 어느 큐브에도 담지 않은
          프리셋은 쓰지 않는 프리셋이에요.
        </p>
        <div className="acts">
          <button type="button" className={armed ? "btn sm ghost danger" : "btn sm ghost"} onClick={del}>
            {armed ? "한 번 더 누르면 지워요" : "프리셋 지우기"}
          </button>
        </div>
      </div>
    </aside>
  );
}
