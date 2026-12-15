import Foundation

// 규약은 packages/protocol/src/win.ts. 여기는 Swift 쪽 모양과 JSON 한 줄 읽고 쓰기뿐이다
struct WinInfo: Codable, Equatable {
    var hwnd: String; var exe: String; var title: String
    var minimized: Bool; var elevated: Bool; var top: Bool
    var rect: [Double]; var z: Int; var app: String?; var iconRgba: String?
}
struct AttentionApp: Codable, Equatable { var exe: String; var badge: Int }  // Dock 배지가 있는 앱
struct AttentionPayload: Encodable { var apps: [AttentionApp] }
struct MonitorInfo: Codable, Equatable { var no: Int; var primary: Bool; var work: [Int] }  // work = x, y, 너비, 높이
struct LayoutItem: Codable, Equatable { var hwnd: String; var rect: [Double] }
struct ItemResult: Codable, Equatable { var hwnd: String; var ok: Bool; var error: String? }

let WIN_ERR_ACCESS = "손쉬운 사용 권한 없음"
let WIN_ERR_NOID = "창 번호를 얻지 못함"

struct Request { var type: String; var id: String?; var payload: [String: Any] }

// id가 nil이면 칸을 아예 넣지 않는다(합성 인코더가 하는 대로)
private struct Envelope<P: Encodable>: Encodable {
    var v: Int; var type: String; var id: String?; var ts: Int64; var payload: P
}
private struct Ok<T: Encodable>: Encodable {
    var value: T?
    enum K: String, CodingKey { case ok, value }
    func encode(to e: Encoder) throws {
        var c = e.container(keyedBy: K.self)
        try c.encode(true, forKey: .ok)
        if let value { try c.encode(value, forKey: .value) } else { try c.encodeNil(forKey: .value) }
    }
}
private struct Fail: Encodable { var ok = false; var error: String }

enum Wire {
    static let version = 1

    static func line<T: Encodable>(type: String, payload: T, id: String?, ts: Int64) -> String {
        let enc = JSONEncoder()
        enc.outputFormatting = [.withoutEscapingSlashes, .sortedKeys]  // 키 순서를 고정해 같은 값이 같은 줄이 되게 한다
        let data = (try? enc.encode(Envelope(v: version, type: type, id: id, ts: ts, payload: payload))) ?? Data()
        return String(decoding: data, as: UTF8.self)
    }

    static func ok<T: Encodable>(_ value: T?, id: String?, ts: Int64) -> String {
        line(type: "result", payload: Ok(value: value), id: id, ts: ts)
    }

    static func fail(_ error: String, id: String?, ts: Int64) -> String {
        line(type: "result", payload: Fail(error: error), id: id, ts: ts)
    }

    // JSON이 아니거나 v · type이 없으면 nil. v가 1이 아니면 type "!version"(core와 끊는 신호)
    static func parse(_ line: String) -> Request? {
        guard let obj = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any],
              let v = obj["v"] as? Int, let type = obj["type"] as? String else { return nil }
        let id = obj["id"] as? String
        if v != version { return Request(type: "!version", id: id, payload: [:]) }
        return Request(type: type, id: id, payload: obj["payload"] as? [String: Any] ?? [:])
    }

    static func items(_ payload: [String: Any]) -> [LayoutItem]? {
        guard let raw = payload["items"], JSONSerialization.isValidJSONObject(raw),
              let data = try? JSONSerialization.data(withJSONObject: raw) else { return nil }
        return try? JSONDecoder().decode([LayoutItem].self, from: data)
    }

    // 견본(protocol/fixtures/win)을 우리 형식으로 읽을 수 있는지 확인한다. 못 읽은 것마다 "파일 이름: 까닭"
    static func checkFixtures(dir: String) -> [String] {
        let fm = FileManager.default
        guard let names = try? fm.contentsOfDirectory(atPath: dir) else { return ["\(dir): 폴더를 못 읽음"] }
        return names.filter { $0.hasSuffix(".json") }.sorted().compactMap { name in
            do {
                try checkFixture(name: name, data: try Data(contentsOf: URL(fileURLWithPath: dir).appendingPathComponent(name)))
                return nil
            } catch { return "\(name): \(error)" }
        }
    }

    private struct Bad: Error, CustomStringConvertible { var description: String }

    private static func checkFixture(name: String, data: Data) throws {
        guard let e = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw Bad(description: "JSON 객체 아님") }
        guard e["v"] as? Int == version else { throw Bad(description: "v") }
        guard let type = e["type"] as? String else { throw Bad(description: "type 없음") }
        guard let p = e["payload"] as? [String: Any] else { throw Bad(description: "payload 없음") }
        func decode<T: Decodable>(_ t: T.Type, _ raw: Any?) throws {
            guard let raw, JSONSerialization.isValidJSONObject(raw) else { throw Bad(description: "값 없음") }
            _ = try JSONDecoder().decode(t, from: JSONSerialization.data(withJSONObject: raw))
        }
        switch type {
        case "applyLayout": guard items(p) != nil, p["monitor"] is Int else { throw Bad(description: "applyLayout") }
        case "cancelPlacement": guard p["hwnds"] is [String] else { throw Bad(description: "cancelPlacement") }
        case "command": guard p["hwnd"] is String, p["cmd"] is String, p["monitor"] is Int else { throw Bad(description: "command") }
        case "appIcon": guard p["hwnd"] is String else { throw Bad(description: "appIcon") }
        case "launch": guard p["exe"] is String, p["args"] is [String] else { throw Bad(description: "launch") }
        case "listWindows": guard p["monitor"] is Int else { throw Bad(description: "listWindows") }
        case "listMonitors": break
        case "windowOpened": try decode(WinInfo.self, p)
        case "windowClosed": guard p["hwnd"] is String else { throw Bad(description: "windowClosed") }
        case "attention": try decode([AttentionApp].self, p["apps"])
        case "banner": guard p["exe"] is String else { throw Bad(description: "banner") }
        case "result":
            if p["ok"] as? Bool == false {
                guard p["error"] is String else { throw Bad(description: "error 없음") }
            } else if name.contains("appIcon") {
                guard p["value"] is String || p["value"] is NSNull else { throw Bad(description: "appIcon 값") }
            } else if name.contains("listWindows") { try decode([WinInfo].self, p["value"])
            } else if name.contains("listMonitors") { try decode([MonitorInfo].self, p["value"])
            } else if name.contains("applyLayout") { try decode([ItemResult].self, p["value"])
            } else { throw Bad(description: "모르는 result") }
        default: throw Bad(description: "모르는 type: \(type)")
        }
    }
}
