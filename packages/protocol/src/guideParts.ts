import { isGuideBody, type GuideApply } from "./guide";

// Markdown 원문을 문단·제목·최상위 목록 항목 단위로 나눈다. 구분 개행은 앞 조각에 남겨 연속 선택하면 원문을 복원한다.
export function guideParts(body: string): string[] {
  const parts: string[] = [];
  let block = "";
  let separated = false;
  let fence: string | undefined;
  let heading = false;
  for (const line of body.match(/[^\r\n]*(?:\r\n|\r|\n|$)/g) ?? []) {
    if (!line) continue;
    const content = line.replace(/[\r\n]+$/, "");
    if (fence) {
      block += line;
      const closing = /^ {0,3}(`+|~+)[ \t]*$/.exec(content)?.[1];
      if (closing?.startsWith(fence)) {
        fence = undefined;
        separated = true;
      }
      continue;
    }
    if (!content.trim()) {
      block += line;
      separated = true;
      continue;
    }
    const startFence = /^ {0,3}(`{3,}|~{3,})/.exec(content)?.[1];
    const startsHeading = /^ {0,3}#{1,6}(?:[ \t]|$)/.test(content);
    const startsItem = /^(?:[-+*]|\d{1,9}[.)])[ \t]+/.test(content);
    if (block.trim() && (separated || heading || startFence || startsHeading || startsItem)) {
      parts.push(block);
      block = "";
    }
    block += line;
    heading = startsHeading;
    separated = false;
    fence = startFence;
  }
  if (block.trim()) parts.push(block);
  return parts;
}

export function appliedGuideBody(cmd: GuideApply): string | null {
  if (!isGuideBody(cmd.sourceBody)) return null;
  if (cmd.mode === "replace") return cmd.parts.length === 0 ? cmd.sourceBody : null;
  const blocks = guideParts(cmd.sourceBody);
  const indices = [...new Set(cmd.parts)].sort((a, b) => a - b);
  if (
    !indices.length ||
    indices.length !== cmd.parts.length ||
    indices.some((i) => !Number.isSafeInteger(i) || i < 0 || i >= blocks.length)
  )
    return null;
  const sections: string[] = [];
  for (const [position, i] of indices.entries()) {
    if (position && indices[position - 1] === i - 1) sections[sections.length - 1] += blocks[i]!;
    else sections.push(blocks[i]!);
  }
  const eol = cmd.target.body.match(/\r\n|\r|\n/)?.[0] ?? cmd.sourceBody.match(/\r\n|\r|\n/)?.[0] ?? "\n";
  const separator = eol + eol;
  const excerpt = sections.map((s) => s.replace(/(?:\r\n|\r|\n)+$/, "")).join(separator);
  const original = cmd.target.body;
  // 기존 본문과 끝 개행을 그대로 유지하면서 새 문단과의 사이만 띄운다.
  const tail = original.slice(-4).replace(/\r\n?/g, "\n");
  const gap = !original || tail.endsWith("\n\n") ? "" : tail.endsWith("\n") ? eol : separator;
  const result = original + gap + excerpt;
  return isGuideBody(result) ? result : null;
}
