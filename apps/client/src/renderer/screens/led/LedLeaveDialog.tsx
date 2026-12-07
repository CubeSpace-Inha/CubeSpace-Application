import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";

export function LedLeaveDialog({
  onStay,
  onDiscard,
  onSave,
}: {
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  useDialogFocus(ref, () => {
    if (!saving) onStay();
  });
  useEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    return () => dialog.close?.();
  }, []);
  const save = async () => {
    setSaving(true);
    setError(false);
    try {
      await onSave();
    } catch {
      setError(true);
      setSaving(false);
    }
  };
  return (
    <dialog
      ref={ref}
      className="ledLeave"
      aria-labelledby="ledLeaveTitle"
      aria-describedby="ledLeaveDescription"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onStay();
      }}
    >
      <h2 id="ledLeaveTitle">그림을 저장하고 이동할까요?</h2>
      <p id="ledLeaveDescription">저장하지 않고 이동하면 이번에 수정한 내용은 사라져요.</p>
      {error && <p role="alert">저장하지 못했어요. 다시 시도해 주세요.</p>}
      <footer>
        <button className="btn ghost" disabled={saving} onClick={onStay}>
          계속 편집
        </button>
        <button className="btn" disabled={saving} onClick={onDiscard}>
          저장하지 않고 이동
        </button>
        <button className="btn pri" disabled={saving} onClick={() => void save()}>
          {saving ? "저장 중" : "저장하고 이동"}
        </button>
      </footer>
    </dialog>
  );
}
