import { useEffect, useState } from "react";
import type { CubeSpaceApi } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { errText } from "../model/errText";
import type { Turn } from "../model/conversation";

const MD = /\.(md|markdown)$/i;
const MAX_PATHS = 50;

// 답 속 인라인 코드 가운데 경로처럼 생긴 것(/ 또는 확장자 포함, 공백 없음)
export function pathCandidates(answer: string | undefined): string[] {
  if (!answer) return [];
  const found = new Set<string>();
  for (const m of answer.matchAll(/`([^`\n]+)`/g)) {
    const v = m[1]!;
    if (!/\s/.test(v) && (v.includes("/") || /\.\w+$/.test(v))) found.add(v);
  }
  return [...found].slice(0, MAX_PATHS);
}

// 한 차례의 파일 열기: 답 속 실제 있는 경로, 열기 실패 이유, 창 안 미리보기
export function useAiFiles(api: CubeSpaceApi, shell: ShellApi, turn: Turn) {
  const [paths, setPaths] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ path: string; text: string } | null>(null);

  // 작업 폴더를 모르는 옛 기록은 묻지 않는다: 눌러 열 경로가 없을 뿐 오류는 아니다
  const key = pathCandidates(turn.workDir ? turn.answer : undefined).join("\n");
  useEffect(() => {
    if (!key) return;
    let gone = false;
    void api.existingAiFiles(turn.id, key.split("\n")).then(
      (p) => !gone && setPaths(p),
      () => !gone && setPaths([]),
    );
    return () => {
      gone = true;
    };
  }, [api, turn.id, key]);

  const openInEditor = async (path: string) => {
    setError("");
    try {
      await shell.openAiFile(turn.id, path);
    } catch (e) {
      setError(errText(e));
    }
  };
  const open = async (path: string) => {
    if (!MD.test(path)) return openInEditor(path);
    setError("");
    try {
      setPreview({ path, text: await api.readAiFile(turn.id, path) });
    } catch (e) {
      setError(errText(e));
    }
  };
  return { paths: key ? paths : [], error, preview, open, openInEditor, closePreview: () => setPreview(null) };
}
