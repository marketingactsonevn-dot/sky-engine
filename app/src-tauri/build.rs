use std::process::Command;

/// DẤU BUILD (SH-10, 22/08): `SKY_BUILD = "<git-hash> <YYYY-MM-DDTHH:MM>"` đóng vào binary qua
/// `env!()` (xem `vongdoi::SKY_BUILD`). Bốn DMG 21/08 cùng tên, cùng Info.plist 2.0.0, cùng
/// /health.version — support không có cách nào biết người dùng chạy bản nào. Hash lấy từ checkout
/// (`git rev-parse --short HEAD`, thêm `+` nếu cây đang bẩn); ngoài checkout thì `nogit`. Giờ là
/// giờ BUILD (không phải giờ commit) để hai bản cùng hash vẫn phân biệt được.
fn main() {
    // SKY_GIT_HASH: cửa cho sân build NGOÀI checkout (máy dev này phải rsync sang scratchpad vì
    // hệ chặn clonefile trong repo — sân ấy không có .git, bản 22/08 04:32 đóng dấu «nogit»).
    // Script build truyền hash của repo thật qua env; vắng thì hỏi git như thường.
    println!("cargo:rerun-if-env-changed=SKY_GIT_HASH");
    let hash = std::env::var("SKY_GIT_HASH")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            Command::new("git")
                .args(["rev-parse", "--short", "HEAD"])
                .output()
                .ok()
                .filter(|o| o.status.success())
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| "nogit".to_string());
    let dirty = Command::new("git")
        .args(["status", "--porcelain", "--untracked-files=no"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| !o.stdout.is_empty())
        .unwrap_or(false);
    // GIỜ BUILD, THEO GIỜ ĐỊA PHƯƠNG, TRÊN CẢ HAI HỆ. Trên Windows KHÔNG có `date.exe`: `date` ở
    // đó là lệnh nội trú của cmd và nó HỎI người dùng nhập ngày mới. `Command::new("date")` vì
    // thế trả Err → `.ok()` → None → `when` rỗng → dấu build mất phần giờ mà không ai kêu một
    // tiếng, đúng loại hỏng im lặng mà SH-10 sinh ra để chặn. Nhánh PowerShell trả đúng khuôn
    // `yyyy-MM-ddTHH:mm`. Nhánh Unix giữ NGUYÊN `date +%Y-%m-%dT%H:%M` — bản macOS phải đóng ra
    // đúng chuỗi cũ, không được lệch một ký tự nào.
    let gio = if cfg!(windows) {
        Command::new("powershell")
            .args(["-NoProfile", "-Command", "(Get-Date).ToString('yyyy-MM-ddTHH:mm')"])
            .output()
    } else {
        Command::new("date").arg("+%Y-%m-%dT%H:%M").output()
    };
    let when = gio
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    println!("cargo:rustc-env=SKY_BUILD={hash}{} {when}", if dirty { "+" } else { "" });

    // BỘ BA ĐÍCH (target triple) ĐÓNG VÀO BINARY. Tauri đặt tên sidecar là `<tên>-<bộ ba><đuôi>`
    // (`ffmpeg-aarch64-apple-darwin` trên máy này, `ffmpeg-x86_64-pc-windows-msvc.exe` trên
    // Windows) và cargo LUÔN cấp `TARGET` cho build script — nên đây là nguồn sự thật duy nhất
    // cho cái tên đó. Mã nào cần tên sidecar thì dựng từ hằng này thay vì chép tay bộ ba của máy
    // Mac; chép tay là thứ khiến `cargo test` trên Windows lặng lẽ bỏ qua phép thử («không thấy
    // file thì return») thay vì chạy.
    println!("cargo:rustc-env=SKY_TARGET={}", std::env::var("TARGET").unwrap_or_default());
    // Commit mới hay đổi nhánh thì build lại để hash đúng; giờ build thì mỗi lần cargo chạy build.rs
    // đã tự mới — không ép rerun vô điều kiện (làm mọi cargo check biên dịch lại crate này).
    println!("cargo:rerun-if-changed=../../.git/HEAD");
    println!("cargo:rerun-if-changed=../../.git/refs/heads");
    println!("cargo:rerun-if-changed=build.rs");
    tauri_build::build()
}
