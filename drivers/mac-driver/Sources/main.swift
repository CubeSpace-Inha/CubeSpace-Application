import ApplicationServices
import Cocoa

// Mac 창 프로그램 시작점. 쓰는 법: MacDriver [--probe | --check-fixtures <protocol/fixtures/win 폴더>]
// 소켓 cubespace-win(-태그).sock을 열고 core가 붙기를 기다린다. 메시지는 JSON 한 줄씩(protocol/src/win.ts)
let args = CommandLine.arguments
if args.count == 3 && args[1] == "--check-fixtures" {
    let dir = args[2]
    let bad = Wire.checkFixtures(dir: dir)
    let names = ((try? FileManager.default.contentsOfDirectory(atPath: dir)) ?? []).filter { $0.hasSuffix(".json") }.sorted()
    for n in names {
        if let b = bad.first(where: { $0.hasPrefix(n + ":") }) { print("FAIL \(b)") } else { print("ok   \(n)") }
    }
    for b in bad where !names.contains(where: { b.hasPrefix($0 + ":") }) { print("FAIL \(b)") }
    exit(bad.isEmpty ? 0 : 1)
}

signal(SIGPIPE, SIG_IGN)  // 끊긴 연결에 쓰다가 죽지 않고 쓰기 실패로 받는다
// 시스템 전체 요소에 걸면 이 프로세스의 모든 AX 호출에 먹는다(AXUIElement.h의 설명)
AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), AXProbe.timeout)
let ax = AXProbe()
let appIcons = AppIcon()
let tracker = Tracker(probe: ax)

func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
func ms(since t: Date) -> Int { Int(Date().timeIntervalSince(t) * 1000) }
func askAccess() { _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary) }
func primaryNo(_ monitors: [MonitorInfo]) -> Int { monitors.first { $0.primary }?.no ?? 0 }
// NaN · 무한대가 든 rect는 JSON으로 못 보낸다
func finite(_ w: WinInfo) -> Bool { w.rect.allSatisfy { $0.isFinite } }

// 처음 한 번은 앱마다 1초까지 기다려 다 읽어 둔다. 걸린 ms
func seed() -> Int {
    let t0 = Date()
    ax.budget = 1
    tracker.seed()
    ax.budget = 0.3
    return ms(since: t0)
}

// 소켓 없이 한 번만 읽어 찍는다: 앱 없이 창을 인식하는지 보는 길. 창 제목은 글자 수만
if args.count == 2 && args[1] == "--probe" {
    let trusted = AXIsProcessTrusted()
    if !trusted { askAccess() }
    print("손쉬운 사용 권한: \(trusted ? "있음" : "없음")")
    print("창 번호 함수: \(AXProbe.hasWindowNumber ? "있음" : "없음")")
    let monitors = Geometry.monitors(AXProbe.screens())
    print("모니터 \(monitors.count)개")
    for m in monitors { print("  \(m.no)\(m.primary ? "(주)" : "") 작업 영역 \(m.work)") }
    let seedMs = seed()
    let t0 = Date()
    let primary = Geometry.work(monitors, primaryNo(monitors))
    let list = tracker.read(AXProbe.seen(), work: primary, primaryWork: primary).list
    print("seed \(seedMs) ms, 첫 read \(ms(since: t0)) ms, 창 \(list.count)개 (rect는 주 모니터 작업 영역 기준)")
    for w in list {
        let rect = w.rect.map { String(format: "%.3f", $0) }.joined(separator: ", ")
        print("  \(w.hwnd) | \(w.exe) | 제목 \(w.title.count)자 | \(w.minimized ? "최소화" : "-") | [\(rect)]")
    }
    exit(0)
}

let path = Server.socketPath(env: ProcessInfo.processInfo.environment)
let logPath = (path as NSString).deletingLastPathComponent + "/cubespace-win.log"
// 둘째로 뜬 것은 권한 창 · seed를 하기 전에 끝낸다. core는 출력을 버리므로 떠 있는 것의 로그를 비우지 않고 끝에 한 줄만 남긴다
if Server.isRunning(path: path) {
    Log.open(logPath, keep: true)
    Log.write("이미 실행 중: \(path) — 다른 창 프로그램이나 시뮬레이터의 가짜 창이 이 자리를 쥐고 있음")
    exit(0)
}
Log.open(logPath)
// 맨 위의 guard는 뒤의 함수를 지역 함수로 만들어(스레드 경고) if로 쓴다
if !Server.fits(path) {
    Log.write("소켓 경로가 너무 김(\(path.utf8.count)바이트): \(path)")
    exit(1)
}
let startTrusted = AXIsProcessTrusted()
// 권한이 없던 적이 있으면 생긴 뒤 끝낸다. core가 다시 띄우면 seed부터 처음처럼 붙는다
var wasUntrusted = !startTrusted
if !startTrusted { askAccess() }
Log.write("시작: 손쉬운 사용 권한 \(startTrusted ? "있음" : "없음"), 창 번호 함수 \(AXProbe.hasWindowNumber ? "있음" : "없음"), 소켓 \(path)")

var listLogs = 0  // 처음 20번 listWindows만 걸린 시간을 남긴다
var fails = FailMemo()
let attention = AttentionWatch()
var banners = BannerWatch()

// command의 실패는 "명령 …: 실패" 줄이 따로 남아 여기서는 겹쳐 쓰지 않는다
func noteFail(_ type: String, _ text: String) {
    if fails.failed(type, text), type != "command" { Log.write("요청 실패 \(type): \(text)") }
}

func listWindows(_ r: Request, _ send: (String) -> Void, ts: Int64) throws -> String {
    if !AXIsProcessTrusted() {
        wasUntrusted = true
        throw LayoutError(WIN_ERR_ACCESS)
    }
    if wasUntrusted {
        Log.write("손쉬운 사용 권한이 생겨 다시 시작")
        exit(0)
    }
    guard AXProbe.hasWindowNumber else { throw LayoutError(WIN_ERR_NOID) }
    let monitors = Geometry.monitors(AXProbe.screens())
    let t0 = Date()
    let got = tracker.read(AXProbe.seen(), work: Geometry.work(monitors, r.payload["monitor"] as? Int ?? 0),
                           primaryWork: Geometry.work(monitors, primaryNo(monitors)))
    let list = got.list.filter(finite).map(AXProbe.named)
    if listLogs < 20 {
        listLogs += 1
        Log.write("listWindows \(ms(since: t0)) ms, 창 \(list.count)개")
    }
    if !got.closed.isEmpty { Log.write(Layout.countLine("창 닫힘", got.closed)) }
    if got.opened.contains(where: finite) { Log.write(Layout.countLine("창 열림", got.opened.filter(finite).map { $0.hwnd })) }
    for h in got.closed { send(Wire.line(type: "windowClosed", payload: ["hwnd": h], id: nil, ts: ts)) }
    for w in got.opened where finite(w) { send(Wire.line(type: "windowOpened", payload: AXProbe.named(w), id: nil, ts: ts)) }
    // Dock 배지: 바뀌었거나 2초가 지났으면 보낸다(core가 패드에 알림 빛을 돌린다)
    if let apps = attention.poll() {
        send(Wire.line(type: "attention", payload: AttentionPayload(apps: apps), id: nil, ts: ts))
    }
    // 알림 배너: 새로 뜬 배너의 앱마다 한 번 보낸다(배지 없이 오는 알림도 패드에 빛을 돌리게)
    for exe in banners.poll() {
        Log.write("알림 배너 \(exe)")
        send(Wire.line(type: "banner", payload: ["exe": exe], id: nil, ts: ts))
    }
    return Wire.ok(list, id: r.id, ts: ts)
}

// 요청 하나를 처리해 답 한 줄을 만든다. 주 스레드에서만 돈다
func handle(_ r: Request, _ send: (String) -> Void) throws -> String {
    let ts = now()
    let work = { Geometry.work(Geometry.monitors(AXProbe.screens()), r.payload["monitor"] as? Int ?? 0) }
    do {
        let out: String
        switch r.type {
        case "ping": out = Wire.ok(Optional<Int>.none, id: r.id, ts: ts)
        case "listMonitors": out = Wire.ok(Geometry.monitors(AXProbe.screens()), id: r.id, ts: ts)
        case "listWindows": out = try listWindows(r, send, ts: ts)
        case "applyLayout":
            guard let items = Wire.items(r.payload) else { throw LayoutError("items가 없거나 틀림") }
            let t0 = Date()
            let results = Layout.apply(items, work: work(), ax: ax, raise: Set(r.payload["raise"] as? [String] ?? []))
            for x in results where !x.ok { Log.write("배치 안 됨 \(x.hwnd): \(x.error ?? "")") }
            Log.write(Layout.applyLine(results, ms: ms(since: t0), monitor: r.payload["monitor"] as? Int ?? 0))
            out = Wire.ok(results, id: r.id, ts: ts)
        case "cancelPlacement":
            guard let hwnds = r.payload["hwnds"] as? [String] else { throw LayoutError("hwnds가 없거나 틀림") }
            Layout.cancelPlacement(hwnds)
            out = Wire.ok(Optional<Int>.none, id: r.id, ts: ts)
        case "command":
            guard let hwnd = r.payload["hwnd"] as? String, let cmd = r.payload["cmd"] as? String else {
                // noteFail은 command를 건너뛰므로 형식이 틀린 요청도 여기서 한 줄 남긴다
                Log.write(Layout.commandLine(r.payload["cmd"] as? String ?? "?", r.payload["hwnd"] as? String ?? "?", error: "hwnd · cmd가 없음"))
                throw LayoutError("hwnd · cmd가 없음")
            }
            do {
                try Layout.command(hwnd: hwnd, cmd: cmd, work: work(), ax: ax)
            } catch {
                Log.write(Layout.commandLine(cmd, hwnd, error: "\(error)"))
                throw error
            }
            Log.write(Layout.commandLine(cmd, hwnd, error: nil))
            out = Wire.ok(Optional<Int>.none, id: r.id, ts: ts)
        case "appIcon":
            // 창 번호는 10진 문자열. 모르는 창이나 아이콘 없는 앱은 null
            var png: String?
            if let hwnd = (r.payload["hwnd"] as? String).flatMap({ UInt32($0) }), let pid = ax.pid(of: hwnd) {
                png = appIcons.pngFor(NSRunningApplication(processIdentifier: pid))
            }
            out = Wire.ok(png, id: r.id, ts: ts)
        case "launch": throw LayoutError("Mac에서는 하지 않음")
        default: throw LayoutError("모르는 요청: \(r.type)")
        }
        if out.isEmpty { noteFail(r.type, "답을 만들지 못함") } else { fails.succeeded(r.type) }
        return out
    } catch {
        noteFail(r.type, "\(error)")
        throw error
    }
}

// NSWorkspace · NSRunningApplication 값은 주 런루프가 돌 때만 새로 바뀐다(NSRunningApplication.h).
// 그래서 주 스레드는 런루프를 돌리고, seed와 요청 처리는 주 큐에서, 소켓은 따로 띄운 스레드 하나가 맡는다
DispatchQueue.main.async {
    if startTrusted {
        let took = seed()
        Log.write("seed: 표준 창 \(ax.standardCount)개 기억(AX 창 모두 \(ax.count)개), \(took) ms")
    }
    let hello = Wire.line(type: "hello", payload: ["role": "win"], id: nil, ts: now())
    Thread {
        Server.serve(path: path, hello: hello) { r, send in try DispatchQueue.main.sync { try handle(r, send) } }
    }.start()
}
RunLoop.main.run()
