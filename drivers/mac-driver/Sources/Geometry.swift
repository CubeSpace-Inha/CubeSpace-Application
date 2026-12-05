import CoreGraphics

// NSScreen 좌표(왼쪽 아래 원점)의 화면 한 개. 첫 것이 주 모니터
struct ScreenFrame: Equatable { var frame: CGRect; var visible: CGRect }

enum Geometry {
    // work는 주 모니터 왼쪽 위 원점(창 API 좌표). 번호는 x 작은 것 → y 작은 것 순으로 1부터
    static func monitors(_ screens: [ScreenFrame]) -> [MonitorInfo] {
        guard let primary = screens.first else { return [] }
        let top = primary.frame.maxY
        let rows = screens.enumerated().map { i, s -> (Int, Bool, Int, Int, Int, Int) in
            let x = Int(s.visible.minX.rounded()), y = Int((top - s.visible.maxY).rounded())
            return (i, i == 0, x, y, Int(s.visible.width.rounded()), Int(s.visible.height.rounded()))
        }
        let sorted = rows.sorted { ($0.2, $0.3) < ($1.2, $1.3) }
        return sorted.enumerated().map { n, r in
            MonitorInfo(no: n + 1, primary: r.1, work: [r.2, r.3, r.4, r.5])
        }
    }

    // 없는 번호면 주 모니터, 모니터가 없으면 .zero
    static func work(_ monitors: [MonitorInfo], _ no: Int) -> CGRect {
        guard let m = monitors.first(where: { $0.no == no }) ?? monitors.first(where: { $0.primary }) ?? monitors.first,
              m.work.count == 4 else { return .zero }
        return CGRect(x: m.work[0], y: m.work[1], width: m.work[2], height: m.work[3])
    }

    // [x0, y0, x1, y1] (work 안의 0~1 비율). work가 0 크기면 전체
    static func norm(_ r: CGRect, in work: CGRect) -> [Double] {
        guard work.width > 0, work.height > 0 else { return [0, 0, 1, 1] }
        return [
            (r.minX - work.minX) / work.width, (r.minY - work.minY) / work.height,
            (r.maxX - work.minX) / work.width, (r.maxY - work.minY) / work.height,
        ]
    }

    // 모서리를 각각 반올림해 이웃한 창 사이에 틈이 생기지 않게 한다
    static func pixels(_ n: [Double], in work: CGRect) -> CGRect {
        guard n.count == 4 else { return .zero }
        let x0 = (work.minX + n[0] * work.width).rounded(), y0 = (work.minY + n[1] * work.height).rounded()
        let x1 = (work.minX + n[2] * work.width).rounded(), y1 = (work.minY + n[3] * work.height).rounded()
        return CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
    }
}
