import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { safePath } from "@cubespace/protocol";

export type PackageFile = { path: string; text: string };

const EXEC_EXT = /\.(py|sh|js|mjs|ts|rb|ps1)$/;

type TarEntry = { name: string; type: string; data: Buffer };

// 시스템 tar는 bsdtar(macOS)와 GNU tar(Linux)의 목록 형식 · -T 해석이 달라 묶음을 직접 읽는다.
// ustar 헤더에 pax(x) · GNU 긴 이름(L) 항목만 이름 보정에 쓰고, 나머지 메타 항목은 건너뛴다
function readTar(tgz: string): TarEntry[] {
  const buf = gunzipSync(readFileSync(tgz));
  const field = (h: Buffer, start: number, len: number) => {
    const end = h.indexOf(0, start);
    return h.toString("utf8", start, end >= start && end < start + len ? end : start + len);
  };
  const entries: TarEntry[] = [];
  let longName: string | undefined;
  let paxPath: string | undefined;
  for (let off = 0; off + 512 <= buf.length;) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const size = parseInt(field(h, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(h[156] || 48);
    const data = buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === "L") {
      longName = data.toString("utf8").replace(/\0+$/, "");
      continue;
    }
    if (type === "x") {
      paxPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString("utf8"))?.[1];
      continue;
    }
    if (type === "g") continue;
    const prefix = field(h, 345, 155);
    const name = longName ?? paxPath ?? (prefix ? `${prefix}/${field(h, 0, 100)}` : field(h, 0, 100));
    longName = paxPath = undefined;
    entries.push({ name, type, data });
  }
  return entries;
}

// 풀기 전에 목록을 먼저 읽는다: 링크 · 장치 파일 · 밖으로 나가는 경로가 하나라도 있으면 아무것도 풀지 않는다
// skipLinks: 링크는 풀지 않고 이름만 돌려준다(저장소 어딘가의 링크 때문에 묶음 전체를 버리지 않으려는 용도)
export function extractSafely(tgz: string, into: string, opts: { skipLinks?: boolean } = {}): string[] {
  const entries = readTar(tgz);
  const links: string[] = [];
  for (const e of entries) {
    if (e.name.startsWith("/") || e.name.includes("\\") || e.name.split("/").includes("..")) {
      throw new Error(`묶음에 위험한 경로가 있어요: ${e.name}`);
    }
    const isLink = e.type === "1" || e.type === "2";
    if (isLink && opts.skipLinks) links.push(e.name);
    else if (e.type !== "0" && e.type !== "5") throw new Error(`묶음에 파일이 아닌 항목이 있어요: ${e.name}`);
  }
  // 링크는 만들지 않으므로 풀린 경로를 따라 밖으로 쓰는 일이 없다
  for (const e of entries) {
    const target = join(into, e.name);
    if (e.type === "5") mkdirSync(target, { recursive: true });
    else if (e.type === "0") {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, e.data);
    }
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
