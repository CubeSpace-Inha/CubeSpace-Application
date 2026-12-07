import { useState } from "react";
import type { FrameId, LedPic } from "@cubespace/protocol";
import { frameIcon } from "../../model/held";
import { Face } from "../../parts/Face";
import { LedEditor, DEFAULT_MEMO } from "../../parts/LedEditor";
import { PicView } from "../../parts/PicView";

// 프리셋 머리의 아이콘 자리. 그림이 있으면 그 그림을, 없으면 틀 아이콘을 보이고, 누르면 머리 아래에 편집기가 펼쳐진다.
// 편집기는 pic를 그대로(같은 객체로) 받아야 프리셋이 바뀔 때만 새로 시작한다.
export function PresetLed({
  pic,
  frame,
  status,
  disabled = false,
  onSave,
}: {
  pic?: LedPic;
  frame: FrameId;
  status?: string | null; // 이 그림을 큐브에 올리는 진행 · 실패 글(syncText)
  disabled?: boolean; // 저장하는 동안은 잠근다
  onSave: (p: LedPic | null) => void;
}) {
  const [memo, setMemo] = useState(DEFAULT_MEMO);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ledBtn"
        aria-label="프리셋 LED 고치기"
        aria-expanded={open && !disabled}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        {pic ? <PicView pic={pic} size={40} label="프리셋 LED" /> : <Face icon={frameIcon(frame)} />}
      </button>
      {status && (
        <p role="status" className="ledState">
          {status}
        </p>
      )}
      {open && !disabled && (
        <div className="ledOpen">
          {/* 칸 머리의 '저장'(프리셋 저장)과 헷갈려 칠한 것을 잃지 않게 이름을 달리한다 */}
          <LedEditor
            memo={memo}
            onMemo={setMemo}
            initial={pic ?? null}
            saveLabel="LED 적용"
            onSave={onSave}
            onReset={() => onSave(null)}
          />
        </div>
      )}
    </>
  );
}
