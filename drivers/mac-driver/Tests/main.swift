import Foundation
import CoreGraphics
import AppKit

// XCTest 없이 도는 시험 틀. 첫 인자는 견본 폴더(build.sh가 넘긴다)
var passed = 0
var failed: [String] = []
func check(_ ok: Bool, _ name: String) { if ok { passed += 1 } else { failed.append(name) } }

func json(_ s: String) -> [String: Any] { (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] ?? [:] }

// 메시지
let hello = Wire.line(type: "hello", payload: ["role": "win"], id: nil, ts: 5)
let back = Wire.parse(hello)
check(back?.type == "hello", "line→parse type")
check(back?.id == nil, "id nil이면 칸 없음")
check(!hello.contains("\n"), "한 줄")
check(json(hello)["id"] == nil && json(hello)["ts"] as? Int == 5 && json(hello)["v"] as? Int == 1, "봉투 칸")
check(Wire.line(type: "x", payload: ["a": "b/c"], id: "r", ts: 1).contains("b/c"), "슬래시를 그대로")
check(Wire.parse(Wire.ok(Optional<Int>.none, id: "r1", ts: 1))?.id == "r1", "ok id")
check((json(Wire.ok(Optional<Int>.none, id: "r1", ts: 1))["payload"] as? NSDictionary) == ["ok": true, "value": NSNull()] as NSDictionary, "ok null")
check((json(Wire.fail("x", id: nil, ts: 1))["payload"] as? NSDictionary) == ["ok": false, "error": "x"] as NSDictionary, "fail payload")
check(Wire.parse("쓰레기") == nil, "쓰레기는 nil")
check(Wire.parse(#"{"type":"ping","ts":1}"#) == nil, "v 없음은 nil")
check(Wire.parse(#"{"v":2,"type":"ping","ts":1,"payload":{}}"#)?.type == "!version", "v 2는 !version")
let wi = WinInfo(hwnd: "1", exe: "e", title: "t", minimized: false, elevated: false, top: false, rect: [0, 0, 1, 1], z: 0, app: nil)
check(!String(decoding: (try? JSONEncoder().encode(wi)) ?? Data(), as: UTF8.self).contains("app"), "app 없으면 칸 없음")
let ir = ItemResult(hwnd: "1", ok: true, error: nil)
check(!String(decoding: (try? JSONEncoder().encode(ir)) ?? Data(), as: UTF8.self).contains("error"), "error 없으면 칸 없음")
check(Wire.items(["items": [["hwnd": "1", "rect": [0, 0, 0.5, 1]]]]) == [LayoutItem(hwnd: "1", rect: [0, 0, 0.5, 1])], "items 읽기")
check(Wire.items(["items": "x"]) == nil, "items 틀리면 nil")

// 견본
let fixtures = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ""
check(Wire.checkFixtures(dir: fixtures) == [], "저장소 견본 모두 읽힘")
do {
    let fixture = try Data(contentsOf: URL(fileURLWithPath: fixtures).appendingPathComponent("windowOpened.mac.json"))
    let payload = json(String(decoding: fixture, as: UTF8.self))["payload"] as! [String: Any]
    let info = try JSONDecoder().decode(WinInfo.self, from: JSONSerialization.data(withJSONObject: payload))
    let sent = json(String(decoding: try JSONEncoder().encode(info), as: UTF8.self))
    check(sent["iconRgba"] as? String == payload["iconRgba"] as? String, "견본 앱 아이콘이 창 봉투에 보존된다")
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    let colors = [[UInt8]](repeating: [128, 0, 0, 128], count: 32 * 8)
        + [[UInt8]](repeating: [0, 0, 0, 0], count: 32 * 8)
        + [[UInt8]](repeating: [0, 0, 255, 255], count: 32 * 16)
    let image = CGImage(width: 32, height: 32, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: 128,
                        space: space, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                        provider: CGDataProvider(data: Data(colors.flatMap { $0 }) as CFData)!,
                        decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
    let reduced = AppIcon.rgba(image) ?? ""
    check(reduced.count == 512 && reduced.hasPrefix("ff000080") && reduced.hasSuffix("0000ffff"),
          "32×32 아이콘의 행 순서와 반투명 색 보존")
    let big = AppIcon.png(NSImage(cgImage: image, size: NSSize(width: 32, height: 32))) ?? ""
    let pngData = Data(base64Encoded: big) ?? Data()
    let rep = NSBitmapImageRep(data: pngData)
    check(Array(pngData.prefix(4)) == [0x89, 0x50, 0x4E, 0x47] && rep?.pixelsWide == 128 && rep?.pixelsHigh == 128
          && (rep?.colorAt(x: 0, y: 0)?.alphaComponent ?? 0) > 0 && rep?.colorAt(x: 64, y: 48)?.alphaComponent == 0,
          "appIcon PNG는 128px이고 투명을 지킨다")
    let cached = AppIcon()
    let me = NSRunningApplication.current
    let first = cached.pngFor(me)
    check(first == cached.pngFor(me) && cached.pngFor(nil) == nil, "같은 앱의 PNG는 한 번 만들어 기억한다")
}
let tmp = (ProcessInfo.processInfo.environment["TMPDIR"] ?? NSTemporaryDirectory()) + "/mac-driver-fx-\(getpid())"
try? FileManager.default.createDirectory(atPath: tmp, withIntermediateDirectories: true)
try? #"{"v":2,"type":"listMonitors","ts":1,"payload":{}}"#.write(toFile: tmp + "/bad.json", atomically: false, encoding: .utf8)
let badResult = Wire.checkFixtures(dir: tmp)
check(badResult.count == 1 && badResult[0].hasPrefix("bad.json:"), "v 2 견본은 파일 이름이 나옴")
try? FileManager.default.removeItem(atPath: tmp)

// 좌표
let one = Geometry.monitors([ScreenFrame(frame: CGRect(x: 0, y: 0, width: 1728, height: 1117), visible: CGRect(x: 0, y: 0, width: 1728, height: 1084))])
check(one == [MonitorInfo(no: 1, primary: true, work: [0, 33, 1728, 1084])], "모니터 하나")
let two = Geometry.monitors([
    ScreenFrame(frame: CGRect(x: 0, y: 0, width: 1728, height: 1117), visible: CGRect(x: 0, y: 0, width: 1728, height: 1084)),
    ScreenFrame(frame: CGRect(x: -1920, y: 37, width: 1920, height: 1080), visible: CGRect(x: -1920, y: 37, width: 1920, height: 1080)),
])
check(two.count == 2 && two[0].no == 1 && !two[0].primary && two[1].no == 2 && two[1].primary, "모니터 둘 번호 · primary")
check(two[0].work == [-1920, 0, 1920, 1080], "왼쪽 모니터 work 뒤집힘")
check(Geometry.monitors([]) == [], "모니터 없음")
let w1 = Geometry.work(one, 1)
check(w1 == CGRect(x: 0, y: 33, width: 1728, height: 1084), "work 번호")
check(Geometry.work(two, 9) == CGRect(x: 0, y: 33, width: 1728, height: 1084), "없는 번호는 주 모니터")
check(Geometry.work([], 1) == .zero, "모니터 없으면 zero")
let r = CGRect(x: 864, y: 33, width: 864, height: 542)
check(Geometry.norm(r, in: w1) == [0.5, 0, 1, 0.5], "norm")
check(Geometry.pixels([0.5, 0, 1, 0.5], in: w1) == r, "pixels")
check(Geometry.norm(r, in: .zero) == [0, 0, 1, 1], "norm zero")

// 창 기억과 목록 견주기(가짜 Probe)
final class FakeProbe: Probe {
    var pids: Set<Int32> = []
    var wins: [Int32: [Found]?] = [:]       // 값이 nil이면 응답 한도 초과
    var fates: [UInt32: Fate?] = [:]        // 없거나 nil이면 물어보지 못함
    var winCalls: [Int32: Int] = [:]
    var titles: [UInt32: String] = [:]
    var titleCalls: [UInt32] = []
    func title(of id: UInt32) -> String? { titleCalls.append(id); return titles[id] }
    var fateCalls: [UInt32: Int] = [:]
    func regularPids() -> Set<Int32> { pids }
    func windows(of pid: Int32) -> [Found]? { winCalls[pid, default: 0] += 1; return wins[pid] ?? nil }
    func fate(of id: UInt32, pid: Int32) -> Fate? { fateCalls[id, default: 0] += 1; return fates[id] ?? nil }
}
func found(_ id: UInt32, standard: Bool = true, x: Double = 0) -> Found {
    Found(id: id, bundle: "com.x.app", app: "App", title: "t\(id)", standard: standard, bounds: CGRect(x: x, y: 0, width: 100, height: 100))
}
func seenWin(_ id: UInt32, _ pid: Int32 = 7, x: Double = 0) -> Seen { Seen(id: id, pid: pid, bounds: CGRect(x: x, y: 0, width: 100, height: 100)) }
let tw = CGRect(x: 0, y: 0, width: 1000, height: 500)
func hw(_ l: [WinInfo]) -> [String] { l.map { $0.hwnd } }

do {
    let p = FakeProbe(); p.pids = [7, 8, 9]
    var chrome = found(42), edge = found(43)
    chrome.bundle = "com.google.Chrome"; edge.bundle = "com.microsoft.edgemac"
    p.wins = [7: [chrome], 8: [edge], 9: [found(44)]]
    let visible = [seenWin(42), seenWin(43, 8), seenWin(44, 9)]
    let t = Tracker(probe: p)
    _ = t.read(visible, work: tw, primaryWork: tw)
    p.titles = [42: "Tab A", 43: "Tab B", 44: "ignored"]
    _ = t.read(visible, work: tw, primaryWork: tw)
    let current = t.read(visible, work: tw, primaryWork: tw)
    check(current.list.map { $0.title } == ["Tab A", "Tab B", "t44"], "브라우저 탭만 제목을 갱신한다")
    check(p.titleCalls.count <= 3 && !p.titleCalls.contains(44), "브라우저 제목 조회는 한 차례에 한 창까지")
    check(current.opened.isEmpty && p.winCalls == [7: 1, 8: 1, 9: 1], "제목 변경에 전체 창을 다시 조사하지 않는다")
}

do {  // 처음 보는 창, 다시 읽어도 안 부름
    let p = FakeProbe(); p.pids = [7]
    var window = found(42)
    window.iconRgba = String(repeating: "fa0130ff", count: 64)
    p.wins[7] = [window]
    let t = Tracker(probe: p)
    let a = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42"] && hw(a.opened) == ["42"] && a.opened[0].z == 0 && a.closed.isEmpty, "처음 보는 창")
    check(a.list[0].exe == "com.x.app" && a.list[0].app == "App" && !a.list[0].elevated && !a.list[0].top && !a.list[0].minimized, "WinInfo 칸")
    check(a.list[0].iconRgba == window.iconRgba && a.opened[0].iconRgba == window.iconRgba, "목록과 창 열림에 OS 아이콘")
    let b = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(b.opened.isEmpty && hw(b.list) == ["42"] && p.winCalls[7] == 1, "다시 읽어도 안 부름")
}
do {  // 표준이 아닌 창
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42), found(43, standard: false)]
    let t = Tracker(probe: p)
    let a = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    _ = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42"] && p.winCalls[7] == 1, "표준 아닌 창은 목록에 없고 다시 안 부름")
    p.wins[7] = [found(42), found(43)]  // 번호 43이 사라졌다가 다시 쓰이면 새로 물어야 한다
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    let c = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    check(hw(c.list) == ["42", "43"] && p.winCalls[7] == 2, "사라진 표준 아닌 번호는 잊는다")
}
do {  // 한 앱에 처음 보는 창 둘
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42), found(43)]
    let t = Tracker(probe: p)
    let a = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    check(p.winCalls[7] == 1 && hw(a.opened) == ["42", "43"], "한 앱 창 둘은 한 번만 묻고 opened 둘")
    check(t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw).opened.isEmpty, "다음 opened는 빔")
}
do {  // 다시 읽기
    let p = FakeProbe(); p.pids = [7, 9]; p.wins[7] = [found(42)]; p.wins[9] = .some(nil)
    let t = Tracker(probe: p)
    t.seed()
    check(p.winCalls[9] == 1, "seed가 pid 9를 물음")
    p.wins[9] = [found(50)]; p.fates[50] = .hidden
    let a = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(p.winCalls[9] == 2 && hw(a.list) == ["42", "50"] && a.list[1].minimized && hw(a.opened) == ["42", "50"], "다시 읽기로 최소화 창 50")
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(p.winCalls[9] == 2, "받은 뒤엔 다시 안 부름")
    // 또 nil이면 계속 다시 읽는다
    let q = FakeProbe(); q.pids = [9]; q.wins[9] = .some(nil)
    let u = Tracker(probe: q); u.seed(); _ = u.read([], work: tw, primaryWork: tw); _ = u.read([], work: tw, primaryWork: tw)
    check(q.winCalls[9] == 3, "nil이면 read마다 다시")
}
do {  // 1번에서 읽은 앱은 같은 read에서 다시 안 읽음
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = .some(nil)
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    check(p.winCalls[7] == 1, "같은 read에서 같은 앱 한 번(nil이어도)")
    p.wins[7] = [found(42)]
    let a = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(hw(a.opened) == ["42"] && p.winCalls[7] == 2, "응답 없다가 답하면 그때 opened")
}
do {  // 모니터
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]
    let t = Tracker(probe: p)
    let w = CGRect(x: 100, y: 0, width: 200, height: 100)
    let a = t.read([Seen(id: 42, pid: 7, bounds: CGRect(x: 100, y: 0, width: 100, height: 50))], work: w, primaryWork: tw)
    check(a.list[0].rect == [0, 0, 0.5, 0.5] && a.opened[0].rect == [0.1, 0, 0.2, 0.1], "list는 work, opened는 primaryWork 기준")
}
do {  // 최소화
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    p.fates[42] = .hidden
    let a = t.read([], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42"] && a.list[0].minimized && a.closed.isEmpty && a.opened.isEmpty, "숨은 창은 최소화로 남는다")
    let b = t.read([seenWin(42, x: 300)], work: tw, primaryWork: tw)
    check(!b.list[0].minimized && b.opened.isEmpty && b.list[0].rect[0] == 0.3, "다시 보이면 minimized false, opened 없음")
}
do {  // 최소화 창은 마지막 자리 그대로
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]; p.fates[42] = .hidden
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42, x: 200)], work: tw, primaryWork: tw)
    check(t.read([], work: tw, primaryWork: tw).list[0].rect[0] == 0.2, "최소화 창은 마지막 자리")
}
do {  // 닫힘
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    p.fates[42] = .closed
    let a = t.read([], work: tw, primaryWork: tw)
    check(a.list.isEmpty && a.closed == ["42"], "닫힘")
    let b = t.read([], work: tw, primaryWork: tw)
    check(b.closed.isEmpty && p.fateCalls[42] == 1, "닫힘은 한 번만")
}
do {  // 응답 없음: fate nil
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    let a = t.read([], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42"] && !a.list[0].minimized && a.closed.isEmpty, "fate nil이면 앞의 상태로 남는다")
    p.fates[42] = .hidden
    _ = t.read([], work: tw, primaryWork: tw)
    p.fates[42] = .some(nil)
    let b = t.read([], work: tw, primaryWork: tw)
    check(hw(b.list) == ["42"] && b.list[0].minimized && b.closed.isEmpty, "fate nil이면 최소화 상태도 유지")
}
do {  // 꺼진 앱
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42)]
    let t = Tracker(probe: p)
    _ = t.read([seenWin(42)], work: tw, primaryWork: tw)
    p.pids = []; p.fates[42] = .closed
    let a = t.read([], work: tw, primaryWork: tw)
    check(a.list.isEmpty && a.closed == ["42"], "꺼진 앱의 창도 fate로 닫힘")
}
do {  // 차례
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42), found(43), found(44)]; p.fates[44] = .hidden
    let t = Tracker(probe: p)
    t.seed()
    let a = t.read([seenWin(42), seenWin(43)], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42", "43", "44"] && a.list.map { $0.z } == [0, 1, 2], "z 차례")
}
do {  // seed
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = [found(42), found(44)]; p.fates[44] = .hidden
    let t = Tracker(probe: p)
    t.seed()
    let a = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(hw(a.list) == ["42", "44"] && !a.list[0].minimized && a.list[1].minimized && p.winCalls[7] == 1, "seed 뒤 첫 read")
    check(hw(a.opened) == ["42", "44"], "첫 read는 둘 다 opened")
    check(t.read([seenWin(42)], work: tw, primaryWork: tw).opened.isEmpty, "둘째 read opened 빔")
}
do {  // 보통 앱이 아닌 pid
    let p = FakeProbe(); p.pids = [7]; p.wins[8] = [found(60)]
    let t = Tracker(probe: p)
    let a = t.read([seenWin(60, 8)], work: tw, primaryWork: tw)
    check(a.list.isEmpty && p.winCalls[8] == nil, "보통 앱이 아니면 건너뜀")
}

do {  // 다시 읽기 차례 돌리기
    let p = FakeProbe(); p.pids = [9, 11]; p.wins[9] = .some(nil); p.wins[11] = .some(nil)
    let t = Tracker(probe: p)
    t.seed()
    _ = t.read([], work: tw, primaryWork: tw)
    check(p.winCalls[9] == 2 && p.winCalls[11] == 1, "첫 다시 읽기는 pid 9")
    _ = t.read([], work: tw, primaryWork: tw)
    check(p.winCalls[9] == 2 && p.winCalls[11] == 2, "또 nil이면 뒤로 돌려 pid 11을 읽는다")
}
do {  // 놓친 창 세기
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = []
    let t = Tracker(probe: p)
    for _ in 0..<3 { _ = t.read([seenWin(99)], work: tw, primaryWork: tw) }
    check(p.winCalls[7] == 3, "안 내놓는 번호는 1~3번째 read에서 묻는다")
    _ = t.read([seenWin(99)], work: tw, primaryWork: tw)
    check(p.winCalls[7] == 3, "세 번 놓치면 4번째 read는 안 묻는다")
}
do {  // 둘째 답에서 나온 창
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = []
    let t = Tracker(probe: p)
    let a = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(a.list.isEmpty && a.opened.isEmpty, "첫 답엔 없음")
    p.wins[7] = [found(42)]
    let b = t.read([seenWin(42)], work: tw, primaryWork: tw)
    check(hw(b.list) == ["42"] && hw(b.opened) == ["42"], "둘째 답에 나오면 목록과 opened에")
}
do {  // 화면에서 나가면 센 횟수를 버린다
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = []
    let t = Tracker(probe: p)
    for _ in 0..<2 { _ = t.read([seenWin(99)], work: tw, primaryWork: tw) }
    _ = t.read([], work: tw, primaryWork: tw)
    for _ in 0..<3 { _ = t.read([seenWin(99)], work: tw, primaryWork: tw) }
    check(p.winCalls[7] == 5, "다시 나타나면 처음부터 세 번 묻는다")
    _ = t.read([seenWin(99)], work: tw, primaryWork: tw)
    check(p.winCalls[7] == 5, "그 뒤엔 안 묻는다")
}
do {  // nil 답은 놓친 것으로 세지 않는다
    let p = FakeProbe(); p.pids = [7]; p.wins[7] = .some(nil)
    let t = Tracker(probe: p)
    for _ in 0..<4 { _ = t.read([seenWin(99)], work: tw, primaryWork: tw) }
    p.wins[7] = [found(99)]
    check(hw(t.read([seenWin(99)], work: tw, primaryWork: tw).list) == ["99"], "nil 답은 놓친 횟수에 안 든다")
}

// 소켓 경로(Node os.tmpdir() + pipePath와 같은 규칙)
check(Server.socketPath(env: ["TMPDIR": "/var/folders/x/T/"]) == "/var/folders/x/T/cubespace-win.sock", "TMPDIR 끝의 / 하나를 뗌")
check(Server.socketPath(env: ["TMP": "/t"]) == "/t/cubespace-win.sock", "TMPDIR 없으면 TMP")
check(Server.socketPath(env: ["TMPDIR": "", "TMP": "", "TEMP": "/e/"]) == "/e/cubespace-win.sock", "빈 값은 건너뛰고 TEMP")
check(Server.socketPath(env: [:]) == "/tmp/cubespace-win.sock", "셋 다 없으면 /tmp")
check(Server.socketPath(env: ["TMPDIR": "/x", "CUBESPACE_PIPE_TAG": "a1"]) == "/x/cubespace-win-a1.sock", "태그")
check(Server.socketPath(env: ["TMPDIR": "/x", "CUBESPACE_PIPE_TAG": ""]) == "/x/cubespace-win.sock", "빈 태그는 안 붙임")
check(Server.socketPath(env: ["TMPDIR": "/"]) == "/cubespace-win.sock", "루트 폴더")

// 답 한 줄
let pingLine = Wire.line(type: "ping", payload: [String: String](), id: "r7", ts: 1)
func payloadOf(_ s: String?) -> NSDictionary? { json(s ?? "")["payload"] as? NSDictionary }
var calls = 0
let pong = Server.reply(to: pingLine, ts: 9) { r in calls += 1; return r.type == "ping" ? Wire.ok(Optional<Int>.none, id: r.id, ts: 9) : "" }
check(payloadOf(pong) == ["ok": true, "value": NSNull()] as NSDictionary && json(pong ?? "")["id"] as? String == "r7"
      && json(pong ?? "")["type"] as? String == "result" && calls == 1, "ping 답은 ok null, 같은 id")
let thrown = Server.reply(to: pingLine, ts: 9) { _ in throw LayoutError("창 없음") }
check(payloadOf(thrown) == ["ok": false, "error": "창 없음"] as NSDictionary && json(thrown ?? "")["id"] as? String == "r7", "던지면 ok false와 글")
let listLine = Wire.line(type: "listWindows", payload: ["monitor": 1], id: "r8", ts: 1)
let access = Server.reply(to: listLine, ts: 9) { _ in throw LayoutError(WIN_ERR_ACCESS) }
check(payloadOf(access)?["error"] as? String == "손쉬운 사용 권한 없음", "권한 오류 글이 글자 하나까지 같음")
let blank = Server.reply(to: pingLine, ts: 9) { _ in "" }
check(payloadOf(blank) == ["ok": false, "error": "답을 만들지 못함"] as NSDictionary && json(blank ?? "")["id"] as? String == "r7", "빈 답 대신 fail")
calls = 0
check(Server.reply(to: "", ts: 9) { _ in calls += 1; return "x" } == nil, "빈 줄은 nil")
check(Server.reply(to: "쓰레기", ts: 9) { _ in calls += 1; return "x" } == nil, "JSON 아닌 줄은 nil")
check(Server.reply(to: #"{"v":2,"type":"ping","id":"r1","ts":1,"payload":{}}"#, ts: 9) { _ in calls += 1; return "x" } == "!close", "v 2는 !close")
check(calls == 0, "버리거나 끊는 줄은 handle을 안 부름")

// 소켓 경로 길이(sun_path 104바이트, 끝의 0 하나)
check(Server.fits("/" + String(repeating: "a", count: 102)), "103바이트는 통과")
check(!Server.fits("/" + String(repeating: "a", count: 103)), "104바이트는 거절")
check(!Server.fits(String(repeating: "가", count: 35)), "글자 수가 아니라 바이트로 잰다")

// 이미 실행 중인지(진짜 소켓이 필요한 쪽은 손으로 확인한다)
check(!Server.isRunning(path: "/cubespace-none-\(getpid())/cubespace-win.sock"), "아무도 없는 경로는 실행 중 아님")
check(!Server.isRunning(path: "/" + String(repeating: "a", count: 200)), "sun_path에 안 들어가는 경로는 실행 중 아님")

// 같은 실패는 한 번만 남기고, 같은 type이 성공하면 잊는다
var memo = FailMemo()
check(memo.failed("listWindows", WIN_ERR_ACCESS), "처음 실패는 남김")
check(!memo.failed("listWindows", WIN_ERR_ACCESS), "같은 실패는 다시 안 남김")
memo.succeeded("ping")
check(!memo.failed("listWindows", WIN_ERR_ACCESS), "다른 type이 성공해도 안 잊음")
check(memo.failed("command", "창 없음"), "type마다 따로 기억")
check(memo.failed("listWindows", WIN_ERR_NOID), "같은 type의 다른 글은 남김")
memo.succeeded("listWindows")
check(memo.failed("listWindows", WIN_ERR_NOID), "같은 type이 성공한 뒤의 실패는 다시 남김")
check(!memo.failed("command", "창 없음"), "다른 type의 기억은 그대로")

// 되살린 창을 다시 넣을지(2 px 넘게 어긋났는가)
let want = CGRect(x: 100, y: 50, width: 800, height: 600)
check(!Layout.drifted(want.origin, want.size, from: want), "같으면 안 어긋남")
check(!Layout.drifted(CGPoint(x: 102, y: 48), CGSize(width: 802, height: 598), from: want), "2 px까지는 안 어긋남")
check(Layout.drifted(CGPoint(x: 103, y: 50), want.size, from: want), "x 3 px은 어긋남")
check(Layout.drifted(CGPoint(x: 100, y: 47.5), want.size, from: want), "y 2.5 px은 어긋남")
check(Layout.drifted(want.origin, CGSize(width: 800, height: 597), from: want), "크기 3 px도 어긋남")

// 자리 → 크기 setter 결과 합치기: 응답 한도 넘김(.cannotComplete)은 실패가 아니라 느림
check(Layout.joined(.success) { .success } == .success, "둘 다 성공")
check(Layout.joined(.cannotComplete) { .success } == .cannotComplete, "자리가 느려도 크기를 맞추고 느림")
check(Layout.joined(.success) { .cannotComplete } == .cannotComplete, "크기가 느리면 느림")
var sized = false
check(Layout.joined(.failure) { sized = true; return .success } == .failure && !sized, "자리의 다른 오류는 실패, 크기는 안 부름")
check(Layout.joined(.cannotComplete) { .invalidUIElement } == .invalidUIElement, "크기의 다른 오류는 실패")
check(Layout.needsFollowUp(restored: true, setterResult: .success), "되살림 + 성공은 다시 봄")
check(Layout.needsFollowUp(restored: false, setterResult: .cannotComplete), "느렸던 창은 다시 봄")
check(!Layout.needsFollowUp(restored: false, setterResult: .success), "안 되살림 + 성공은 안 봄")
check(!Layout.needsFollowUp(restored: false, setterResult: .invalidUIElement), "다른 AX 오류는 안 봄")

// 새 전체 배치는 빠진 창의 보정까지 취소한다. 개별 창 명령은 다른 창을 건드리지 않는다.
var followUps = PlacementFollowUps()
let removed = followUps.track(1, fromLayout: true)
let separate = followUps.track(2, fromLayout: false)
followUps.beginLayout()
check(!followUps.isCurrent(1, removed) && followUps.isCurrent(2, separate), "빠진 창의 옛 보정 취소")
let replaced = followUps.track(1, fromLayout: true)
check(!followUps.isCurrent(1, removed) && followUps.isCurrent(1, replaced), "다시 놓아도 옛 보정은 취소")
followUps.cancel(2)
check(!followUps.isCurrent(2, separate) && followUps.isCurrent(1, replaced), "최소화·닫기는 해당 창만 취소")

// 앱 이름을 모르면(빈 글) app 칸을 보내지 않는다
var unnamed = wi
unnamed.app = ""
check(AXProbe.named(unnamed).app == nil, "빈 앱 이름은 nil")
var named = wi
named.app = "App"
check(AXProbe.named(named).app == "App", "앱 이름은 그대로")

// 성공한 일을 남기는 로그 글(창 번호 · 개수 · ms만)
let applied = [ItemResult(hwnd: "167", ok: true, error: nil), ItemResult(hwnd: "5", ok: false, error: "창 없음"), ItemResult(hwnd: "9429", ok: true, error: nil)]
check(Layout.applyLine(applied, ms: 12, monitor: 1) == "배치 3개: 성공 2 실패 1, 12 ms, 모니터 1 [167, 9429]", "배치 줄")
check(Layout.applyLine([ItemResult(hwnd: "1", ok: false, error: "창 없음"), ItemResult(hwnd: "2", ok: false, error: "창 없음")], ms: 0, monitor: 0) == "배치 2개: 성공 0 실패 2, 0 ms, 모니터 0", "성공이 없으면 번호 목록 없음")
check(Layout.commandLine("minOnly", "7", error: nil) == "명령 minOnly 7: 성공", "명령 성공 줄")
check(Layout.commandLine("minOnly", "7", error: "창 없음") == "명령 minOnly 7: 실패 창 없음", "명령 실패 줄")
check(Layout.countLine("창 열림", ["3", "8"]) == "창 열림 3, 8", "열림 줄")

// 로그: 이미 떠 있는 것의 로그는 비우지 않고 끝에 덧붙인다. 평소 시작은 비운다
let logFile = tmp + "-log.txt"
try? "앞 줄\n".write(toFile: logFile, atomically: false, encoding: .utf8)
Log.open(logFile, keep: true)
Log.write("덧붙임")
let kept = (try? String(contentsOfFile: logFile, encoding: .utf8)) ?? ""
check(kept.hasPrefix("앞 줄\n[mac ") && kept.hasSuffix("] 덧붙임\n"), "keep이면 앞 내용 뒤에 덧붙임")
Log.open(logFile)
check(((try? String(contentsOfFile: logFile, encoding: .utf8)) ?? "x").isEmpty, "평소 시작은 비움")
try? FileManager.default.removeItem(atPath: logFile)

// Dock 배지 읽기
check(Attention.badge("3") == 3 && Attention.badge("•") == 1 && Attention.badge(nil) == nil && Attention.badge("") == nil && Attention.badge("0") == nil, "배지 숫자")
let dockApps = Attention.parseDockItems([
    DockItem(title: "카카오톡", label: "3", url: "k"),
    DockItem(title: "메모", label: nil, url: "m"),
    DockItem(title: "앱", label: "•", url: "a"),
    DockItem(title: "모름", label: "2", url: nil),
], resolve: { $0.url })
check(dockApps == [AttentionApp(exe: "k", badge: 3), AttentionApp(exe: "a", badge: 1)], "배지 있는 앱만, 번들 id를 못 얻으면 뺌")

// 알림 배너: 설명 글은 "앱 이름 제목, 본문"(맥에서 읽은 실물: "CubeSpace CubeSpace, 창 알림 테스트예요")
let running = [RunningApp(name: "Mail", bundle: "com.apple.mail"), RunningApp(name: "Google Chrome", bundle: "com.google.Chrome"),
               RunningApp(name: "Google", bundle: "x.google"), RunningApp(name: "CubeSpace", bundle: "org.cubespace")]
check(Banner.app(of: "CubeSpace CubeSpace, 창 알림 테스트예요", running: running) == "org.cubespace", "설명 앞의 앱 이름으로 번들 id")
check(Banner.app(of: "Google Chrome 새 메일, 안녕", running: running) == "com.google.Chrome", "가장 긴 앱 이름을 고름")
check(Banner.app(of: "Mail, 본문", running: running) == "com.apple.mail", "이름 뒤가 쉼표여도 됨")
check(Banner.app(of: "Mailbox 제목", running: running) == nil, "이름 뒤가 낱말로 이어지면 다른 앱")
check(Banner.app(of: "모르는앱 제목", running: running) == nil, "떠 있는 앱이 아니면 nil")
check(Banner.app(of: "", running: running) == nil, "빈 설명은 nil")

var watch = BannerWatch()
check(watch.fresh([BannerItem(id: "a", text: "Mail 1")]) == [], "처음 읽은 배너는 새 알림이 아님")
check(watch.fresh([BannerItem(id: "a", text: "Mail 1"), BannerItem(id: "b", text: "Mail 2")]) == [BannerItem(id: "b", text: "Mail 2")], "새 id만 새 알림")
check(watch.fresh([BannerItem(id: "b", text: "Mail 2")]) == [], "이미 본 배너는 다시 세지 않음")
check(watch.fresh([]) == [] && watch.fresh([BannerItem(id: "a", text: "Mail 1")]) == [], "사라졌다 다시 보인 배너도 다시 세지 않음")
var many = BannerWatch()
_ = many.fresh([])
for i in 0..<(BannerWatch.remember + 5) { _ = many.fresh([BannerItem(id: "\(i)", text: "")]) }
check(many.seenCount == BannerWatch.remember, "기억하는 id 수에 한도")

if failed.isEmpty { print("\(passed)개 통과"); exit(0) }
print("\(passed)개 통과, 실패 \(failed.count)개:")
for n in failed { print("  FAIL \(n)") }
exit(1)
