import AppKit

final class AppIcon {
    private var cache: [URL: String?] = [:]
    private var order: [URL] = []

    func read(_ app: NSRunningApplication?) -> String? {
        guard let app, let key = app.bundleURL ?? app.executableURL else { return nil }
        if let saved = cache[key] { return saved }
        var rect = CGRect(x: 0, y: 0, width: 8, height: 8)
        let value = app.icon?.cgImage(forProposedRect: &rect, context: nil, hints: nil).flatMap(Self.rgba)
        if order.count == 128 { cache.removeValue(forKey: order.removeFirst()) }
        order.append(key)
        cache.updateValue(value, forKey: key)
        return value
    }

    static func rgba(_ image: CGImage) -> String? {
        let format = CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: nil, width: 8, height: 8, bitsPerComponent: 8, bytesPerRow: 32,
                                  space: space, bitmapInfo: format), let data = ctx.data else { return nil }
        ctx.interpolationQuality = .high
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: 8, height: 8))
        let bytes = UnsafeMutableBufferPointer(start: data.assumingMemoryBound(to: UInt8.self), count: 256)
        for i in stride(from: 0, to: 256, by: 4) {
            let alpha = Int(bytes[i + 3])
            if alpha == 0 || alpha == 255 { continue }
            for channel in i...i + 2 {
                bytes[channel] = UInt8(clamping: (Int(bytes[channel]) * 255 + alpha / 2) / alpha)
            }
        }
        return bytes.map { String(format: "%02x", $0) }.joined()
    }
}
