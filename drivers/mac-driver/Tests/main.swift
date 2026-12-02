import Foundation
import CoreGraphics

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

if failed.isEmpty { print("\(passed)개 통과"); exit(0) }
print("\(passed)개 통과, 실패 \(failed.count)개:")
for n in failed { print("  FAIL \(n)") }
exit(1)
