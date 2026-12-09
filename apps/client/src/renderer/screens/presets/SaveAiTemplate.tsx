import { useState, type FormEvent } from "react";
import { NAME_MAX, type CubeSpaceApi, type UsageDraft } from "@cubespace/protocol";
import { errText } from "../../model/errText";

export function SaveAiTemplate({
  source,
  onSaved,
  api,
  disabled,
  toast,
}: {
  source: UsageDraft;
  onSaved: (name: string) => void;
  api: CubeSpaceApi;
  disabled: boolean;
  toast: (message: string) => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name?.trim() || disabled || saving) return;
    setSaving(true);
    setError("");
    try {
      await api.saveAiTemplate(name.trim(), source);
      toast(`‘${name.trim()}’ 템플릿을 저장했어요.`);
      setName(null);
      onSaved(name.trim());
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }
  if (name === null)
    return (
      <button
        type="button"
        className="btn sm"
        disabled={disabled}
        onClick={() => {
          setError("");
          setName(source.name);
        }}
      >
        AI 템플릿으로 저장
      </button>
    );
  return (
    <form className="template-save" aria-label="AI 템플릿 저장" onSubmit={(e) => void save(e)}>
      <label>
        템플릿 이름
        <input
          autoFocus
          className="tin"
          value={name}
          maxLength={NAME_MAX}
          disabled={saving || disabled}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
        />
      </label>
      <button type="submit" className="btn sm pri" disabled={!name.trim() || saving || disabled}>
        템플릿 저장
      </button>
      <button type="button" className="btn sm ghost" disabled={saving} onClick={() => setName(null)}>
        취소
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
