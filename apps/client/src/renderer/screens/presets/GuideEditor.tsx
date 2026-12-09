import { GUIDE_BODY_MAX, GUIDE_NAME_MAX, isGuide, type Guide } from "@cubespace/protocol";

export function GuideEditor({
  value,
  busy,
  published,
  onChange,
  onCancel,
  onSave,
}: {
  value: Guide;
  busy: boolean;
  published: boolean;
  onChange: (g: Guide) => void;
  onCancel: () => void;
  onSave: (g: Guide) => void;
}) {
  const guide = { ...value, name: value.name.trim() };
  return (
    <form
      className="guideEditor"
      aria-label="지침 편집"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && isGuide(guide)) onSave(guide);
      }}
    >
      <label>
        지침 이름
        <input
          autoFocus
          className="tin"
          maxLength={GUIDE_NAME_MAX}
          value={value.name}
          required
          disabled={busy}
          placeholder="예: 문서 검토 원칙"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </label>
      <label>
        Markdown 본문
        <textarea
          className="tin"
          rows={9}
          maxLength={GUIDE_BODY_MAX}
          value={value.body}
          required
          disabled={busy}
          placeholder={"# 작업 원칙\n\n- 매번 지켜야 하는 기준을 적어 주세요."}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
        />
      </label>
      <div className="guideEditorMeta">
        <span>{published ? "저장하면 공개 본문도 갱신돼요." : "나만 볼 수 있는 비공개 지침이에요."}</span>
        <span>
          {value.body.length.toLocaleString("ko-KR")} / {GUIDE_BODY_MAX.toLocaleString("ko-KR")}자
        </span>
      </div>
      <div className="guideActions">
        <button className="btn sm pri" type="submit" disabled={busy || !isGuide(guide)}>
          지침 저장
        </button>
        <button className="btn sm" type="button" disabled={busy} onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}
