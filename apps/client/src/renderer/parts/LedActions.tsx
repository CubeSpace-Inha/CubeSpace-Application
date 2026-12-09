import type { ReactNode } from "react";
import { LedIcon } from "./LedIcon";
export const onMac = () => /Mac/i.test(navigator.platform);
type Props = {
  head?: ReactNode;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  dirty: boolean;
  canReset: boolean;
  onReset: () => void;
  canSave: boolean;
  saveLabel: string;
  saving: boolean;
  saveError: boolean;
  onSave: () => void;
};
export function LedActions({
  head,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  dirty,
  canReset,
  onReset,
  canSave,
  saveLabel,
  saving,
  saveError,
  onSave,
}: Props) {
  return (
    <div className="ledActions">
      {head}
      <span className="ledGrow" />
      <div role="group" aria-label="실행 취소">
        <button disabled={!canUndo} onClick={onUndo} title={`되돌리기 (${onMac() ? "⌘Z" : "Ctrl+Z"})`}>
          <LedIcon name="undo" />
          되돌리기
        </button>
        <button disabled={!canRedo} onClick={onRedo} title={`다시 하기 (${onMac() ? "⇧⌘Z" : "Ctrl+Shift+Z"})`}>
          <LedIcon name="redo" />
          다시 하기
        </button>
      </div>
      <i aria-hidden="true" />
      {dirty && <span className="ledDirty">저장 안 함</span>}
      {canReset && (
        <button className="ledReset" onClick={onReset}>
          기본으로
        </button>
      )}
      {saveError && (
        <span className="ledSaveError" role="alert">
          저장하지 못했어요. 다시 저장해 주세요.
        </span>
      )}
      <button className="ledSave" disabled={saving || !canSave} onClick={onSave}>
        {saving ? "저장 중" : saveLabel}
      </button>
    </div>
  );
}
