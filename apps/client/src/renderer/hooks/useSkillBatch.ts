import { useLayoutEffect, useRef, useState } from "react";
import type { Skill } from "@cubespace/protocol";
import { errText } from "../model/errText";

type Phase = "browse" | "select" | "confirm" | "install" | "result";
export type BatchItem = { skill: Skill; status: "대기" | "설치 중" | "설치됨" | "실패"; error?: string };

export const canInstallSkill = (skill: Skill) => skill.source === "list" && !skill.installed;

export function toggleSkillSelection(current: string[], ids: string[]): string[] {
  const selected = new Set(current);
  const remove = ids.every((id) => selected.has(id));
  for (const id of ids) {
    if (remove) selected.delete(id);
    else selected.add(id);
  }
  return [...selected];
}

export function useSkillBatch(skills: Skill[], ask: boolean, install: (id: string) => Promise<void>) {
  const [phase, setPhase] = useState<Phase>("browse");
  const [ids, setIds] = useState<string[]>([]);
  const [items, setItems] = useState<BatchItem[]>([]);
  const latest = useRef<Skill[] | null>(skills);
  const running = useRef(false);
  useLayoutEffect(() => {
    latest.current = skills;
    return () => {
      latest.current = null;
    };
  }, [skills]);

  const selected = skills.filter((s) => ids.includes(s.id) && canInstallSkill(s));
  const reset = () => {
    if (running.current) return;
    setPhase("browse");
    setItems([]);
    setIds([]);
  };
  const toggle = (candidates: Skill[]) => {
    const eligible = candidates.filter(canInstallSkill).map((s) => s.id);
    setIds((previous) => toggleSkillSelection(previous, eligible));
  };
  const start = async (queue: BatchItem[]) => {
    if (!queue.length || running.current) return;
    running.current = true;
    setPhase("install");
    const update = (id: string, status: BatchItem["status"], error?: string) =>
      setItems((prev) => prev.map((item) => (item.skill.id === id ? { ...item, status, error } : item)));
    try {
      for (const { skill } of queue) {
        if (!latest.current) return;
        const current = latest.current.find((s) => s.id === skill.id && s.source === "list");
        if (!current) {
          update(skill.id, "실패", "목록에서 사라진 스킬이에요.");
          continue;
        }
        update(skill.id, "설치 중");
        try {
          if (!current.installed) await install(skill.id);
          if (latest.current) update(skill.id, "설치됨");
        } catch (error) {
          if (latest.current) update(skill.id, "실패", errText(error));
        }
      }
      if (latest.current) setPhase("result");
    } finally {
      running.current = false;
    }
  };
  const prepare = (targets: Skill[]) => {
    if (running.current || !targets.length) return;
    const queue = targets.map((skill): BatchItem => ({ skill, status: "대기" }));
    setIds(targets.map((s) => s.id));
    setItems(queue);
    if (ask) setPhase("confirm");
    else void start(queue);
  };
  return {
    phase,
    selected,
    items,
    toggle,
    reset,
    choose: () => setPhase("select"),
    prepare: () => prepare(selected),
    confirm: () => void start(items),
    retry: () => prepare(items.filter((item) => item.status === "실패").map((item) => item.skill)),
  };
}
