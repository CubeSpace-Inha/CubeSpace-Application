import AppKit

final class AppIcon {
    private var cache: [URL: String?] = [:]
    private var order: [URL] = []
    private var pngCache: [URL: String?] = [:]
    private var pngOrder: [URL] = []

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

    // 같은 앱의 창마다 PNG를 다시 만들지 않게 앱별로 기억한다(read와 같은 키 · 128개 FIFO, nil도 기억)
    func pngFor(_ app: NSRunningApplication?) -> String? {
        guard let app, let key = app.bundleURL ?? app.executableURL else { return nil }
        if let saved = pngCache[key] { return saved }
        let value = app.icon.flatMap { Self.png($0) }
        if pngOrder.count == 128 { pngCache.removeValue(forKey: pngOrder.removeFirst()) }
        pngOrder.append(key)
        pngCache.updateValue(value, forKey: key)
        return value
    }

    // 목록에 크게 그릴 아이콘: side×side RGBA에 그려 PNG base64로. 투명은 그대로 둔다
    static func png(_ image: NSImage, side: Int = 128) -> String? {
        guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8,
                                         samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                         colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 32),
              let ctx = NSGraphicsContext(bitmapImageRep: rep) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = ctx
        ctx.imageInterpolation = .high
        image.draw(in: NSRect(x: 0, y: 0, width: side, height: side), from: .zero, operation: .copy, fraction: 1)
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:])?.base64EncodedString()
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
