import type { AiAttachment } from "@cubespace/protocol";

export function readAttachments(files: File[]): Promise<AiAttachment[]> {
  return Promise.all(
    files.map(
      (file) =>
        new Promise<AiAttachment>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error(`${file.name} 파일을 읽지 못했어요.`));
          reader.onload = () => {
            const result = String(reader.result);
            resolve({ name: file.name, base64: result.slice(result.indexOf(",") + 1) });
          };
          reader.readAsDataURL(file);
        }),
    ),
  );
}
