// Harness WKWebView CHO MEDIA — anh em của `wk_harness.swift`, khác đúng ba chỗ, và cả ba chỗ
// đều bắt buộc nếu thứ cần đo là một thẻ <video>:
//
//   1. NGUỒN ĐI QUA MỘT CUSTOM SCHEME CÓ RANGE (`sky://`), KHÔNG PHẢI file://.
//      Bản cài lấy URL clip bằng `convertFileSrc(path)` (xem `cut/engine/index.ts`), tức
//      asset protocol của Tauri — mà asset protocol của Tauri v2 trên macOS CHÍNH LÀ một
//      `WKURLSchemeHandler` có phục vụ `Range:`. Đo trên file:// là đo một đường nạp KHÁC
//      với đường nạp của bản cài (khác cách seek, khác gốc origin) — nên harness này dựng
//      lại đúng hình dạng ấy. Trang HTML cũng được phục vụ qua `sky://` nên trang và video
//      CÙNG GỐC, và `getImageData` sau `drawImage(video)` không bị nhiễm bẩn.
//
//   2. CÓ NSWindow THẬT, ĐƯỢC ORDER FRONT.
//      `wk_harness.swift` dựng WKWebView rời không cửa sổ — đủ cho canvas 2D thuần (vụ trần
//      canvas, vụ filter SVG) vì những phép đó không cần compositor trình gì ra. Video thì cần:
//      một webview không nằm trong cây cửa sổ bị WebKit coi là ẩn và có quyền không giải mã.
//      Đo trong một webview ẩn rồi kết luận «WebKit không vẽ» là tự dựng ra một cái bẫy giả.
//
//   3. `mediaTypesRequiringUserActionForPlayback = []` + `allowsInlineMediaPlayback = true`,
//      đúng cấu hình mà Tauri đặt cho webview của nó.
//
// DÙNG:  swift wk_harness_media.swift <đường-dẫn-html> [timeout-giây] [nhánh]
//        `nhánh` được bơm vào trang thành `window.__WK_NHANH` trước mọi script của trang.
// Trang tự đủ, đặt CÙNG THƯ MỤC với các file nó xin; mọi `sky://sky.localhost/<tên-file>`
// được đọc từ thư mục ấy. Trang postMessage('out', <chuỗi>) là in `KETQUA <chuỗi>` rồi thoát.
//
// ⚠ Harness này KHÔNG thay `wk_harness.swift`. File kia vẫn là bản đã dùng cho các phép đo
// canvas/filter trước đây; đổi nó là làm hết hạn những con số ấy mà không ai biết (§B).

import AppKit
import WebKit

let args = CommandLine.arguments
guard args.count >= 2 else { print("KETQUA ERR thieu duong dan html"); exit(1) }
let htmlPath = URL(fileURLWithPath: args[1]).standardizedFileURL
let timeout = args.count >= 3 ? Double(args[2]) ?? 60 : 60
let nhanh = args.count >= 4 ? args[3] : ""
let goc = htmlPath.deletingLastPathComponent()

func nhanhJSON(_ s: String) -> String {
  let d = try! JSONSerialization.data(withJSONObject: [s], options: [])
  var t = String(data: d, encoding: .utf8)!
  t.removeFirst(); t.removeLast()
  return t
}

/// Kiểu MIME đủ dùng cho harness. Sai kiểu của .mp4 là WebKit từ chối demux — im lặng.
func mime(_ ext: String) -> String {
  switch ext.lowercased() {
  case "html", "htm": return "text/html"
  case "mp4", "m4v": return "video/mp4"
  case "mov": return "video/quicktime"
  case "webm": return "video/webm"
  case "js": return "text/javascript"
  case "css": return "text/css"
  case "json": return "application/json"
  case "png": return "image/png"
  case "jpg", "jpeg": return "image/jpeg"
  default: return "application/octet-stream"
  }
}

/// Phục vụ `sky://sky.localhost/<tên-file>` từ `goc`, CÓ `Range:` — đúng hình dạng asset
/// protocol của Tauri. Không có Range thì WebKit vẫn phát được từ đầu nhưng seek thành trò
/// may rủi, và seek chính là thứ phép đo này nói về.
final class SkyScheme: NSObject, WKURLSchemeHandler {
  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { task.didFailWithError(URLError(.badURL)); return }
    let ten = url.lastPathComponent
    let file = goc.appendingPathComponent(ten)
    guard let data = try? Data(contentsOf: file) else {
      let r = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!
      task.didReceive(r); task.didFinish(); return
    }
    let loai = mime(file.pathExtension)
    let tong = data.count

    // `Range: bytes=a-b` — b có thể vắng.
    var lat = 0
    var het = tong - 1
    var coRange = false
    if let raw = task.request.value(forHTTPHeaderField: "Range"),
       raw.hasPrefix("bytes=") {
      let doan = raw.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
      if doan.count == 2 {
        if let a = Int(doan[0]) { lat = a; coRange = true }
        if let b = Int(doan[1]) { het = min(b, tong - 1) }
      }
    }
    if lat > het || lat >= tong {
      let r = HTTPURLResponse(url: url, statusCode: 416, httpVersion: "HTTP/1.1",
                              headerFields: ["Content-Range": "bytes */\(tong)"])!
      task.didReceive(r); task.didFinish(); return
    }

    var head: [String: String] = [
      "Content-Type": loai,
      "Accept-Ranges": "bytes",
      "Content-Length": "\(het - lat + 1)",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    ]
    if coRange { head["Content-Range"] = "bytes \(lat)-\(het)/\(tong)" }
    let r = HTTPURLResponse(url: url, statusCode: coRange ? 206 : 200,
                            httpVersion: "HTTP/1.1", headerFields: head)!
    task.didReceive(r)
    task.didReceive(data.subdata(in: lat..<(het + 1)))
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Out: NSObject, WKScriptMessageHandler {
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    print("KETQUA \(m.body)")
    exit(0)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

let cfg = WKWebViewConfiguration()
cfg.setURLSchemeHandler(SkyScheme(), forURLScheme: "sky")
cfg.allowsAirPlayForMediaPlayback = false
cfg.mediaTypesRequiringUserActionForPlayback = []
#if os(macOS)
cfg.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
#endif
let out = Out()
cfg.userContentController.add(out, name: "out")
if !nhanh.isEmpty {
  let js = "window.__WK_NHANH = \(nhanhJSON(nhanh));"
  cfg.userContentController.addUserScript(
    WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
}

// Cửa sổ THẬT (điểm 2 ở đầu file). 1600×1200 là cùng khổ với `wk_harness.swift` để hai bộ số
// đọc cạnh nhau được.
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1600, height: 1200),
                   styleMask: [.titled], backing: .buffered, defer: false)
let wv = WKWebView(frame: win.contentLayoutRect, configuration: cfg)
wv.autoresizingMask = [.width, .height]
win.contentView?.addSubview(wv)
win.title = "WK_MEDIA"
win.orderFrontRegardless()

// Trang đi qua CÙNG scheme với video: cùng gốc ⇒ canvas không nhiễm bẩn.
wv.load(URLRequest(url: URL(string: "sky://sky.localhost/\(htmlPath.lastPathComponent)")!))

DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { print("KETQUA TIMEOUT"); exit(1) }
app.run()
