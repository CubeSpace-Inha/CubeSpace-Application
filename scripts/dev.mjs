// pnpm dev: core 빌드 → 앱(client) + 실물 패드 프로그램(pnpm pad)을 함께 켠다.
// pad는 USB를 1초마다 다시 찾으므로 패드를 나중에 꽂아도 붙는다. 이미 pnpm pad가 돌고 있으면 pad가 스스로 물러난다.
// 시뮬레이터(pnpm sim)를 쓸 때는 `pnpm dev --no-pad` 또는 CUBESPACE_NO_PAD=1
import { spawn, spawnSync } from "node:child_process";

const noPad = process.argv.includes("--no-pad") || process.env.CUBESPACE_NO_PAD === "1";
const opts = { stdio: "inherit", shell: true };

const build = spawnSync("pnpm --filter @cubespace/core build", opts);
if (build.status !== 0) process.exit(build.status ?? 1);

const kill = (child) => {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync(`taskkill /pid ${child.pid} /t /f`, { stdio: "ignore", shell: true });
  else child.kill();
};

const pad = noPad ? null : spawn("pnpm pad", opts);
pad?.on("exit", (code) => {
  if (code) console.error(`[dev] pnpm pad가 코드 ${code}로 끝났습니다. 앱은 계속 돕니다`);
});

const client = spawn("pnpm --filter @cubespace/client dev", opts);
client.on("exit", (code) => {
  kill(pad);
  process.exit(code ?? 0);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    kill(pad);
    kill(client);
  });
}
