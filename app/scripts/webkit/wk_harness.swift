// Harness WKWebView tổng quát: nạp một file HTML tự-đủ, chờ nó postMessage('out', ...)
// rồi in KETQUA <nội dung>. Dùng: swift wk_harness.swift <đường-dẫn-html> [timeout-giây]
import WebKit

let args = CommandLine.arguments
guard args.count >= 2 else { print("KETQUA ERR thieu duong dan html"); exit(1) }
let path = args[1]
let timeout = args.count >= 3 ? Double(args[2]) ?? 60 : 60
guard let html = try? String(contentsOfFile: path, encoding: .utf8) else {
  print("KETQUA ERR khong doc duoc \(path)"); exit(1)
}

class Out: NSObject, WKScriptMessageHandler {
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    print("KETQUA \(m.body)")
    exit(0)
  }
}

let cfg = WKWebViewConfiguration()
let out = Out()
cfg.userContentController.add(out, name: "out")
let wv = WKWebView(frame: CGRect(x: 0, y: 0, width: 1600, height: 1200), configuration: cfg)
wv.loadHTMLString(html, baseURL: URL(fileURLWithPath: path).deletingLastPathComponent())
DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { print("KETQUA TIMEOUT"); exit(1) }
RunLoop.main.run()
