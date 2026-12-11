import type { LibSkill, Skill } from "@cubespace/protocol";
import list from "./list.json";

export const DEFAULT_SKILLS: LibSkill[] = (list as Omit<LibSkill, "version">[]).map((skill) => ({
  ...skill,
  version: 1,
}));

export function catalogSkill(x: LibSkill, installed: boolean): Skill {
  return {
    id: x.id,
    name: x.name,
    desc: x.desc,
    title: x.title,
    category: x.category,
    purpose: x.purpose,
    example: x.example,
    when: x.when,
    options: x.options,
    features: x.features,
    strengths: x.strengths,
    limitations: x.limitations,
    source: "list",
    url: `https://github.com/${x.repo}/tree/${x.commit}/${x.dir}`,
    installed: installed && x.state !== "revoked",
    access: x.access,
    license: x.license,
    version: x.version,
    ...(x.state && { state: x.state }),
  };
}
