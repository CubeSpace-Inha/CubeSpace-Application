import ApplicationServices
import Cocoa

// 진짜 Probe: 손쉬운 사용(AX)으로 앱의 창을 읽는다. 호출 모양은 실증 스크립트(spike-mac-ax.swift)와 같다
final class AXProbe: Probe {
    static let timeout: Float = 0.3

    // 창 번호를 주는 비공개 함수. 없을 수 있어 실행할 때 찾는다
    private typealias GetWindowFn = @convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError
    private static let getWindow: GetWindowFn? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "_AXUIElementGetWindow").map {
        unsafeBitCast($0, to: GetWindowFn.self)
    }
    static var hasWindowNumber: Bool { getWindow != nil }

    var budget: TimeInterval = 0.3  // 앱 하나를 읽는 전체 한도(창이 많은 느린 앱이 한도의 몇 배를 쓰지 않게)
    private var elements: [UInt32: AXUIElement] = [:]
    private var pids: [UInt32: Int32] = [:]
    private var standard: Set<UInt32> = []
    private let icons = AppIcon()

    var count: Int { elements.count }  // 기억한 창(표준이 아닌 창도 든다)
    var standardCount: Int { standard.count }
    func element(_ id: UInt32) -> AXUIElement? { elements[id] }
    func pid(of id: UInt32) -> Int32? { pids[id] }

    func regularPids() -> Set<Int32> {
        Set(NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.map { $0.processIdentifier })
    }

    func windows(of pid: Int32) -> [Found]? {
        let t0 = Date()
        var v: CFTypeRef?
        let err = AXUIElementCopyAttributeValue(AXUIElementCreateApplication(pid), kAXWindowsAttribute as CFString, &v)
        if err == .cannotComplete { return nil }
        guard err == .success, let list = v as? [AXUIElement] else { return [] }
        let app = NSRunningApplication(processIdentifier: pid)
        var out: [Found] = []
        var seenEls: [UInt32: AXUIElement] = [:]
        for w in list {
            if Date().timeIntervalSince(t0) > budget { return nil }
            var id: CGWindowID = 0
            guard let get = AXProbe.getWindow, get(w, &id) == .success else { continue }
            let pos = AXProbe.point(w) ?? .zero, size = AXProbe.size(w) ?? .zero
            out.append(Found(
                id: id, bundle: app?.bundleIdentifier ?? "", app: app?.localizedName ?? "",
                title: AXProbe.copy(w, kAXTitleAttribute) as? String ?? "",
                standard: AXProbe.copy(w, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole as String,
                bounds: CGRect(origin: pos, size: size)))
            seenEls[id] = w
        }
        // 한도를 넘겨 nil로 돌려준 앱은 앞에 기억한 요소를 그대로 둔다(fate가 닫힘으로 잘못 보지 않게)
        for (id, w) in seenEls { elements[id] = w; pids[id] = pid }
        let icon = out.contains(where: { $0.standard }) ? icons.read(app) : nil
        for i in out.indices {
            if out[i].standard { standard.insert(out[i].id); out[i].iconRgba = icon }
            else { standard.remove(out[i].id) }
        }
        return out
    }

    func title(of id: UInt32) -> String? {
        guard let el = elements[id] else { return nil }
        return AXProbe.copy(el, kAXTitleAttribute) as? String
    }

    func fate(of id: UInt32, pid: Int32) -> Fate? {
        let app = NSRunningApplication(processIdentifier: pid)
        guard let app, !app.isTerminated, let el = elements[id] else { forget(id); return .closed }
        var v: CFTypeRef?
        switch AXUIElementCopyAttributeValue(el, kAXMinimizedAttribute as CFString, &v) {
        case .success: return .hidden
        case .invalidUIElement: forget(id); return .closed
        default: return nil  // .cannotComplete(응답 한도) 등: 앱은 떠 있으니 닫혔다고 하지 않는다
        }
    }

    private func forget(_ id: UInt32) { elements[id] = nil; pids[id] = nil; standard.remove(id) }

    // 앱 이름을 못 얻은 창(localizedName이 없거나 빈 글)은 app 칸을 보내지 않는다. core가 번들 id로 이름을 정한다
    static func named(_ w: WinInfo) -> WinInfo {
        var w = w
        if w.app?.isEmpty == true { w.app = nil }
        return w
    }

    // CG 화면 목록(앞 → 뒤)에서 보통 창 층(0)만
    static func seen() -> [Seen] {
        let raw = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
        return raw.compactMap { d in
            guard (d[kCGWindowLayer as String] as? Int) == 0,
                  let id = d[kCGWindowNumber as String] as? CGWindowID,
                  let pid = d[kCGWindowOwnerPID as String] as? pid_t,
                  let b = d[kCGWindowBounds as String] as? NSDictionary,
                  let rect = CGRect(dictionaryRepresentation: b as CFDictionary)
            else { return nil }
            return Seen(id: id, pid: pid, bounds: rect)
        }
    }

    static func screens() -> [ScreenFrame] {
        NSScreen.screens.map { ScreenFrame(frame: $0.frame, visible: $0.visibleFrame) }
    }

    static func copy(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
        var v: CFTypeRef?
        return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
    }

    static func point(_ el: AXUIElement) -> CGPoint? {
        guard let v = copy(el, kAXPositionAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
        var p = CGPoint.zero
        return AXValueGetValue(v as! AXValue, .cgPoint, &p) ? p : nil
    }

    static func size(_ el: AXUIElement) -> CGSize? {
        guard let v = copy(el, kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
        var s = CGSize.zero
        return AXValueGetValue(v as! AXValue, .cgSize, &s) ? s : nil
    }
}
