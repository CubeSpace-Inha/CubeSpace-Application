import type { AiFileChange } from "@cubespace/protocol";

const MAX = 8;
const KIND = { add: "새로 씀", update: "고침", delete: "지움" } as const;

// 이 차례가 건드린 파일 칩 줄. 누르면 열고, 지운 파일이나 작업 폴더를 모르는 옛 기록은 누를 수 없다
export function AiFileChips({
  files,
  openable,
  error,
  onOpen,
}: {
  files: AiFileChange[];
  openable: boolean;
  error: string;
  onOpen: (path: string) => void;
}) {
  if (!files.length) return null;
  return (
    <div className="fileRow">
      <div className="fchips">
        <small>고친 파일</small>
        {files.slice(0, MAX).map((f) => (
          <button
            key={f.path}
            type="button"
            className="fchip"
            disabled={!openable || f.kind === "delete"}
            onClick={() => onOpen(f.path)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 3h7l4 4v14H7zM14 3v4h4" />
            </svg>
            {f.path}
            {f.kind && <em>{KIND[f.kind]}</em>}
          </button>
        ))}
        {files.length > MAX && <span className="fchip more">외 {files.length - MAX}개</span>}
      </div>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
