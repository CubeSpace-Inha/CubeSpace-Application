import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { safePath } from "@cubespace/protocol";

export type PackageFile = { path: string; text: string };

const EXEC_EXT = /\.(py|sh|js|mjs|ts|rb|ps1)$/;
const TAR_OPTS = { encoding: "utf8", maxBuffer: 1 << 28 } as const;

// 풀기 전에 목록을 먼저 읽는다: 링크 · 장치 파일 · 밖으로 나가는 경로가 하나라도 있으면 아무것도 풀지 않는다
// skipLinks: 링크는 풀지 않고 이름만 돌려준다(저장소 어딘가의 링크 때문에 묶음 전체를 버리지 않으려는 용도)
export function extractSafely(tgz: string, into: string, opts: { skipLinks?: boolean } = {}): string[] {
  const names = execFileSync("tar", ["-tzf", tgz], TAR_OPTS).split("\n").filter(Boolean);
  const kinds = execFileSync("tar", ["-tvzf", tgz], TAR_OPTS)
    .split("\n")
    .filter(Boolean)
    .map((l) => l[0]);
  if (names.length !== kinds.length) throw new Error("묶음 목록을 읽을 수 없어요");
  const links: string[] = [];
  const regular: string[] = [];
  names.forEach((name, i) => {
    const k = kinds[i];
    if (opts.skipLinks && (k === "l" || k === "h")) links.push(name);
    else if (k !== "-" && k !== "d") throw new Error(`묶음에 파일이 아닌 항목이 있어요: ${name}`);
    else if (k === "-") regular.push(name);
    if (name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) {
      throw new Error(`묶음에 위험한 경로가 있어요: ${name}`);
    }
  });
  if (!opts.skipLinks) {
    execFileSync("tar", ["-xzf", tgz, "--no-same-owner", "-C", into]);
    return links;
  }
  // 링크를 뺀 일반 파일만 목록으로 풀어 링크를 따라 밖에 쓰는 일을 막는다
  const list = join(dirname(into), `${basename(into)}.list`);
  // -T 항목은 glob 패턴으로 읽히므로 [ ] * ? \ 는 이스케이프한다
  writeFileSync(list, regular.map((n) => n.replace(/[\\*?[\]]/g, "\\$&")).join("\n") + "\n");
  try {
    execFileSync("tar", ["-xzf", tgz, "--no-same-owner", "-C", into, "-T", list]);
  } finally {
    rmSync(list, { force: true });
  }
  return links;
}

// 앱의 skillHash(apps/core/src/skills.ts)와 같은 식이어야 설치 후 해시가 맞는다
export const packageHash = (files: PackageFile[]): string =>
  createHash("sha256")
    .update(files.map((f) => `${f.path}\0${f.text}`).join("\0"))
    .digest("hex");

// license_check.py 같은 파일이 라이선스로 잡히지 않게 파일 이름 전체를 맞춘다
const LICENSE_FILE = /^(LICEN[CS]E|COPYING)([-_.](MIT|APACHE|BSD|GPL))?(\.(md|txt|rst))?$/i;

function spdx(text: string): string | null {
  const t = text.replace(/\s+/g, " ");
  if (/GNU GENERAL PUBLIC LICENSE Version 3/i.test(t)) return "GPL-3.0";
  if (/Apache License,? Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/Mozilla Public License,? (Version |v\. ?)2\.0/i.test(t)) return "MPL-2.0";
  if (/Attribution 4\.0 International/i.test(t)) return "CC-BY-4.0";
  if (/Permission to use, copy, modify, and\/or distribute this software/i.test(t)) return "ISC";
  if (/Permission is hereby granted, free of charge/i.test(t)) return "MIT";
  if (/Redistribution and use in source and binary forms/i.test(t)) {
    return /Neither the name/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  }
  return null;
}

// 스킬 폴더 → 상위 폴더 → 루트 순으로 가장 가까운 라이선스 파일을 쓴다
export function detectLicense(root: string, dir: string): string | null {
  let cur = dir === "." ? "" : dir;
  for (;;) {
    const abs = join(root, cur);
    let entries: string[] = [];
    try {
      entries = readdirSync(abs).sort();
    } catch {
      /* 폴더가 없으면 위로 */
    }
    for (const name of entries) {
      const p = join(abs, name);
      if (!LICENSE_FILE.test(name) || !lstatSync(p).isFile()) continue;
      return spdx(readFileSync(p, "utf8")) ?? `LicenseRef-${cur === "" ? name : `${cur}/${name}`}`;
    }
    if (cur === "") return null;
    const up = dirname(cur);
    cur = up === "." ? "" : up;
  }
}

function walk(abs: string, rel: string, out: string[]): string | null {
  for (const name of readdirSync(abs).sort()) {
    const p = join(abs, name);
    const r = rel === "" ? name : `${rel}/${name}`;
    const st = lstatSync(p);
    if (st.isSymbolicLink()) return `심볼릭 링크: ${r}`;
    if (st.isDirectory()) {
      const e = walk(p, r, out);
      if (e) return e;
    } else if (st.isFile()) out.push(r);
    else return `특수 파일: ${r}`;
  }
  return null;
}

export function packageSpec(
  root: string,
  dir: string,
): { files: string[]; sha256: string; license: string | null; executables: string[] } | { error: string } {
  const base = join(root, dir);
  const rels: string[] = [];
  try {
    const bad = walk(base, "", rels);
    if (bad) return { error: bad };
  } catch (e) {
    return { error: `폴더를 읽을 수 없어요: ${(e as Error).message}` };
  }
  rels.sort();
  if (rels.length === 0) return { error: "파일이 없어요" };
  const files: PackageFile[] = [];
  for (const path of rels) {
    if (!safePath(path)) return { error: `안전하지 않은 경로: ${path}` };
    const buf = readFileSync(join(base, path));
    if (buf.length === 0) return { error: `빈 파일: ${path}` };
    try {
      files.push({ path, text: new TextDecoder("utf-8", { fatal: true }).decode(buf) });
    } catch {
      return { error: `UTF-8이 아닌 파일: ${path}` };
    }
  }
  return {
    files: rels,
    sha256: packageHash(files),
    license: detectLicense(root, dir),
    executables: rels.filter((p) => EXEC_EXT.test(p)),
  };
}
