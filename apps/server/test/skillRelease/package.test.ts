import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { skillHash } from "../../../core/src/skills";
import { detectLicense, extractSafely, packageHash, packageSpec } from "../../scripts/skillRelease/package";

const FIX = join(__dirname, "fixtures/repo");
const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "skillrel-"));
  made.push(d);
  return d;
};

function tgz(build: (d: string) => void): string {
  const d = tmp();
  build(d);
  const out = join(tmp(), "x.tgz");
  execFileSync("tar", ["-czf", out, "-C", d, "."]);
  return out;
}

describe("extractSafely", () => {
  it("정상 묶음은 푼다", () => {
    const f = tgz((d) => writeFileSync(join(d, "a.txt"), "hi"));
    const into = tmp();
    extractSafely(f, into);
    expect(readFileSync(join(into, "a.txt"), "utf8")).toBe("hi");
  });
  it("시스템 tar 없이 풀어 bsdtar · GNU tar 출력 차이에 기대지 않는다", () => {
    const f = tgz((d) => {
      mkdirSync(join(d, "sub"));
      writeFileSync(join(d, "sub", "[id].tsx"), "x");
      symlinkSync("/etc/passwd", join(d, "l"));
    });
    const into = tmp();
    const path = process.env.PATH;
    process.env.PATH = "";
    try {
      expect(extractSafely(f, into, { skipLinks: true })).toEqual(["./l"]);
    } finally {
      process.env.PATH = path;
    }
    expect(readFileSync(join(into, "sub", "[id].tsx"), "utf8")).toBe("x");
  });
  it("심볼릭 링크가 있으면 던지고 풀지 않는다", () => {
    const f = tgz((d) => {
      writeFileSync(join(d, "a.txt"), "hi");
      symlinkSync("/etc/passwd", join(d, "l"));
    });
    const into = tmp();
    expect(() => extractSafely(f, into)).toThrow();
    expect(() => readFileSync(join(into, "a.txt"))).toThrow();
  });
  it("skipLinks면 링크는 풀지 않고 이름만 돌려준다", () => {
    const f = tgz((d) => {
      writeFileSync(join(d, "a.txt"), "hi");
      // [id]처럼 glob 문자가 든 파일 이름도 그대로 풀려야 한다
      writeFileSync(join(d, "[id].tsx"), "x");
      symlinkSync("/etc/passwd", join(d, "l"));
    });
    const into = tmp();
    expect(extractSafely(f, into, { skipLinks: true })).toEqual(["./l"]);
    expect(readFileSync(join(into, "a.txt"), "utf8")).toBe("hi");
    expect(readFileSync(join(into, "[id].tsx"), "utf8")).toBe("x");
    expect(() => readFileSync(join(into, "l"))).toThrow();
  });
  it("하드 링크가 있으면 던진다", () => {
    const f = tgz((d) => {
      writeFileSync(join(d, "a.txt"), "hi");
      execFileSync("ln", [join(d, "a.txt"), join(d, "h")]);
    });
    expect(() => extractSafely(f, tmp())).toThrow();
  });
  it("`..` 경로가 있으면 던진다", () => {
    const d = tmp();
    mkdirSync(join(d, "in"));
    writeFileSync(join(d, "x.txt"), "hi");
    const out = join(tmp(), "x.tgz");
    // GNU tar는 -P 없이 만들면 앞의 ../를 떼어 내 위험한 묶음이 만들어지지 않는다
    execFileSync("tar", ["-czPf", out, "-C", join(d, "in"), "../x.txt"]);
    expect(() => extractSafely(out, tmp())).toThrow(/위험한 경로/);
  });
  it("절대 경로가 있으면 던진다", () => {
    const d = tmp();
    writeFileSync(join(d, "x.txt"), "hi");
    const out = join(tmp(), "x.tgz");
    execFileSync("tar", ["-czf", out, "-P", join(d, "x.txt")]);
    expect(() => extractSafely(out, tmp())).toThrow();
  });
});

describe("packageHash", () => {
  it("앱의 skillHash와 같은 값을 낸다", () => {
    const files = [
      { path: "SKILL.md", text: "가나다" },
      { path: "a/b.md", text: "x" },
    ];
    expect(packageHash(files)).toBe(skillHash(files));
  });
});

describe("packageSpec", () => {
  it("견본 폴더의 파일 순서 · 해시 · 실행 파일 · 라이선스를 맞힌다", () => {
    const r = packageSpec(FIX, "skills/a");
    if ("error" in r) throw new Error(r.error);
    expect(r.files).toEqual(["SKILL.md", "run.sh", "sub/b.md"]);
    expect(r.executables).toEqual(["run.sh"]);
    expect(r.license).toBe("MIT");
    const text = (p: string) => readFileSync(join(FIX, "skills/a", p), "utf8");
    expect(r.sha256).toBe(skillHash(r.files.map((p) => ({ path: p, text: text(p) }))));
  });
  it("상위 폴더의 LICENSE를 찾고 없으면 null", () => {
    expect(detectLicense(FIX, "skills/a")).toBe("MIT");
    expect(detectLicense(tmp(), "")).toBeNull();
  });
  it("판별 못 하는 라이선스는 LicenseRef-경로", () => {
    const r = tmp();
    mkdirSync(join(r, "s"));
    writeFileSync(join(r, "s/LICENSE.txt"), "custom terms");
    expect(detectLicense(r, "s")).toBe("LicenseRef-s/LICENSE.txt");
  });
  it("license_check.py 같은 파일은 라이선스로 보지 않고 위의 LICENSE를 찾는다", () => {
    const r = tmp();
    mkdirSync(join(r, "skills/a"), { recursive: true });
    writeFileSync(join(r, "skills/a/license_check.py"), "print(1)");
    writeFileSync(join(r, "skills/a/LICENSE-THIRD-PARTY"), "notes");
    writeFileSync(join(r, "LICENSE"), "Permission is hereby granted, free of charge, to any person");
    expect(detectLicense(r, "skills/a")).toBe("MIT");
  });
  it("심볼릭 링크 · 바이너리 · 빈 파일이면 error", () => {
    const r = tmp();
    mkdirSync(join(r, "l"));
    writeFileSync(join(r, "l/a.md"), "x");
    symlinkSync("a.md", join(r, "l/b.md"));
    expect(packageSpec(r, "l")).toHaveProperty("error");
    mkdirSync(join(r, "b"));
    writeFileSync(join(r, "b/a.bin"), Buffer.from([0xff, 0xfe, 0x00, 0x80]));
    expect(packageSpec(r, "b")).toHaveProperty("error");
    mkdirSync(join(r, "e"));
    writeFileSync(join(r, "e/a.md"), "");
    expect(packageSpec(r, "e")).toHaveProperty("error");
  });
  it("safePath를 통과하지 못하는 파일 이름이면 error", () => {
    const r = tmp();
    mkdirSync(join(r, "s"));
    writeFileSync(join(r, "s/a\\b.md"), "x");
    expect(packageSpec(r, "s")).toHaveProperty("error");
  });
});
