import AppKit

// Chỉ item phụ trong sân đóng DMG. Tỉ lệ nhìn nhỏ hơn app/Applications dù Finder dùng một cỡ ô.
// Biểu tượng HUONG DAN.rtfd thiết kế theo ngôn ngữ Terminal Studio của SKY Engine (#151515 + #63c7fa).
guard CommandLine.arguments.count == 2 else { exit(1) }
let stage = CommandLine.arguments[1]
for name in ["CAI PYTHON 3.12.pkg", "HUONG DAN.rtfd"] {
    let path = (stage as NSString).appendingPathComponent(name)
    guard FileManager.default.fileExists(atPath: path) else { exit(1) }
    let canvas = NSImage(size: NSSize(width: 1024, height: 1024))
    canvas.lockFocus()
    NSGraphicsContext.current?.imageInterpolation = .high
    if name.hasSuffix(".pkg") {
        NSWorkspace.shared.icon(forFile: path).draw(in: NSRect(x: 205, y: 205, width: 614, height: 614))
    } else {
        let card = NSRect(x: 268, y: 210, width: 488, height: 604)
        let shadow = NSShadow()
        shadow.shadowColor = NSColor.black.withAlphaComponent(0.55)
        shadow.shadowBlurRadius = 32
        shadow.shadowOffset = NSSize(width: 0, height: -14)
        NSGraphicsContext.saveGraphicsState()
        shadow.set()
        NSColor(calibratedRed: 0.085, green: 0.090, blue: 0.100, alpha: 1).setFill()
        NSBezierPath(roundedRect: card, xRadius: 24, yRadius: 24).fill()
        NSGraphicsContext.restoreGraphicsState()

        // Thanh nhấn xanh SKY ở đầu tài liệu (clip gọn theo khung bo góc)
        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(roundedRect: card, xRadius: 24, yRadius: 24).addClip()
        NSColor(calibratedRed: 0.388, green: 0.780, blue: 0.980, alpha: 1).setFill()
        NSBezierPath(rect: NSRect(x: card.minX, y: card.maxY - 22, width: card.width, height: 22)).fill()
        // Thanh tiêu đề mảnh bên trong thẻ
        NSColor(calibratedRed: 0.115, green: 0.120, blue: 0.130, alpha: 1).setFill()
        NSBezierPath(rect: NSRect(x: card.minX, y: card.maxY - 96, width: card.width, height: 74)).fill()
        NSGraphicsContext.restoreGraphicsState()

        // Viền hairline 1px kỹ thuật
        NSColor(calibratedRed: 0.25, green: 0.27, blue: 0.30, alpha: 1).setStroke()
        let border = NSBezierPath(roundedRect: card.insetBy(dx: 3, dy: 3), xRadius: 22, yRadius: 22)
        border.lineWidth = 6
        border.stroke()

        // Dấu nhắc terminal `>_` màu SKY
        let sky = NSColor(calibratedRed: 0.388, green: 0.780, blue: 0.980, alpha: 1)
        sky.setStroke()
        let chevron = NSBezierPath()
        chevron.lineWidth = 18
        chevron.lineCapStyle = .round
        chevron.lineJoinStyle = .round
        chevron.move(to: NSPoint(x: 334, y: 650))
        chevron.line(to: NSPoint(x: 374, y: 618))
        chevron.line(to: NSPoint(x: 334, y: 586))
        chevron.stroke()

        let underscore = NSBezierPath()
        underscore.lineWidth = 18
        underscore.lineCapStyle = .round
        underscore.move(to: NSPoint(x: 394, y: 586))
        underscore.line(to: NSPoint(x: 444, y: 586))
        underscore.stroke()

        // Các dòng hướng dẫn tối giản kiểu terminal
        let lines: [(CGFloat, CGFloat, NSColor)] = [
            (486, 350, NSColor(calibratedRed: 0.94, green: 0.93, blue: 0.91, alpha: 0.92)),
            (414, 300, NSColor(calibratedRed: 0.65, green: 0.65, blue: 0.64, alpha: 0.85)),
            (352, 340, NSColor(calibratedRed: 0.65, green: 0.65, blue: 0.64, alpha: 0.85)),
            (290, 220, NSColor(calibratedRed: 0.365, green: 0.831, blue: 0.588, alpha: 0.90)),
        ]
        for (y, length, col) in lines {
            col.setStroke()
            let ln = NSBezierPath()
            ln.lineWidth = 16
            ln.lineCapStyle = .round
            ln.move(to: NSPoint(x: 334, y: y))
            ln.line(to: NSPoint(x: 334 + length, y: y))
            ln.stroke()
        }
    }
    canvas.unlockFocus()
    guard NSWorkspace.shared.setIcon(canvas, forFile: path, options: []) else { exit(1) }
}
