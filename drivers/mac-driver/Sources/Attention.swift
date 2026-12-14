import ApplicationServices
import Cocoa

// Dock 배지(읽지 않은 알림 숫자)를 손쉬운 사용(AX)으로 읽는다. 규약은 packages/protocol/src/win.ts의 attention
struct DockItem: Equatable { var title: String; var label: String?; var url: String? }

enum Attention {
    // 배지 숫자: 숫자면 그 값, 숫자가 아닌 배지("•" 등)는 1, 비었거나 0이면 배지 없음(nil)
    static func badge(_ label: String?) -> Int? {
        guard let t = label?.trimmingCharacters(in: .whitespaces), !t.isEmpty else { return nil }
        guard let n = Int(t) else { return 1 }
        return n > 0 ? n : nil
    }

    // Dock 항목들 → 배지가 있는 앱. 앱 식별자(번들 id)를 못 얻는 항목은 뺀다. resolve는 항목 → 번들 id
    static func parseDockItems(_ items: [DockItem], resolve: (DockItem) -> String?) -> [AttentionApp] {
        items.compactMap { item in
            guard let n = badge(item.label), let id = resolve(item) else { return nil }
            return AttentionApp(exe: id, badge: n)
        }
    }

    static func bundleId(_ item: DockItem) -> String? {
        guard let s = item.url, let url = URL(string: s) else { return nil }
        return Bundle(url: url)?.bundleIdentifier
    }

    private static func attr(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
        var v: CFTypeRef?
        return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
    }

    // Dock 프로세스의 AX 목록에서 항목을 읽는다. 못 읽으면 nil(권한 없음 · Dock이 없음 · 응답 없음)
    static func readDock() -> [DockItem]? {
        guard let dock = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first else { return nil }
        let root = AXUIElementCreateApplication(dock.processIdentifier)
        guard let top = attr(root, kAXChildrenAttribute as String) as? [AXUIElement] else { return nil }
        var out: [DockItem] = []
        for list in top where (attr(list, kAXRoleAttribute as String) as? String) == "AXList" {
            for el in (attr(list, kAXChildrenAttribute as String) as? [AXUIElement]) ?? [] {
                let title = (attr(el, kAXTitleAttribute as String) as? String) ?? ""
                let label = attr(el, "AXStatusLabel") as? String
                let url = (attr(el, kAXURLAttribute as String) as? URL)?.absoluteString
                out.append(DockItem(title: title, label: label, url: url))
            }
        }
        return out
    }
}

// 500 ms마다 Dock을 읽고, 배지 목록이 바뀌었거나 마지막으로 보낸 지 2초가 지났으면 보낼 목록을 돌려준다
final class AttentionWatch {
    static let readEvery: TimeInterval = 0.5
    static let resendEvery: TimeInterval = 2
    private var lastRead = Date.distantPast
    private var lastSent = Date.distantPast
    private var last: [AttentionApp]? = nil

    func poll(now: Date = Date()) -> [AttentionApp]? {
        guard now.timeIntervalSince(lastRead) >= AttentionWatch.readEvery else { return nil }
        lastRead = now
        guard let items = Attention.readDock() else { return nil }
        let apps = Attention.parseDockItems(items, resolve: Attention.bundleId).sorted { $0.exe < $1.exe }
        guard apps != last || now.timeIntervalSince(lastSent) >= AttentionWatch.resendEvery else { return nil }
        last = apps
        lastSent = now
        return apps
    }
}
