export const backgroundArg = "--background";
export const setupArg = "--setup-background";

export function backgroundLaunch(packaged: boolean, args: string[]) {
  return packaged && (args.includes(backgroundArg) || args.includes(setupArg));
}

// 일반 실행이나 장치 상태 갱신이 OS에서 사용자가 끈 로그인 항목을 다시 켜지 않게 한다.
export function loginItemChange(packaged: boolean, installing: boolean, previous: boolean | undefined, next: boolean) {
  return packaged && (previous === undefined ? installing : previous !== next);
}
