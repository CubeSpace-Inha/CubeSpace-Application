import type { CubeSpaceApi, Snapshot } from "@cubespace/protocol";

// 설정 묶음이 받는 것: 상태 한 장 · 조작 API · 알림 글 · 조작이 거절됐을 때 알리기
export type GroupProps = {
  s: Snapshot;
  api: CubeSpaceApi;
  toast: (text: string) => void;
  fail: (e: unknown) => void;
};
