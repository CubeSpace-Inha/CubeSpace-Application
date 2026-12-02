import Foundation

// Mac 창 프로그램 시작점. 쓰는 법: MacDriver --check-fixtures <protocol/fixtures/win 폴더>
let args = CommandLine.arguments
if args.count == 3 && args[1] == "--check-fixtures" {
    let dir = args[2]
    let bad = Wire.checkFixtures(dir: dir)
    let names = ((try? FileManager.default.contentsOfDirectory(atPath: dir)) ?? []).filter { $0.hasSuffix(".json") }.sorted()
    for n in names {
        if let b = bad.first(where: { $0.hasPrefix(n + ":") }) { print("FAIL \(b)") } else { print("ok   \(n)") }
    }
    for b in bad where !names.contains(where: { b.hasPrefix($0 + ":") }) { print("FAIL \(b)") }
    exit(bad.isEmpty ? 0 : 1)
}
FileHandle.standardError.write(Data("아직 만들지 않음\n".utf8))
exit(2)
