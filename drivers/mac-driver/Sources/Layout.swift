import ApplicationServices
import Cocoa

// core에 오류 글로 그대로 가는 실패
struct LayoutError: Error, CustomStringConvertible {
    var description: String
    init(_ description: String) { self.description = description }
}

// 되살림·느린 응답의 지연 보정은 그 창의 마지막 요청에만 속한다.
struct PlacementFollowUps {
    private var pending: [UInt32: (token: UUID, fromLayout: Bool)] = [:]

    mutating func beginLayout() { pending = pending.filter { !$0.value.fromLayout } }
    mutating func cancel(_ id: UInt32) { pending.removeValue(forKey: id) }
    mutating func track(_ id: UInt32, fromLayout: Bool) -> UUID {
        let token = UUID()
        pending[id] = (token, fromLayout)
        return token
    }
    func isCurrent(_ id: UInt32, _ token: UUID) -> Bool { pending[id]?.token == token }
}

// 창 옮기기 · 창 명령(C#의 Layout.cs와 같은 일)
enum Layout {
    private static var followUps = PlacementFollowUps()

    static func cancelPlacement(_ hwnds: [String]) {
        for id in hwnds.compactMap(UInt32.init) { followUps.cancel(id) }
    }

    static func apply(_ items: [LayoutItem], work: CGRect, ax: AXProbe, fullLayout: Bool = true, raise: Set<String> = []) -> [ItemResult] {
        if fullLayout { followUps.beginLayout() }
        return items.map { item in
            func fail(_ e: String) -> ItemResult { ItemResult(hwnd: item.hwnd, ok: false, error: e) }
            guard let id = UInt32(item.hwnd) else { return fail("창 없음") }
            followUps.cancel(id)
            guard let el = ax.element(id) else { return fail("창 없음") }
            if AXProbe.copy(el, "AXFullScreen") as? Bool == true { return fail("전체 화면 창") }
            var restored = false
            if let pid = ax.pid(of: id), let app = NSRunningApplication(processIdentifier: pid), app.isHidden {
                app.unhide()
                restored = true
            }
            if AXProbe.copy(el, kAXMinimizedAttribute) as? Bool == true {
                let e = AXUIElementSetAttributeValue(el, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
                if e != .success { return fail("AX 오류 \(e.rawValue)") }
                restored = true
            }
            let r = Geometry.pixels(item.rect, in: work)
            let e = place(el, r)
            if e == .cannotComplete { Log.write("느림 \(id)") } else if e != .success { return fail("AX 오류 \(e.rawValue)") }
            if raise.contains(item.hwnd) { bringToFront(el, pid: ax.pid(of: id)) }
            // 되살리는 움직임 · 드러내기(unhide는 비동기)가 끝난 뒤나 setter가 느렸던(.cannotComplete) 창은
            // 자리가 안 맞을 수 있어 0.3 · 0.7초 뒤 다시 본다. 답은 기다리지 않는다
            if needsFollowUp(restored: restored, setterResult: e) {
                let mine = followUps.track(id, fromLayout: fullLayout)
                for delay in [0.3, 0.7] {
                    DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                        guard followUps.isCurrent(id, mine) else { return }
                        defer { if delay == 0.7 { followUps.cancel(id) } }
                        guard AXProbe.copy(el, kAXMinimizedAttribute) as? Bool != true,
                              let p = AXProbe.point(el), let s = AXProbe.size(el), drifted(p, s, from: r)
                        else { return }
                        _ = place(el, r)
                        Log.write("다시 맞춤 \(id)")
                    }
                }
            }
            return ItemResult(hwnd: item.hwnd, ok: true, error: nil)
        }
    }

    // 로그 글: 창 제목 · 앱 이름 없이 번호 · 개수 · ms만 담는다
    static func applyLine(_ results: [ItemResult], ms: Int, monitor: Int) -> String {
        let oks = results.filter { $0.ok }.map { $0.hwnd }
        let head = "배치 \(results.count)개: 성공 \(oks.count) 실패 \(results.count - oks.count), \(ms) ms, 모니터 \(monitor)"
        return oks.isEmpty ? head : head + " [" + oks.joined(separator: ", ") + "]"
    }

    static func commandLine(_ cmd: String, _ hwnd: String, error: String?) -> String {
        "명령 \(cmd) \(hwnd): " + (error.map { "실패 \($0)" } ?? "성공")
    }

    static func countLine(_ label: String, _ hwnds: [String]) -> String { label + " " + hwnds.joined(separator: ", ") }

    // 뒤따라 다시 볼 창인가: 되살렸거나 setter가 응답 한도를 넘긴 창
    static func needsFollowUp(restored: Bool, setterResult: AXError) -> Bool {
        restored || setterResult == .cannotComplete
    }

    // 자리나 크기가 바란 값과 2 px 넘게 다른가
    static func drifted(_ p: CGPoint, _ s: CGSize, from r: CGRect) -> Bool {
        [p.x - r.minX, p.y - r.minY, s.width - r.width, s.height - r.height].contains { abs($0) > 2 }
    }

    static func command(hwnd: String, cmd: String, work: CGRect, ax: AXProbe) throws {
        guard let id = UInt32(hwnd), let el = ax.element(id) else { throw LayoutError("창 없음") }
        func check(_ e: AXError) throws { if e != .success { throw LayoutError("AX 오류 \(e.rawValue)") } }
        if ["minOnly", "min", "close"].contains(cmd) { followUps.cancel(id) }
        let minimized = { AXProbe.copy(el, kAXMinimizedAttribute) as? Bool == true }
        switch cmd {
        case "minOnly":
            if !minimized() { try check(AXUIElementSetAttributeValue(el, kAXMinimizedAttribute as CFString, kCFBooleanTrue)) }
        case "min":  // 최소화 ↔ 올리기
            let was = minimized()
            try check(AXUIElementSetAttributeValue(el, kAXMinimizedAttribute as CFString, was ? kCFBooleanFalse : kCFBooleanTrue))
            if was { _ = AXUIElementPerformAction(el, kAXRaiseAction as CFString) }
        case "close":
            var button: CFTypeRef?
            try check(AXUIElementCopyAttributeValue(el, kAXCloseButtonAttribute as CFString, &button))
            guard let button, CFGetTypeID(button) == AXUIElementGetTypeID() else { throw LayoutError("AX 오류 \(AXError.noValue.rawValue)") }
            try check(AXUIElementPerformAction(button as! AXUIElement, kAXPressAction as CFString))
        case "left", "right":
            let r = apply([LayoutItem(hwnd: hwnd, rect: cmd == "left" ? [0, 0, 0.5, 1] : [0.5, 0, 1, 1])], work: work, ax: ax, fullLayout: false)[0]
            if !r.ok { throw LayoutError(r.error ?? "") }
        default:  // top · launch와 모르는 명령
            throw LayoutError("Mac에서는 하지 않음")
        }
    }

    // 새로 배정된 창을 맨 앞으로: 창을 올리고(AXRaise) 그 앱을 앞으로 가져온다
    private static func bringToFront(_ el: AXUIElement, pid: pid_t?) {
        _ = AXUIElementPerformAction(el, kAXRaiseAction as CFString)
        if let pid, let app = NSRunningApplication(processIdentifier: pid) { app.activate(options: [.activateIgnoringOtherApps]) }
    }

    // 실증과 같은 차례: 자리 → 크기
    private static func place(_ el: AXUIElement, _ r: CGRect) -> AXError {
        var p = r.origin, s = r.size
        guard let pv = AXValueCreate(.cgPoint, &p), let sv = AXValueCreate(.cgSize, &s) else { return .failure }
        return joined(AXUIElementSetAttributeValue(el, kAXPositionAttribute as CFString, pv)) {
            AXUIElementSetAttributeValue(el, kAXSizeAttribute as CFString, sv)
        }
    }

    // 자리 setter 결과와 크기 setter를 하나로. 응답 한도를 넘긴 setter(.cannotComplete)는 반영됐을 수 있어(AXUIElement.h)
    // 멈추지 않고 크기도 맞추며, 다른 오류가 없으면 .cannotComplete(느림)로 돌려준다
    static func joined(_ pos: AXError, _ size: () -> AXError) -> AXError {
        guard pos == .success || pos == .cannotComplete else { return pos }
        let e = size()
        return e == .success ? pos : e
    }
}
