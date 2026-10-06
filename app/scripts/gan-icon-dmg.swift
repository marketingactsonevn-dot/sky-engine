// Chỉ gắn icon cho file bộ cài. Không đụng icon bundle/Application/Dock.
import AppKit
let args = CommandLine.arguments
guard args.count == 3, args[1].lowercased().hasSuffix(".dmg"),
      let image = NSImage(contentsOfFile: args[2]),
      NSWorkspace.shared.setIcon(image, forFile: args[1], options: []) else {
    fputs("Không gắn được icon DMG\n", stderr)
    exit(1)
}
