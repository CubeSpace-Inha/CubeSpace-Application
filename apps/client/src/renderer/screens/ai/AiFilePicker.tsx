import { useRef } from "react";

export function AiFilePicker({ disabled, onFiles }: { disabled: boolean; onFiles(files: FileList | null): void }) {
  const filePicker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={filePicker}
        type="file"
        hidden
        multiple
        aria-label="첨부할 파일 선택"
        onChange={(e) => {
          onFiles(e.currentTarget.files);
          e.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className="tag"
        aria-label="파일 첨부"
        title="파일 첨부"
        disabled={disabled}
        onClick={() => filePicker.current?.click()}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="m9 13 6.4-6.4a2.1 2.1 0 0 1 3 3l-8.5 8.5a4.2 4.2 0 0 1-6-6l9-9a6 6 0 0 1 8.5 8.5l-8.8 8.8" />
        </svg>
      </button>
    </>
  );
}
