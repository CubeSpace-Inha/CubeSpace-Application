import { execFile } from "node:child_process";

// AppKit은 메뉴 막대가 숨겨져도 카메라 양옆의 사용 가능한 영역을 포인트로 알려 준다.
const query = `
ObjC.import("AppKit");
const screens = $.NSScreen.screens, result = {};
for (let i = 0; i < screens.count; i++) {
  const s = screens.objectAtIndex(i);
  if (s.safeAreaInsets.top <= 0) continue;
  const left = s.auxiliaryTopLeftArea, right = s.auxiliaryTopRightArea;
  const start = left.origin.x + left.size.width - s.frame.origin.x;
  const end = right.origin.x - s.frame.origin.x;
  if (end > start) result[ObjC.unwrap(s.deviceDescription.objectForKey("NSScreenNumber"))] =
    { center: (start + end) / 2, width: end - start, bottom: s.safeAreaInsets.top };
}
JSON.stringify(result)`;

export type CameraMap = Record<number, { center: number; width: number; bottom: number }>;
export function readMacCameras(): Promise<CameraMap> {
  return new Promise((resolve) => {
    execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", query], { timeout: 2000 }, (error, output) => {
      try {
        resolve(error ? {} : JSON.parse(output));
      } catch {
        resolve({});
      }
    });
  });
}
