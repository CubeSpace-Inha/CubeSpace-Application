// pipe로는 선택한 파일 내용만 보낸다. 사용자 PC의 원본 경로는 받지 않는다.
export type AiAttachment = { name: string; base64: string };

export const ATTACHMENT_COUNT = 16;
export const ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const ATTACHMENT_LIMIT_MESSAGE = "첨부는 최대 16개, 합계 8 MiB까지 가능해요.";

// base64 글의 원래 바이트 수
export function attachmentSize(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return (base64.length / 4) * 3 - padding;
}

export function checkAiAttachments(files: AiAttachment[]): void {
  if (!Array.isArray(files) || files.length > ATTACHMENT_COUNT) throw new Error(ATTACHMENT_LIMIT_MESSAGE);
  let total = 0;
  for (const file of files) {
    if (
      !file ||
      typeof file.name !== "string" ||
      !file.name.trim() ||
      file.name.length > 255 ||
      /[/\\]/u.test(file.name) ||
      Array.from(file.name).some((c) => c.charCodeAt(0) < 32) ||
      typeof file.base64 !== "string"
    )
      throw new Error("첨부 파일을 확인해 주세요.");
    const data = file.base64;
    total += attachmentSize(data);
    if (total > ATTACHMENT_BYTES) throw new Error(ATTACHMENT_LIMIT_MESSAGE);
    if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error("첨부 파일을 읽지 못했어요.");
  }
}
