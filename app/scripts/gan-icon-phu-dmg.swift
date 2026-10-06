import AppKit

// Chỉ item phụ trong sân đóng DMG. Tỉ lệ nhìn nhỏ hơn app/Applications dù Finder dùng một cỡ ô.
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
        let paper = NSRect(x: 312, y: 220, width: 400, height: 560)
        let shadow = NSShadow()
        shadow.shadowColor = NSColor.black.withAlphaComponent(0.14)
        shadow.shadowBlurRadius = 28
        shadow.shadowOffset = NSSize(width: 0, height: -12)
        NSGraphicsContext.saveGraphicsState()
        shadow.set()
        NSColor.white.setFill()
        NSBezierPath(roundedRect: paper, xRadius: 22, yRadius: 22).fill()
        NSGraphicsContext.restoreGraphicsState()
        NSColor(calibratedRed: 0.28, green: 0.60, blue: 0.90, alpha: 1).setStroke()
        for (i, length) in [260, 260, 260, 260, 180].enumerated() {
            let line = NSBezierPath()
            line.lineWidth = 14
            line.lineCapStyle = .round
            line.move(to: NSPoint(x: 380, y: 662 - i * 66))
            line.line(to: NSPoint(x: 380 + length, y: 662 - i * 66))
            line.stroke()
        }
    }
    canvas.unlockFocus()
    guard NSWorkspace.shared.setIcon(canvas, forFile: path, options: []) else { exit(1) }
}
