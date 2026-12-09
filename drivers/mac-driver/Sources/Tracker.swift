import CoreGraphics

// CG 화면 목록 한 줄. 배열 차례가 앞 → 뒤
struct Seen: Equatable { var id: UInt32; var pid: Int32; var bounds: CGRect }
struct Found: Equatable { var id: UInt32; var bundle: String; var app: String; var title: String; var standard: Bool; var bounds: CGRect; var iconRgba: String? }
enum Fate { case closed, hidden }  // hidden = 최소화 · 숨김 · 다른 Space(닫히지 않았다)

// 바깥 세상(손쉬운 사용 등)을 묻는 곳. Tracker는 이것으로만 바깥을 안다
protocol Probe {
    func regularPids() -> Set<Int32>
    func windows(of pid: Int32) -> [Found]?  // 응답 한도를 넘기면 nil
    func title(of id: UInt32) -> String?
    func fate(of id: UInt32, pid: Int32) -> Fate?  // 물어보지 못했으면 nil
}

// 화면 목록은 싸고 AX 읽기는 비싸서, 새 번호와 사라진 번호만 Probe에 묻고 나머지는 기억으로 답한다
final class Tracker {
    private struct Mem { var pid: Int32; var bundle: String; var app: String; var title: String; var bounds: CGRect; var minimized: Bool; var iconRgba: String? }

    private let probe: Probe
    private var std: [UInt32: Mem] = [:]
    private var nonStd: Set<UInt32> = []
    private var retry: [Int32] = []  // 답이 없던 앱. 앞에서부터 하나씩 다시 읽는다
    private var prev: [String] = []  // 앞 read의 목록 번호
    private var misses: [UInt32: Int] = [:]  // 화면에 있는데 앱이 답에 넣지 않은 read 횟수
    private var lastBrowser: UInt32 = 0
    private static let missLimit = 3

    init(probe: Probe) { self.probe = probe }

    func seed() {
        for pid in probe.regularPids().sorted() { load(pid) }
    }

    func read(_ seen: [Seen], work: CGRect, primaryWork: CGRect) -> (list: [WinInfo], opened: [WinInfo], closed: [String]) {
        let regular = probe.regularPids()
        var asked: [Int32: Bool] = [:]  // 이번 read에서 물은 앱 → 답을 받았는지
        var shown: [UInt32] = []
        for s in seen where regular.contains(s.pid) {
            if std[s.id] == nil {
                if nonStd.contains(s.id) { continue }
                if asked[s.pid] == nil { asked[s.pid] = load(s.pid) }
                if std[s.id] == nil {
                    // 답을 받고도 이 번호가 없으면 한 번 놓친 것. 세 번이면 표준 아님으로 둔다
                    if asked[s.pid] == true {
                        misses[s.id, default: 0] += 1
                        if misses[s.id] == Tracker.missLimit { nonStd.insert(s.id); misses[s.id] = nil }
                    }
                    continue
                }
            }
            std[s.id]?.bounds = s.bounds
            std[s.id]?.minimized = false
            shown.append(s.id)
        }
        // 답이 없던 앱 하나를 다시 읽는다(받으면 화면에 없는 창은 아래 fate가 가른다)
        retry.removeAll { !regular.contains($0) }
        if let pid = retry.first(where: { asked[$0] == nil }) { load(pid) }

        let onScreen = Set(shown)
        var hidden: [UInt32] = []
        for id in std.keys.sorted() where !onScreen.contains(id) {
            guard let m = std[id] else { continue }
            switch probe.fate(of: id, pid: m.pid) {
            case .closed: std[id] = nil
            case .hidden: std[id]?.minimized = true; hidden.append(id)
            case nil: hidden.append(id)
            }
        }
        let allSeen = Set(seen.map { $0.id })
        nonStd = nonStd.filter { allSeen.contains($0) }  // 번호가 다시 쓰일 수 있다
        misses = misses.filter { allSeen.contains($0.key) }

        // 탭을 바꿔도 창 번호는 같다. 느린 브라우저 하나가 매번 뒤의 창을 막지 않게 순서대로 한 제목만 읽는다.
        let browsers = std.keys.filter { id in
            guard let m = std[id], asked[m.pid] != true else { return false }
            let bundle = m.bundle.lowercased()
            return bundle == "com.google.chrome" || bundle == "com.microsoft.edgemac"
        }.sorted()
        if let id = browsers.first(where: { $0 > lastBrowser }) ?? browsers.first {
            std[id]?.title = probe.title(of: id) ?? ""
            lastBrowser = id
        }

        let list = (shown + hidden).enumerated().compactMap { z, id in std[id].map { info(id, $0, work, z) } }
        let now = Set(list.map { $0.hwnd }), before = Set(prev)
        let opened = (shown + hidden).compactMap { id in std[id].flatMap { before.contains(String(id)) ? nil : info(id, $0, primaryWork, 0) } }
        let closed = prev.filter { !now.contains($0) }
        prev = list.map { $0.hwnd }
        return (list, opened, closed)
    }

    // 그 앱의 창을 모두 읽어 기억한다. nil이면 다시 읽을 것으로 뒤에 적어 두고(앞의 앱이 차례를 막지 않게) false
    @discardableResult
    private func load(_ pid: Int32) -> Bool {
        guard let all = probe.windows(of: pid) else {
            retry.removeAll { $0 == pid }
            retry.append(pid)
            return false
        }
        retry.removeAll { $0 == pid }
        for f in all {
            if f.standard {
                std[f.id] = Mem(pid: pid, bundle: f.bundle, app: f.app, title: f.title, bounds: f.bounds, minimized: false, iconRgba: f.iconRgba)
                nonStd.remove(f.id)
            } else {
                nonStd.insert(f.id)
                std[f.id] = nil
            }
        }
        return true
    }

    private func info(_ id: UInt32, _ m: Mem, _ work: CGRect, _ z: Int) -> WinInfo {
        WinInfo(hwnd: String(id), exe: m.bundle, title: m.title, minimized: m.minimized, elevated: false, top: false,
                rect: Geometry.norm(m.bounds, in: work), z: z, app: m.app, iconRgba: m.iconRgba)
    }
}
