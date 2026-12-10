// pnpm pad를 두 번 켜도 하나만 돌게 한다. pnpm dev가 pad를 같이 켜도, 이미 따로 켜 둔 pad와 겹치지 않는다.
// 이름 붙은 소켓(pipe) 하나를 먼저 잡은 쪽이 주인이다. 프로세스가 죽으면 OS가 풀어 준다
import { existsSync, unlinkSync } from "node:fs";
import { connect, createServer, type Server } from "node:net";
import { pipePath } from "../../../packages/protocol/src/pipe";

export const lockPath = (tag?: string) => `${pipePath("pad", tag)}-usb`;

function bind(path: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(path, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

// 주인이 되면 서버를, 이미 다른 pad가 돌고 있으면 null을 준다
export async function claimSingleInstance(path: string = lockPath()): Promise<Server | null> {
  try {
    return await bind(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
  }
  const alive = await new Promise<boolean>((resolve) => {
    const s = connect(path);
    s.once("connect", () => {
      s.destroy();
      resolve(true);
    });
    s.once("error", () => resolve(false));
  });
  if (alive) return null;
  // 죽은 pad가 남긴 소켓 파일(Windows pipe는 OS가 치운다)
  if (process.platform !== "win32" && existsSync(path)) unlinkSync(path);
  return bind(path);
}
