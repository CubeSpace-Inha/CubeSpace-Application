import ApplicationServices
import Cocoa

// core에 오류 글로 그대로 가는 실패
struct LayoutError: Error, CustomStringConvertible {
    var description: String
    init(_ description: String) { self.description = description }
}

// 창 옮기기 · 창 명령(C#의 Layout.cs와 같은 일)
enum Layout {
    static func apply(_ items: [LayoutItem], work: CGRect, ax: AXProbe) -> [ItemResult] {
        items.map { item in
            func fail(_ e: String) -> ItemResult { ItemResult(hwnd: item.hwnd, ok: false, error: e) }
            guard let id = UInt32(item.hwnd), let el = ax.element(id) else { return fail("창 없음") }
            if AXProbe.copy(el, "AXFullScreen") as? Bool == true { return fail("전체 화면 창") }
            if let pid = ax.pid(of: id), let app = NSRunningApplication(processIdentifier: pid), app.isHidden { app.unhide() }
            let wasMin = AXProbe.copy(el, kAXMinimizedAttribute) as? Bool == true
            if wasMin {
                let e = AXUIElementSetAttributeValue(el, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
                if e != .success { return fail("AX 오류 \(e.rawValue)") }
            }
            let r = Geometry.pixels(item.rect, in: work)
            var e = place(el, r)
            // 되살리는 움직임 중에는 자리 넣기가 먹지 않을 수 있어 한 번 더 넣는다
            if e == .success, wasMin, let p = AXProbe.point(el), abs(p.x - r.minX) > 2 || abs(p.y - r.minY) > 2 {
                Thread.sleep(forTimeInterval: 0.1)
                e = place(el, r)
            }
            return e == .success ? ItemResult(hwnd: item.hwnd, ok: true, error: nil) : fail("AX 오류 \(e.rawValue)")
        }
    }

    static func command(hwnd: String, cmd: String, work: CGRect, ax: AXProbe) throws {
        guard let id = UInt32(hwnd), let el = ax.element(id) else { throw LayoutError("창 없음") }
        func check(_ e: AXError) throws { if e != .success { throw LayoutError("AX 오류 \(e.rawValue)") } }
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
            let r = apply([LayoutItem(hwnd: hwnd, rect: cmd == "left" ? [0, 0, 0.5, 1] : [0.5, 0, 1, 1])], work: work, ax: ax)[0]
            if !r.ok { throw LayoutError(r.error ?? "") }
        default:  // top · launch와 모르는 명령
            throw LayoutError("Mac에서는 하지 않음")
        }
    }

    // 실증과 같은 차례: 자리 → 크기
    private static func place(_ el: AXUIElement, _ r: CGRect) -> AXError {
        var p = r.origin, s = r.size
        guard let pv = AXValueCreate(.cgPoint, &p), let sv = AXValueCreate(.cgSize, &s) else { return .failure }
        let e = AXUIElementSetAttributeValue(el, kAXPositionAttribute as CFString, pv)
        return e == .success ? AXUIElementSetAttributeValue(el, kAXSizeAttribute as CFString, sv) : e
    }
}
