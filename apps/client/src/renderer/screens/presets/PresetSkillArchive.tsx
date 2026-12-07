import { useLayoutEffect, useRef, useState } from "react";
import type { CubeSpaceApi, Snapshot } from "@cubespace/protocol";
import { isBuilding } from "../../model/draft";
import { errText } from "../../model/errText";
import { prepareSkill } from "../../model/skills";
import type { DraftState } from "../../layout/DraftContext";
import { useFavoriteSkills } from "../../hooks/useFavoriteSkills";
import { ArchivePathPart } from "./ArchivePathPart";
import { SkillPicker } from "./SkillPicker";

export function PresetSkillArchive({
  snapshot,
  state,
  selected,
  initialStage,
  fromStage,
  api,
  onAttach,
  onDismiss,
  toast,
}: {
  snapshot: Snapshot;
  state: DraftState;
  selected: string | null;
  initialStage?: string;
  fromStage: boolean;
  api: CubeSpaceApi;
  onAttach: (target: string, stage: string, skills: string[], instructions: string[]) => void;
  onDismiss: () => void;
  toast: (message: string) => void;
}) {
  const available = snapshot.skills.filter((k) => !k.state);
  const reactions = useFavoriteSkills(api, available, snapshot.settings.prefs.blockedSkills);
  const draft = state.draft;
  const editing = draft && (selected === "draft" || selected === draft.editId);
  const [target, setTarget] = useState(editing ? "draft" : selected === "draft" ? "" : (selected ?? ""));
  const [stage, setStage] = useState(initialStage ?? "");
  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const presets = draft
    ? [
        { id: "draft", name: draft.name, stages: draft.stages },
        ...snapshot.usages.filter((p) => p.id === selected && p.id !== draft.editId),
      ]
    : snapshot.usages;
  const preset = presets.find((p) => p.id === target);
  const dest = preset?.stages.find((s) => s.key === stage);
  const otherDraft = !!(draft && preset && preset.id !== "draft");
  return (
    <SkillPicker
      reactions={reactions}
      skills={fromStage ? available.filter((s) => !dest?.skills.includes(s.id)) : available}
      onInstall={(id) => api.installSkill(id)}
      linked={dest?.skills}
      blocked={snapshot.settings.prefs.blockedSkills}
      onBlock={(id, blocked) => api.setSkillBlocked(id, blocked)}

      readOnlyStage={dest?.access === "read"}
      canAdd={!!dest && !otherDraft && !isBuilding(state) && !state.saving && !state.pending}
      askInstall={snapshot.settings.prefs.askInstall}
      onDismiss={onDismiss}
      destination={
        <>
          <div className="archivePath">
            <ArchivePathPart
              kind="preset"
              value={preset?.id ?? ""}
              options={presets.map((p) => ({ value: p.id, label: p.name || "이름 없는 프리셋" }))}
              onChange={(id) => {
                setTarget(id);
                const stages = presets.find((p) => p.id === id)?.stages;
                setStage(stages?.length === 1 ? stages[0]!.key : "");
              }}
            />
            <svg className="archivePathDivider" viewBox="0 0 12 20" aria-hidden="true">
              <path d="m3 3 6 7-6 7" />
            </svg>
            <ArchivePathPart
              kind="stage"
              value={dest?.key ?? ""}
              options={(preset?.stages ?? []).map((s, i) => ({
                value: s.key,
                label: `${i + 1}. ${s.title || "제목 없는 과정"}`,
              }))}
              disabled={!preset}
              onChange={setStage}
            />
          </div>
          {otherDraft && <p className="note">이 프리셋에 담으려면 먼저 작성 중인 초안을 확정하세요.</p>}
          {presets.length === 0 && <p className="note">프리셋 초안을 만들면 단계에 연결할 수 있어요.</p>}
        </>
      }
      onApply={async (skills, install, instructions) => {
        if (!dest || !preset || !skills.length) return;
        let note: string | undefined;
        for (const skill of skills) {
          if (!alive.current) break;
          if (install && skill.source === "list" && !skill.installed) {
            try {
              const message = await prepareSkill(api, skill.id);
              note ??= message;
            } catch (error) {
              toast(errText(error));
              throw error;
            }
          }
        }
        if (!alive.current) {
          if (install) toast(note ?? "받았지만 초안이 바뀌어 넣지 않았어요");
          return;
        }
        if (note) toast(note);
        onAttach(
          preset.id,
          dest.key,
          skills.map((k) => k.id),
          instructions,
        );
        onDismiss();
      }}
    />
  );
}
