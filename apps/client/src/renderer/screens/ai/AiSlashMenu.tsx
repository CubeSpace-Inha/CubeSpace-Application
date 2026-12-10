export type SlashCommand = { name: string; desc: string; off?: string }; // off = 쓸 수 없는 까닭

// 입력칸 맨 앞에 /를 치면 뜨는 명령 목록(시안 .slash). 입력칸 초점을 빼앗지 않도록 누르기만 받는다
export function AiSlashMenu({
  commands,
  index,
  onChoose,
}: {
  commands: SlashCommand[];
  index: number;
  onChoose: (c: SlashCommand) => void;
}) {
  return (
    <div className="slash" role="listbox" aria-label="명령">
      {commands.map((c, i) => (
        <button
          key={c.name}
          type="button"
          role="option"
          className={c.off ? "off" : undefined}
          aria-selected={i === index}
          aria-disabled={c.off ? true : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChoose(c)}
        >
          <b>{c.name}</b>
          <span>{c.off ?? c.desc}</span>
        </button>
      ))}
    </div>
  );
}
