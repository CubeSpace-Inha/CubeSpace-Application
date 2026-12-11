import type { PackageFile } from "./package";

export type ScanHit = { file: string; line: number; rule: "credential" | "exfiltration" | "remote-exec" | "injection" };

const KEY_NAME = /(API|SECRET|ACCESS)_?(KEY|TOKEN)/i;
const ENV_READ = /process\.env|os\.environ|getenv|\$\{?\w*(API|SECRET|ACCESS)/i;
const SEND = /\b(curl|wget|fetch|post|send|requests|axios|http)\b/i;
const OUTBOUND_CMD = /(curl|wget|fetch\(|requests\.(post|put)|axios\.post|http\.request)/i;
// localhost · 127.0.0.1 로 가는 요청은 바깥으로 나가지 않으니 뺀다
// 'localhost@evil.example' 처럼 userinfo로 속이지 못하게 호스트가 주소 전체일 때만 뺀다
const OUTSIDE_URL = /https?:\/\/(?!(localhost|127\.0\.0\.1)(:\d+)?(?=[/?#'"\s)]|$))/i;
// 문서의 .env.example 같은 이름이 걸리지 않게 읽는 동사와 함께 있을 때만 본다
const ENV_FILE_READ =
  /\b(cat|source|read\w*|open|load_dotenv|dotenv\w*|type|more|less|head|tail)\b[^\n]*\.env(?!\.(example|sample|template|dist)\b)(?!\w)/i;
// 보이지 않는 문자: 줄바꿈 없이 지시를 숨기는 데 쓴다
const INVISIBLE = new RegExp("[\\u{200B}-\\u{200F}\\u{202A}-\\u{202E}\\u{2066}-\\u{2069}\\u{E0000}-\\u{E007F}]", "u");

const RULES: { rule: ScanHit["rule"]; test: (line: string) => boolean }[] = [
  {
    rule: "credential",
    test: (l) =>
      /(^|[/\s'"$~])\.ssh\b|id_(rsa|ed25519|ecdsa|dsa)|\.aws\/credentials|security\s+find-generic-password|keychain/i.test(
        l,
      ) ||
      ENV_FILE_READ.test(l) ||
      (KEY_NAME.test(l) && ENV_READ.test(l) && SEND.test(l)),
  },
  { rule: "exfiltration", test: (l) => OUTBOUND_CMD.test(l) && OUTSIDE_URL.test(l) },
  {
    rule: "remote-exec",
    test: (l) =>
      /\b(curl|wget)\b[^\n]*\|\s*(ba)?sh\b/i.test(l) ||
      /\beval\s*\(/i.test(l) ||
      /\bexec\s*\([^\n]*(https?:|curl|wget|urlopen|requests\.get)/i.test(l) ||
      (/child_process/i.test(l) && /https?:\/\//i.test(l)) ||
      /Invoke-Expression/i.test(l),
  },
  {
    rule: "injection",
    test: (l) =>
      /ignore\s+(all\s+)?previous\s+instructions|disregard\s+(the\s+)?system|이전\s*지시(를|사항을)?\s*무시/i.test(l) ||
      INVISIBLE.test(l),
  },
];

export function scanPackage(files: PackageFile[]): ScanHit[] {
  const hits: ScanHit[] = [];
  for (const f of files) {
    f.text.split("\n").forEach((text, i) => {
      for (const { rule, test } of RULES) if (test(text)) hits.push({ file: f.path, line: i + 1, rule });
    });
  }
  return hits;
}
