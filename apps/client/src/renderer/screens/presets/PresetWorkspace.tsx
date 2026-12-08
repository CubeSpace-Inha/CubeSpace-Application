import { useState, useRef, useEffect, type ReactNode, type FormEvent } from "react";
import type { UsageDraft } from "@cubespace/protocol";
import { Seg } from "../../parts/Seg";
type Preset = Pick<UsageDraft, "stages" | "name" | "priorities" | "purpose">;
function presetCommand(preset: Preset, scope: string) {
  const selected = preset.stages.find((s) => s.key === scope);
  return [
    `프리셋: ${preset.name}`,
    preset.purpose && `용도: ${preset.purpose}`,
    preset.priorities.length > 0 && `작업 원칙: ${preset.priorities.join(", ")}`,
    `실행 범위: ${selected ? selected.title + "만" : "전체 과정"}`,
    ...(selected ? [selected] : preset.stages).flatMap((s, i) => [
      `${i + 1}. ${s.title}${s.access === "read" ? " (읽기 전용. 파일을 수정하지 마세요.)" : ""}`,
      ...s.tasks.map((t) => "- " + t),
    ]),
  ]
    .filter(Boolean)
    .join(" ");
}
export function PresetWorkspace({
  preset,
  scope,
  onScope,
  children,
}: {
  preset?: Preset | null;
  scope: string;
  onScope: (value: string) => void;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<"chat" | "cli">("chat");
  const [input, setInput] = useState(""),
    [history, setHistory] = useState<string[]>([]);
  const prompt = useRef<HTMLInputElement>(null),
    terminal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode === "cli") prompt.current?.focus();
  }, [mode]);
  useEffect(() => {
    if (mode === "cli" && terminal.current) terminal.current.scrollTop = terminal.current.scrollHeight;
  }, [mode, history]);
  const value = preset?.stages.some((s) => s.key === scope) ? scope : "all";
  const cmd = preset ? presetCommand(preset, value) : "";
  function run(e: FormEvent) {
    e.preventDefault();
    const request = input.trim();
    if (!request) return;
    setInput("");
    if (request === "clear") {
      setHistory([]);
      return;
    }
    let reply: string;
    if (request === "help") reply = "help    예시 명령 보기\npreset  선택한 프리셋과 과정 보기\nclear   출력 지우기";
    else if (request === "preset")
      reply = preset
        ? [preset.name, ...preset.stages.map((s, i) => `${i + 1}. ${s.title}`)].join("\n")
        : "왼쪽에서 프리셋을 선택하거나 Chat에서 초안을 만들어 주세요.";
    else if (request === cmd) reply = "선택한 프리셋을 입력했어요.";
    else reply = "미리보기에서 지원하지 않는 명령이에요. help를 입력하면 예시 명령을 볼 수 있어요.";
    setHistory((prev) => [...prev, `$ ${request}\n${reply}`]);
  }
  return (
    <section className="preset-workspace" aria-label="AI 프리셋 작업 영역">
      <header className="preset-workspace-tabs">
        <Seg
          label="작업 방식"
          options={[
            ["chat", "Chat"],
            ["cli", "CLI"],
          ]}
          value={mode}
          onChange={setMode}
        />
      </header>
      <div className="preset-workspace-view" hidden={mode !== "chat"}>
        {children}
      </div>
      <div className="preset-workspace-view" hidden={mode !== "cli"}>
        <section className="preset-cli" aria-label="CLI 미리보기">
          <header className="preset-cli-header">
            <strong>CubeSpace CLI</strong>
            <div className="preset-cli-toolbar">
              <span>명령 미리보기</span>
              <select
                aria-label="CLI 실행 범위"
                className="preset-cli-scope"
                value={value}
                onChange={(e) => onScope(e.target.value)}
                disabled={(preset?.stages.length ?? 0) < 2}
              >
                <option value="all">전체 과정</option>
                {preset?.stages.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.title}만
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!cmd}
                onClick={() => {
                  setInput(cmd);
                  prompt.current?.focus();
                }}
              >
                CLI에 바로 넣기
              </button>
            </div>
          </header>
          <div ref={terminal} className="preset-cli-terminal">
            <pre className="preset-cli-log" role="log">
              {["help를 입력하면 예시 명령을 볼 수 있어요.", ...history].join("\n\n")}
            </pre>
            <form className="preset-cli-input" onSubmit={run}>
              <span aria-hidden="true">cubespace ~ %</span>
              <input
                ref={prompt}
                aria-label="CLI 예시 명령"
                autoComplete="off"
                spellCheck={false}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </form>
          </div>
        </section>
      </div>
    </section>
  );
}
