import ApplicationServices
import Cocoa

// 알림 배너(Dock 배지 없이 뜨는 알림)를 손쉬운 사용(AX)으로 읽는다. 규약은 packages/protocol/src/win.ts의 banner.
// 알림 센터(com.apple.notificationcenterui)의 시스템 대화상자 창 안에 역할 AXNotificationCenterBanner인 요소가 배너 하나이고,
// AXIdentifier는 알림마다 다른 값, 설명 글은 "앱 이름 제목, 본문"이다(macOS 27에서 읽은 실물). 문서로 정해진 구조가 아니라 바뀔 수 있다
struct BannerItem: Equatable { var id: String; var text: String }
struct RunningApp: Equatable { var name: String; var bundle: String }

enum Banner {
    // 설명 글 앞의 앱 이름 → 번들 id. 이름 뒤는 공백 · 쉼표 · 끝이어야 하고, 여럿 맞으면 가장 긴 이름
    static func app(of text: String, running: [RunningApp]) -> String? {
        let hits = running.filter { a in
            guard !a.name.isEmpty, text.hasPrefix(a.name) else { return false }
            let rest = text.dropFirst(a.name.count)
            return rest.isEmpty || rest.first == " " || rest.first == ","
        }
        return hits.max { $0.name.count < $1.name.count }?.bundle
    }

    static func running() -> [RunningApp] {
        NSWorkspace.shared.runningApplications.compactMap { a in
            guard let name = a.localizedName, let id = a.bundleIdentifier else { return nil }
            return RunningApp(name: name, bundle: id)
        }
    }

    private static func attr(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
        var v: CFTypeRef?
        return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
    }

    // 지금 화면의 배너. 못 읽으면 nil(권한 없음 · 알림 센터가 없음 · 응답 없음)
    static func read() -> [BannerItem]? {
        guard let nc = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.notificationcenterui").first
        else { return nil }
        guard let wins = attr(AXUIElementCreateApplication(nc.processIdentifier), kAXWindowsAttribute as String) as? [AXUIElement]
        else { return nil }
        var out: [BannerItem] = []
        // 바탕화면 위젯도 이 앱의 창(역할 AXUnknown)이라 시스템 대화상자 창만 본다
        for w in wins where (attr(w, kAXSubroleAttribute as String) as? String) == "AXSystemDialog" { collect(w, 0, &out) }
        return out
    }

    private static func collect(_ el: AXUIElement, _ depth: Int, _ out: inout [BannerItem]) {
        if (attr(el, kAXSubroleAttribute as String) as? String) == "AXNotificationCenterBanner" {
            let id = attr(el, kAXIdentifierAttribute as String) as? String ?? ""
            let text = (attr(el, "AXAttributedDescription") as? NSAttributedString)?.string
                ?? attr(el, kAXDescriptionAttribute as String) as? String ?? ""
            if !id.isEmpty { out.append(BannerItem(id: id, text: text)) }
            return
        }
        guard depth < 6 else { return }
        for c in (attr(el, kAXChildrenAttribute as String) as? [AXUIElement]) ?? [] { collect(c, depth + 1, &out) }
    }
}

// 처음 읽은 배너는 이미 떠 있던 것이라 새 알림으로 보지 않는다. 한 번 본 id는 사라졌다 다시 보여도(알림 센터 목록을 연 경우 등) 세지 않는다
struct BannerWatch {
    static let readEvery: TimeInterval = 0.5
    static let remember = 200  // 기억하는 id 수. 넘으면 오래된 것부터 잊는다
    private var seen: [String] = []
    private var seeded = false
    private var lastRead = Date.distantPast
    var seenCount: Int { seen.count }

    mutating func fresh(_ items: [BannerItem]) -> [BannerItem] {
        let new = seeded ? items.filter { !seen.contains($0.id) } : []
        for i in items where !seen.contains(i.id) { seen.append(i.id) }
        if seen.count > BannerWatch.remember { seen.removeFirst(seen.count - BannerWatch.remember) }
        seeded = true
        return new
    }

    // 0.5초마다 읽어 새 배너의 앱 번들 id를 돌려준다. 앱을 못 알아낸 배너는 뺀다
    mutating func poll(now: Date = Date()) -> [String] {
        guard now.timeIntervalSince(lastRead) >= BannerWatch.readEvery else { return [] }
        lastRead = now
        guard let items = Banner.read() else { return [] }
        let new = fresh(items)
        if new.isEmpty { return [] }
        let apps = Banner.running()
        return new.compactMap { Banner.app(of: $0.text, running: apps) }
    }
}
