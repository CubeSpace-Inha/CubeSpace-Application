import { providerName } from "../../model/provider";
import type { PresetRow } from "../../model/presets";
import { CubeChips } from "./CubeChips";

// 프리셋 줄에 마우스를 올리면 뜨는 말풍선 안(시안 hovPreset()): 틀과 판, 과정 넷과 맡는 AI, 담긴 큐브와 범위(지금 줄에는 "지금").
export function PresetHover({ row }: { row: PresetRow }) {
  const { u, frame, holders } = row;
  return (
    <>
      <div className="thead">
        <b>{u.name}</b>
        <span>{frame} 틀</span>
        <span className="ver">{u.version}판</span>
      </div>
      <ol className="pst">
        {u.stages.map((st) => (
          <li key={st.key}>
            <b>{st.title}</b>
            <small>{providerName(st.provider)}</small>
          </li>
        ))}
      </ol>
      <div className="pcl">
        {holders.length ? (
          <CubeChips holders={holders} showNow />
        ) : (
          "쓰지 않는 프리셋이에요. 어느 큐브의 전환 목록에도 없어요"
        )}
      </div>
    </>
  );
}
