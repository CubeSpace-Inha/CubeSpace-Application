import { LedIcon } from "./LedIcon";
export type Tool = "pen" | "erase" | "fill" | "pick";
const tools = [
  ["pen", "펜", "펜 (B)"],
  ["erase", "지우개", "지우개 (E)"],
  ["fill", "채우기", "채우기 (G)"],
  ["pick", "스포이트", "스포이트 (I, ⌥ 누르는 동안)"],
] as const;
export function LedTools({
  tool,
  mirror,
  onTool,
  onMirror,
}: {
  tool: Tool;
  mirror: boolean;
  onTool: (t: Tool) => void;
  onMirror: () => void;
}) {
  return (
    <div className="ledTools" role="toolbar" aria-label="그리기 도구" aria-orientation="vertical">
      {tools.map(([id, name, title]) => (
        <button
          key={id}
          type="button"
          aria-label={name}
          title={title}
          aria-pressed={tool === id}
          onClick={() => onTool(id)}
        >
          <LedIcon name={id} size={17} />
        </button>
      ))}
      <hr />
      <button type="button" title="좌우 대칭 (M)" aria-label="좌우 대칭" aria-pressed={mirror} onClick={onMirror}>
        <LedIcon name="mirror" size={17} />
      </button>
    </div>
  );
}
