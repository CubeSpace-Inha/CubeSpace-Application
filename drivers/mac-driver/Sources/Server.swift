import Foundation

// stderr와 로그 파일에 한 줄씩 쓴다. 앱이 띄운 core는 창 프로그램의 출력을 버려서 사용자는 파일로 본다
enum Log {
    private static var fd: Int32 = -1

    // keep이면 비우지 않고 끝에 덧붙인다(이미 떠 있는 창 프로그램의 로그에 한 줄 남길 때)
    static func open(_ path: String, keep: Bool = false) {
        fd = Darwin.open(path, O_WRONLY | O_CREAT | O_APPEND | (keep ? 0 : O_TRUNC), 0o644)
    }

    // open 전에 부르면 stderr에만 쓴다
    static func write(_ s: String) {
        let stamp = ISO8601DateFormatter.string(from: Date(), timeZone: .current, formatOptions: [.withInternetDateTime])
        let bytes = Array("[mac \(stamp)] \(s)\n".utf8)
        _ = Darwin.write(2, bytes, bytes.count)
        if fd >= 0 { _ = Darwin.write(fd, bytes, bytes.count) }
    }
}

// 같은 type의 같은 실패는 한 번만 남긴다(권한이 없으면 250 ms마다 되풀이된다). 그 type이 성공하면 잊는다
struct FailMemo {
    private var last: [String: String] = [:]

    // 남길 실패면 true
    mutating func failed(_ type: String, _ text: String) -> Bool {
        if last[type] == text { return false }
        last[type] = text
        return true
    }

    mutating func succeeded(_ type: String) { last[type] = nil }
}

// core와 잇는 유닉스 소켓. 규약은 packages/protocol/src/pipe.ts(JSON 한 줄씩, ping은 1초마다)
enum Server {
    // Node의 os.tmpdir()(TMPDIR → TMP → TEMP → /tmp, 빈 값은 건너뜀, 끝의 / 하나를 뗌)과 pipePath("win")를 그대로 따른다
    static func socketPath(env: [String: String]) -> String {
        var dir = ["TMPDIR", "TMP", "TEMP"].lazy.compactMap { env[$0] }.first { !$0.isEmpty } ?? "/tmp"
        if dir.count > 1 && dir.hasSuffix("/") { dir.removeLast() }
        let tag = env["CUBESPACE_PIPE_TAG"] ?? ""
        return dir + (dir.hasSuffix("/") ? "" : "/") + "cubespace-win\(tag.isEmpty ? "" : "-\(tag)").sock"
    }

    // sun_path에 끝의 0까지 들어가는가. 넘으면 잘린 경로에 열게 된다
    static func fits(_ path: String) -> Bool {
        path.utf8.count < MemoryLayout.size(ofValue: sockaddr_un().sun_path)
    }

    // 받은 한 줄 → 보낼 한 줄. 빈 줄 · 틀린 줄은 nil, 규약 판이 다르면 "!close"(C# 창 프로그램처럼 끊는다)
    static func reply(to line: String, ts: Int64, handle: (Request) throws -> String) -> String? {
        guard let r = Wire.parse(line) else { return nil }
        if r.type == "!version" { return "!close" }
        do {
            let out = try handle(r)
            return out.isEmpty ? Wire.fail("답을 만들지 못함", id: r.id, ts: ts) : out
        } catch {
            return Wire.fail("\(error)", id: r.id, ts: ts)
        }
    }

    // 그 경로에 붙어 본다. 붙으면 다른 창 프로그램이 이미 떠 있다
    static func isRunning(path: String) -> Bool {
        guard fits(path) else { return false }
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return false }
        defer { close(fd) }
        var a = address(path)
        return withUnsafePointer(to: &a) {
            connect(fd, UnsafeRawPointer($0).assumingMemoryBound(to: sockaddr.self), socklen_t(MemoryLayout<sockaddr_un>.size))
        } == 0
    }

    static func serve(path: String, hello: String, handle: @escaping (Request, (String) -> Void) throws -> String) -> Never {
        // main이 시작할 때 이미 보지만, 거의 같이 뜬 둘을 여기서 한 번 더 가른다. 안 붙으면 죽은 프로세스가 남긴 파일이라 지운다
        if isRunning(path: path) {
            Log.write("이미 실행 중: \(path)")
            exit(0)
        }
        unlink(path)

        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        var a = address(path)
        guard fd >= 0,
              withUnsafePointer(to: &a, { bind(fd, UnsafeRawPointer($0).assumingMemoryBound(to: sockaddr.self), socklen_t(MemoryLayout<sockaddr_un>.size)) }) == 0,
              listen(fd, 1) == 0
        else {
            Log.write("소켓을 열지 못함: \(String(cString: strerror(errno)))")
            exit(1)
        }

        // 연결은 한 번에 하나. 끊기면 다음 연결을 기다린다
        while true {
            let c = accept(fd, nil, nil)
            if c < 0 { usleep(100_000); continue }
            Log.write("연결됨")
            session(c, hello: hello, handle: handle)
            close(c)
            Log.write("끊김")
        }
    }

    private static func session(_ c: Int32, hello: String, handle: (Request, (String) -> Void) throws -> String) {
        var alive = true
        // 빈 줄은 보내지 않는다. 쓰기가 실패하면(끊긴 연결) 이 연결을 끝낸다
        func send(_ s: String) {
            guard alive, !s.isEmpty else { return }
            let bytes = Array((s + "\n").utf8)
            var off = 0
            while off < bytes.count {
                let n = bytes.withUnsafeBytes { write(c, $0.baseAddress! + off, bytes.count - off) }
                if n < 0 && errno == EINTR { continue }
                if n <= 0 { alive = false; return }
                off += n
            }
        }

        send(hello)
        var buf: [UInt8] = []
        var chunk = [UInt8](repeating: 0, count: 4096)
        while alive {
            let n = read(c, &chunk, chunk.count)
            if n < 0 && errno == EINTR { continue }
            if n <= 0 { return }
            buf.append(contentsOf: chunk[0..<n])
            while alive, let i = buf.firstIndex(of: 10) {
                let line = String(decoding: buf[..<i], as: UTF8.self)
                buf.removeSubrange(...i)
                guard let out = reply(to: line, ts: Int64(Date().timeIntervalSince1970 * 1000), handle: { try handle($0, send) }) else { continue }
                if out == "!close" { return }
                send(out)
            }
        }
    }

    private static func address(_ path: String) -> sockaddr_un {
        var a = sockaddr_un()
        a.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8.prefix(MemoryLayout.size(ofValue: a.sun_path) - 1))
        withUnsafeMutableBytes(of: &a.sun_path) { $0.copyBytes(from: bytes) }
        return a
    }
}
