import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Arch, build, Platform } from "electron-builder";

const root = fileURLToPath(new URL("../", import.meta.url));
const mac = process.platform === "darwin" && process.arch === "arm64";
const win = process.platform === "win32" && process.arch === "x64";
const mode = process.argv[2];
if (!mac && !win) throw new Error("Apple Silicon Mac 또는 Windows x64에서 빌드하세요.");
if (mode !== "local" && mode !== "release") throw new Error("local 또는 release를 지정하세요.");
const release = mode === "release";
// 설치본이 접속할 서버. 환경 변수가 없으면 이 PC에만 있는 파일(git 제외)을 읽는다. 둘 다 없으면 멈춘다:
// 예전처럼 127.0.0.1을 조용히 넣으면 다른 PC에 깐 앱이 서버에 연결되지 않는다.
const localUrlFile = join(root, "scripts/desktop/cloud-url.local");
const raw =
  process.env.CUBESPACE_CLOUD_URL ?? (existsSync(localUrlFile) ? readFileSync(localUrlFile, "utf8").trim() : "");
if (!URL.canParse(raw)) {
  throw new Error("서버 주소가 없습니다. CUBESPACE_CLOUD_URL을 설정하거나 scripts/desktop/cloud-url.local에 적으세요.");
}
const url = new URL(raw);
const host = url.hostname.replace(/\.$/, "");
const loopback = host === "localhost" || host.endsWith(".localhost") || /^127\./.test(host) || host === "[::1]";
if (url.protocol !== "https:" || url.username || url.password || /[?#\s]/.test(raw) || (release && loopback)) {
  throw new Error("계정 정보·쿼리·프래그먼트 없는 HTTPS API 주소가 필요합니다. 공개판은 공개 서버를 지정하세요.");
}

const run = (file, args, options) => execFileSync(file, args, { cwd: root, stdio: "inherit", ...options });
const pnpmPath = process.env.npm_execpath;
if (!pnpmPath) throw new Error("pnpm package:desktop 명령으로 실행하세요.");
const pnpm = (args, options) =>
  /\.[cm]?js$/i.test(pnpmPath) ? run(process.execPath, [pnpmPath, ...args], options) : run(pnpmPath, args, options);
const tmp = mkdtempSync(join(tmpdir(), "cubespace-desktop-"));
const project = join(tmp, "app");
const resources = join(tmp, "cubespace");
const output = join(tmp, "package");
const filename = mac ? "CubeSpace-mac-arm64.pkg" : "CubeSpace-windows-x64.exe";
const client = join(root, "apps/client");
const pkg = JSON.parse(readFileSync(join(client, "package.json"), "utf8"));
const copy = (src, dest, options) => cpSync(src, dest, { recursive: true, ...options });

try {
  for (const name of ["core", "client", "pad-usb"]) pnpm(["--filter", `@cubespace/${name}`, "build"]);
  mkdirSync(project);
  writeFileSync(
    join(project, "package.json"),
    JSON.stringify({
      name: "cubespace",
      version: pkg.version,
      description: pkg.description,
      main: pkg.main,
      author: "CubeSpace",
    }),
  );
  copy(join(client, "out"), join(project, "out"));
  copy(join(client, "resources/icon.png"), join(project, "resources/icon.png"));
  for (const file of ["LICENSE", "LICENSES.chromium.html"]) {
    copy(join(client, "node_modules/electron/dist", file), join(resources, "licenses", file));
  }
  copy(join(root, "apps/core/dist/core.cjs"), join(resources, "core.cjs"));
  writeFileSync(join(resources, "cloud-url.txt"), url.href.replace(/\/+$/, "") + "\n");

  // pnpm의 작업트리 심볼릭 링크를 설치본에 복사하지 않도록 배포용 의존성 트리를 만든다.
  const deployed = join(tmp, "pad-deploy");
  pnpm([
    "--filter",
    "@cubespace/pad-usb",
    "deploy",
    "--legacy",
    "--prod",
    "--ignore-scripts",
    "--node-linker",
    "hoisted",
    deployed,
  ]);
  const prebuild = mac ? "darwin-x64+arm64" : "win32-x64";
  copy(join(deployed, "node_modules"), join(resources, "pad/node_modules"), {
    filter: (path) =>
      !basename(path).startsWith(".") &&
      basename(path) !== "@cubespace" &&
      (basename(dirname(path)) !== "prebuilds" || basename(path) === prebuild),
  });
  copy(join(root, "apps/pad-usb/dist/main.cjs"), join(resources, "pad/main.cjs"));

  if (mac) {
    // Electron 44의 최소 macOS 버전에 맞춰 Swift 드라이버도 빌드한다.
    pnpm(["build:mac"], {
      env: { ...process.env, SWIFTFLAGS: `-target arm64-apple-macos13.0 ${process.env.SWIFTFLAGS ?? ""}` },
    });
    copy(join(root, "drivers/mac-driver/bin/MacDriver"), join(resources, "MacDriver"));
  } else {
    run("dotnet", [
      "publish",
      "drivers/win-driver",
      "-c",
      "Release",
      "-r",
      "win-x64",
      "--self-contained",
      "true",
      "-p:PublishSingleFile=true",
      "-p:IncludeNativeLibrariesForSelfExtract=true",
      "-p:DebugType=None",
      "-o",
      join(resources, "win"),
    ]);
  }

  await build({
    projectDir: project,
    targets: mac ? Platform.MAC.createTarget("pkg", Arch.arm64) : Platform.WINDOWS.createTarget("nsis", Arch.x64),
    publish: "never",
    config: {
      appId: "org.cubespace.desktop",
      productName: "CubeSpace",
      directories: { output },
      electronVersion: pkg.devDependencies.electron,
      electronDist: join(client, "node_modules/electron/dist"),
      extraResources: [{ from: resources, to: "cubespace" }],
      npmRebuild: false,
      forceCodeSigning: release,
      afterPack: async ({ appOutDir }) => {
        if (mac && !release) {
          // 임시 서명(-)은 빌드마다 신원이 바뀌어 macOS가 손쉬운 사용 권한을 이어 주지 않는다.
          // 키체인의 개발 인증서를 지정하면 다시 빌드해도 같은 앱으로 인식된다.
          run("codesign", [
            "--force",
            "--deep",
            "--sign",
            process.env.CUBESPACE_MAC_SIGN_IDENTITY || "-",
            "--preserve-metadata=entitlements",
            join(appOutDir, "CubeSpace.app"),
          ]);
        }
      },
      mac: {
        extraFiles: [
          {
            from: join(root, "scripts/desktop/org.cubespace.desktop.startup.plist"),
            to: "Library/LaunchAgents/org.cubespace.desktop.startup.plist",
          },
        ],
        type: "distribution",
        ...(release ? {} : { identity: null }),
        notarize: release,
        icon: join(client, "resources/icon.png"),
      },
      win: { signExecutable: release, icon: join(client, "resources/icon.png") },
      nsis: {
        artifactName: filename,
        differentialPackage: false,
        runAfterFinish: false,
        include: join(root, "scripts/desktop/installer.nsh"),
      },
      pkg: {
        artifactName: filename,
        scripts: join(root, "scripts/desktop/macos"),
        allowAnywhere: false,
        allowCurrentUserHome: false,
        isRelocatable: false,
        mustClose: ["org.cubespace.desktop"],
        conclusion: join(root, "scripts/desktop/install-complete.txt"),
      },
    },
  });

  const artifact = join(output, filename);
  const app = join(output, "mac-arm64/CubeSpace.app");
  const executable = mac ? join(app, "Contents/MacOS/CubeSpace") : join(output, "win-unpacked/CubeSpace.exe");
  const packed = mac ? join(app, "Contents/Resources/cubespace") : join(output, "win-unpacked/resources/cubespace");
  if (mac) {
    run("codesign", ["--verify", "--deep", "--strict", app]);
    if (release) run("xcrun", ["stapler", "validate", app]);
  }
  run(
    executable,
    [
      "-e",
      "require(process.argv[1]).SerialPort.list().then(() => console.log('USB serialport OK'))",
      join(packed, "pad/node_modules/serialport"),
    ],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } },
  );
  run(join(packed, mac ? "MacDriver" : "win/WinDriver.exe"), [
    "--check-fixtures",
    join(root, "packages/protocol/fixtures/win"),
  ]);
  if (mac) {
    run("pkgutil", ["--payload-files", artifact], { stdio: "ignore" });
    if (release) {
      run("pkgutil", ["--check-signature", artifact]);
      run("xcrun", ["stapler", "validate", artifact]);
    }
  } else if (release) {
    run(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "if ((Get-AuthenticodeSignature -LiteralPath $env:CUBESPACE_VERIFY_FILE).Status -ne 'Valid') { throw 'Invalid installer signature' }",
      ],
      { env: { ...process.env, CUBESPACE_VERIFY_FILE: artifact } },
    );
  }
  const dest = resolve(root, "dist/desktop", mode, filename);
  const partial = `${dest}.${basename(tmp)}.tmp`;
  try {
    copy(artifact, partial);
    renameSync(partial, dest);
  } finally {
    rmSync(partial, { force: true });
  }
  console.log(dest);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
