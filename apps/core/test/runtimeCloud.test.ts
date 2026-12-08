import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runtimeCloudUrl } from "../src/runtimeCloud";

test("설치본은 동봉한 HTTPS 주소만 쓰고, 설정이 없거나 잘못되면 로컬로 실행한다", ({ onTestFinished }) => {
  const dir = mkdtempSync(join(tmpdir(), "cubespace-cloud-config-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "cloud-url.txt");
  const dev = "http://localhost:3000";
  expect(runtimeCloudUrl(undefined, dev)).toBe(dev);
  expect(runtimeCloudUrl(file, dev)).toBeNull();
  writeFileSync(file, "https://api.example.com/v1/\r\n");
  expect(runtimeCloudUrl(file, dev)).toBe("https://api.example.com/v1");
  for (const invalid of [dev, "https://api.example.com?token=x", "https://user@api.example.com", "https://a\nb"]) {
    writeFileSync(file, invalid);
    expect(runtimeCloudUrl(file, dev)).toBeNull();
  }
});
