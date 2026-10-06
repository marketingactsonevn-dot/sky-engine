//! CANH VIỆC TREO IM LẶNG — THEO PHA (HM-AI-10 + HM-KT-09, cụm C5).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO CÓ FILE NÀY
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Một việc dài (sd-cli sinh ảnh, whisper nghe băng lễ, h3 render video, curl tải model) có hai
//! cách «đứng im» trông y hệt nhau trên màn: ĐANG LÀM mà không in gì (pha giải mã VAE của h3 câm
//! 208–297,6 s — `minimax/core/phases.ts`, `docs/WS-MINIMAX.md` §8.5), và TREO THẬT (ổ mạng rớt,
//! GPU kẹt). Trước file này app không phân biệt được hai ca: watchdog duy nhất là 90 s SAU KHI
//! bấm Huỷ MiniMax (`minimax.rs`, `huy_qua_bridge`). Boss phải đoán.
//!
//! File này CHỈ CẢNH BÁO — quyết định 32(c) «việc có vẻ treo: CHỈ CẢNH BÁO». Nó không giết, không
//! huỷ, không đổi một byte của việc đang chạy. Mức `nghi`/`nang` đi lên chip việc nền ở header
//! (`lib/canhTreo.ts` → `lib/tienTrinhNen.ts`), Boss bấm Huỷ (lệnh huỷ SẴN CÓ của nguồn) hoặc
//! «Vẫn chạy bình thường» (`canh_hoan` — hoãn báo cho ĐỢT IM này).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! BA LUẬT
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!   ① NGƯỠNG THEO PHA, lấy từ số đo (bảng `nguong_cua`). Một ngưỡng toàn cục thì hoặc báo
//!      nhầm ở pha VAE (câm ~5 phút hợp lệ), hoặc câm suốt 5 phút ở pha đáng lẽ in mỗi 2 s.
//!   ② MỘT NHỊP 1 s ở Rust, NGỦ khi sổ rỗng (Condvar, không vòng hỏi), và CHỈ PHÁT khi mức của
//!      một việc ĐỔI — webview không nhận gì khi mọi thứ bình thường (luật «không polling»,
//!      `nhipKhiHien`: UI 0 lần vẽ mỗi giây khi không có gì đổi).
//!   ③ ĐƯỜNG NÓNG RẺ: nguồn gọi `VeCanh::co_tieng()` mỗi khối/dòng đọc được — một lần khoá + ghi
//!      một `Instant`, không cấp phát, không phát sự kiện (mức hồi về `ok` ở nhịp kế, ≤ 1 s).
//!
//! «Vẫn chạy bình thường» (hoãn) = bỏ qua ĐỢT IM hiện tại: nguồn in lại một dòng là hết hoãn
//! (đợt im SAU được báo lại từ đầu); đợt im này kéo dài thêm `HOAN_TOI_DA` thì báo lại.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! NGUỒN — Paperclip (MIT)
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Hàm phân mức học từ `Paperclip/server/src/modules/active-run-watchdog/domain/policy.ts`
//! (`classifySilenceLevel`: hoãn trước, rồi nặng, rồi nghi, rồi ok) và hợp đồng «tín hiệu chỉ để
//! báo, không tạo việc, không huỷ tiến trình» ở `Paperclip/doc/execution-semantics.md` mục 12
//! («Silent Active-Run Watchdog»). Ngưỡng của Paperclip là TOÀN CỤC; ngưỡng THEO PHA, nhịp Rust
//! ngủ khi rỗng và luật «hết hoãn khi có tiếng» là phần SKY thêm. Viết lại, không chép khối mã.
//!
//!   Copyright (c) 2025 Paperclip AI
//!   Permission is hereby granted, free of charge, to any person obtaining a copy of this software
//!   and associated documentation files (the "Software"), to deal in the Software without
//!   restriction, including without limitation the rights to use, copy, modify, merge, publish,
//!   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
//!   Software is furnished to do so, subject to the following conditions: The above copyright
//!   notice and this permission notice shall be included in all copies or substantial portions of
//!   the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//!   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
//!   PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
//!   LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
//!   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
//!   DEALINGS IN THE SOFTWARE.

use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// Kênh sự kiện lên webview. Người nghe DUY NHẤT: `app/src/lib/canhTreo.ts`.
pub const KENH: &str = "canh-treo";
/// Nhịp xét. 1 s: chip đổi màu trong ≤ ngưỡng + 1 s (đặc tả HM-KT-09).
pub const NHIP: Duration = Duration::from_secs(1);
/// «Vẫn chạy bình thường» hoãn tối đa bao lâu cho MỘT đợt im — hết hạn mà vẫn im thì báo lại.
/// Con số của Paperclip (`continue` re-arm 30 phút, `execution-semantics.md` mục 12).
pub const HOAN_TOI_DA: Duration = Duration::from_secs(30 * 60);

/// Mức im lặng của một việc — `serde` ra đúng bốn chữ mà `lib/canhTreo.ts` đọc.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MucIm {
    Ok,
    /// Im lâu hơn mọi khoảng im hợp lệ đã đo của pha này — «có vẻ đứng».
    Nghi,
    /// Im lâu hơn nữa — «có thể đã treo». Vẫn KHÔNG tự giết.
    Nang,
    /// Boss đã bấm «Vẫn chạy bình thường» cho đợt im này.
    Hoan,
}

/// Hai ngưỡng của một pha.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Nguong {
    pub nghi: Duration,
    pub nang: Duration,
}

const fn giay(nghi: u64, nang: u64) -> Nguong {
    Nguong { nghi: Duration::from_secs(nghi), nang: Duration::from_secs(nang) }
}

/// HÀM THUẦN — xếp mức từ thời gian im. Thứ tự y Paperclip `classifySilenceLevel`: hoãn thắng
/// mọi mức; rồi nặng; rồi nghi; còn lại ok. Ngưỡng là biên ĐÓNG (`>=`), như bản gốc.
pub fn xep_muc(im: Duration, nguong: Nguong, dang_hoan: bool) -> MucIm {
    if dang_hoan {
        MucIm::Hoan
    } else if im >= nguong.nang {
        MucIm::Nang
    } else if im >= nguong.nghi {
        MucIm::Nghi
    } else {
        MucIm::Ok
    }
}

/// THRESHOLD TABLE BY (kind, phase) — each row is one measurement. `loai` matches the chip's kind key
/// (`LoaiViecNen` on the TS side); `pha` is the source's RAW phase code (h3 emits it verbatim; the
/// other sources use `khoi-dong` before their first progress line).
///
/// MEASUREMENTS (M-series dev machine under heavy load — load average 18–22 — so the numbers are
/// provisional and lean slow; a silence is the gap between two blocks/lines that Rust CAN read):
///   · sd-cli FLUX.2-klein 1024² · 4 steps: longest silence 9.34 s (load phase — the
///     `loading tensors` block), 5.32 s between two steps, 4.47 s VAE decode; 512² · 8 steps:
///     ≤ 1.29 s. Loading 7 GB from a slow external drive (~120 MB/s) is ~60 s in one block ⇒ 120 /
///     300 s for the WHOLE run (Rust does not read sd-cli progress — decision (1) at the top of
///     `sdcpp.rs` — so there are no phases; margin ≥ 12× the measurement).
///   · whisper-cli large-v3-turbo, a 600 s conference tape: start-up (model load + first window)
///     longest silence 10.17 s; between two `progress =` lines ≤ 1.72 s. A 30 s window that falls
///     into the re-decode loop (temperature fallback) is many times slower ⇒ listening 90 / 240 s,
///     start-up 120 / 300 s.
///   · h3 (MiniMax): denoise 65–79 s PER STEP at 1344×768 (651.6 s / 10 steps; 787.5 s on a clean
///     machine — the table in `app/src/minimax/core/phases.ts`) ⇒ 300 / 600 s. The video VAE decode
///     is SILENT: 208.0 · 210.3 · 246.9 s (`phases.ts`) and 225.0 · 256.8 · 297.6 s
///     (`WS-MINIMAX.md` §8.5) ⇒ 480 / 900 s (> 1.6× the slowest run). A threshold this wide is
///     nearly useless; a better one needs a liveness signal from the bridge. Loading the transformer
///     core / VAE from an external drive has no cold-run measurement ⇒ 600 / 1200 s. Other h3
///     phases (≤ 8 s each) ⇒ 300 / 600 s.
///   · curl model download: `--progress-bar` redraws ≥ once a second while bytes arrive ⇒ 120 / 300 s.
///
/// Unknown kind ⇒ 180 / 600 s (last row) — better a late warning than a false one.
pub fn nguong_cua(loai: &str, pha: &str) -> Nguong {
    match (loai, pha) {
        ("sdcpp", _) => giay(120, 300),
        ("phude", "nghe") => giay(90, 240),
        ("phude", _) => giay(120, 300),
        ("model", _) => giay(120, 300),
        ("minimax", "video VAE decode") => giay(480, 900),
        ("minimax", "denoise" | "denoise enqueue") => giay(300, 600),
        ("minimax", "khoi-dong" | "load transformer core" | "video VAE load" | "preview VAE load") => {
            giay(600, 1200)
        }
        ("minimax", _) => giay(300, 600),
        _ => giay(180, 600),
    }
}

/// Một lần mức ĐỔI — thứ duy nhất đi lên webview.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuKienCanh {
    pub loai: &'static str,
    /// Mã việc của nguồn (id lượt sd-cli, task_id whisper, «sinh» của h3) — `lib/canhTreo.ts`
    /// ghép `(loai, viec)` thành khoá ô chip.
    pub viec: String,
    pub pha: String,
    pub muc: MucIm,
    /// Đã im bao lâu tới lúc phát (giây, làm tròn xuống).
    pub im_giay: u64,
    pub nghi_giay: u64,
    pub nang_giay: u64,
}

struct Viec {
    loai: &'static str,
    viec: String,
    pha: String,
    lan_cuoi: Instant,
    hoan_toi: Option<Instant>,
    da_phat: MucIm,
}

impl Viec {
    fn su_kien(&self, muc: MucIm, im: Duration, ng: Nguong) -> SuKienCanh {
        SuKienCanh {
            loai: self.loai,
            viec: self.viec.clone(),
            pha: self.pha.clone(),
            muc,
            im_giay: im.as_secs(),
            nghi_giay: ng.nghi.as_secs(),
            nang_giay: ng.nang.as_secs(),
        }
    }
}

#[derive(Default)]
struct Trong {
    viec: HashMap<u64, Viec>,
    dem: u64,
    /// Luồng nhịp đã dựng chưa — dựng LƯỜI ở việc đầu tiên, sống cùng đời sổ, ngủ khi rỗng.
    co_nhip: bool,
}

type Phat = Box<dyn Fn(SuKienCanh) + Send + Sync>;
type Bang = fn(&str, &str) -> Nguong;

/// SỔ CANH — một bản cho cả app (`mo`), phép thử dựng bản riêng (`SoCanh::moi`) với bảng ngưỡng
/// ngắn và người nhận là một kênh.
pub struct SoCanh {
    trong: Mutex<Trong>,
    thuc: Condvar,
    phat: Phat,
    bang: Bang,
    nhip: Duration,
}

impl SoCanh {
    pub fn moi(phat: Phat, bang: Bang, nhip: Duration) -> Arc<SoCanh> {
        Arc::new(SoCanh { trong: Mutex::new(Trong::default()), thuc: Condvar::new(), phat, bang, nhip })
    }

    fn khoa(&self) -> std::sync::MutexGuard<'_, Trong> {
        // Sổ canh không bao giờ được là lý do một việc chết: khoá hỏng thì lấy lại ruột.
        self.trong.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Bắt đầu canh một việc. Trả vé: vé rơi ⇒ rút khỏi sổ (và nếu đang báo thì phát `ok`).
    pub fn theo(self: &Arc<Self>, loai: &'static str, viec: &str, pha: &str) -> VeCanh {
        let dung_nhip;
        let id = {
            let mut t = self.khoa();
            t.dem += 1;
            let id = t.dem;
            t.viec.insert(
                id,
                Viec {
                    loai,
                    viec: viec.to_string(),
                    pha: pha.to_string(),
                    lan_cuoi: Instant::now(),
                    hoan_toi: None,
                    da_phat: MucIm::Ok,
                },
            );
            dung_nhip = !t.co_nhip;
            t.co_nhip = true;
            id
        };
        if dung_nhip {
            let so = Arc::clone(self);
            let ok = std::thread::Builder::new().name("canh-treo".into()).spawn(move || so.vong_nhip());
            if ok.is_err() {
                // Không dựng được luồng: sổ vẫn nhận ghi (vô hại), chỉ không ai báo. Lần sau thử lại.
                self.khoa().co_nhip = false;
            }
        } else {
            self.thuc.notify_one();
        }
        VeCanh { so: Some(Arc::clone(self)), id }
    }

    /// ĐƯỜNG NÓNG — nguồn vừa in gì đó. Hết hoãn: đợt im này đã qua.
    fn co_tieng(&self, id: u64, pha: Option<&str>) {
        let mut t = self.khoa();
        if let Some(v) = t.viec.get_mut(&id) {
            v.lan_cuoi = Instant::now();
            v.hoan_toi = None;
            if let Some(p) = pha {
                if v.pha != p {
                    v.pha = p.to_string();
                }
            }
        }
    }

    fn bo(&self, id: u64) {
        let ev = {
            let mut t = self.khoa();
            t.viec.remove(&id).and_then(|v| {
                (v.da_phat != MucIm::Ok).then(|| v.su_kien(MucIm::Ok, Duration::ZERO, (self.bang)(v.loai, &v.pha)))
            })
        };
        if let Some(e) = ev {
            (self.phat)(e);
        }
    }

    /// Một lượt xét ở thời điểm `now` (truyền vào — phép thử diễn được mọi mốc mà không ngủ).
    /// Trả các sự kiện ĐỔI MỨC, chưa phát.
    fn xet(&self, now: Instant) -> Vec<SuKienCanh> {
        let mut ra = Vec::new();
        let mut t = self.khoa();
        for v in t.viec.values_mut() {
            if v.hoan_toi.is_some_and(|h| now >= h) {
                v.hoan_toi = None;
            }
            let im = now.saturating_duration_since(v.lan_cuoi);
            let ng = (self.bang)(v.loai, &v.pha);
            let muc = xep_muc(im, ng, v.hoan_toi.is_some());
            if muc != v.da_phat {
                v.da_phat = muc;
                ra.push(v.su_kien(muc, im, ng));
            }
        }
        ra
    }

    /// «Vẫn chạy bình thường» — chỉ ăn khi việc ĐANG bị báo (nghi/nặng). Phát `hoan` ngay.
    pub fn hoan(&self, loai: &str, viec: &str) -> bool {
        let ev = {
            let mut t = self.khoa();
            let now = Instant::now();
            let Some(v) = t
                .viec
                .values_mut()
                .find(|v| v.loai == loai && v.viec == viec && matches!(v.da_phat, MucIm::Nghi | MucIm::Nang))
            else {
                return false;
            };
            v.hoan_toi = Some(now + HOAN_TOI_DA);
            v.da_phat = MucIm::Hoan;
            let ng = (self.bang)(v.loai, &v.pha);
            v.su_kien(MucIm::Hoan, now.saturating_duration_since(v.lan_cuoi), ng)
        };
        (self.phat)(ev);
        true
    }

    /// Các việc đang KHÔNG ở mức `ok` — cho webview vừa nạp lại (mất sạch state) hỏi lại.
    pub fn hien_tai(&self) -> Vec<SuKienCanh> {
        let t = self.khoa();
        let now = Instant::now();
        t.viec
            .values()
            .filter(|v| v.da_phat != MucIm::Ok)
            .map(|v| v.su_kien(v.da_phat, now.saturating_duration_since(v.lan_cuoi), (self.bang)(v.loai, &v.pha)))
            .collect()
    }

    fn vong_nhip(self: Arc<Self>) {
        loop {
            {
                let mut t = self.khoa();
                // NGỦ KHI RỖNG — không một lần thức nào khi app không chạy việc dài.
                while t.viec.is_empty() {
                    t = self.thuc.wait(t).unwrap_or_else(|e| e.into_inner());
                }
            }
            for e in self.xet(Instant::now()) {
                (self.phat)(e);
            }
            std::thread::sleep(self.nhip);
        }
    }

    #[cfg(test)]
    fn so_viec(&self) -> usize {
        self.khoa().viec.len()
    }
}

/// Vé canh của MỘT việc. Nguồn giữ nó suốt đời việc; rơi là rút khỏi sổ. `rong()` = không canh
/// (sổ chưa mở: phép thử đơn vị của nguồn, chế độ tự kiểm).
pub struct VeCanh {
    so: Option<Arc<SoCanh>>,
    id: u64,
}

impl VeCanh {
    pub fn rong() -> VeCanh {
        VeCanh { so: None, id: 0 }
    }

    /// Nguồn vừa in một khối/dòng.
    pub fn co_tieng(&self) {
        if let Some(so) = &self.so {
            so.co_tieng(self.id, None);
        }
    }

    /// Nguồn vừa in một khối/dòng VÀ đang ở pha `pha` (đổi pha cũng là có tiếng).
    pub fn co_tieng_pha(&self, pha: &str) {
        if let Some(so) = &self.so {
            so.co_tieng(self.id, Some(pha));
        }
    }
}

impl Drop for VeCanh {
    fn drop(&mut self) {
        if let Some(so) = self.so.take() {
            so.bo(self.id);
        }
    }
}

static SO: OnceLock<Arc<SoCanh>> = OnceLock::new();

/// Mở sổ canh của app — gọi MỘT lần ở `setup` (trước mọi việc dài). Không mở ⇒ `theo` trả vé rỗng.
pub fn mo(app: AppHandle) {
    let _ = SO.set(SoCanh::moi(
        Box::new(move |e| {
            let _ = app.emit(KENH, e);
        }),
        nguong_cua,
        NHIP,
    ));
}

/// Bắt đầu canh `(loai, viec)` ở pha `pha` trên sổ của app.
pub fn theo(loai: &'static str, viec: &str, pha: &str) -> VeCanh {
    match SO.get() {
        Some(so) => so.theo(loai, viec, pha),
        None => VeCanh::rong(),
    }
}

/// «Vẫn chạy bình thường» từ chip header. `false` = việc không (còn) bị báo — webview tự dọn.
#[tauri::command]
pub fn canh_hoan(loai: String, viec: String) -> bool {
    SO.get().is_some_and(|so| so.hoan(&loai, &viec))
}

/// Mức hiện tại của mọi việc đang bị báo — webview hỏi lúc nạp (reload giữa một đợt im).
#[tauri::command]
pub fn canh_hien_tai() -> Vec<SuKienCanh> {
    SO.get().map(|so| so.hien_tai()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    const S: fn(u64) -> Duration = Duration::from_secs;

    /// BẢNG của hàm thuần — mỗi dòng một biên. Khuôn `Paperclip/.../policy.test.ts`.
    #[test]
    fn xep_muc_theo_bang() {
        let ng = giay(10, 30);
        let bang: [(u64, bool, MucIm); 8] = [
            (0, false, MucIm::Ok),
            (9, false, MucIm::Ok),
            (10, false, MucIm::Nghi), // biên đóng
            (29, false, MucIm::Nghi),
            (30, false, MucIm::Nang), // biên đóng
            (10_000, false, MucIm::Nang),
            (0, true, MucIm::Hoan),
            (10_000, true, MucIm::Hoan), // hoãn thắng cả mức nặng
        ];
        for (im, hoan, mong) in bang {
            assert_eq!(xep_muc(S(im), ng, hoan), mong, "im {im} s, hoãn {hoan}");
        }
    }

    /// Ngưỡng theo pha: pha VAE câm của h3 PHẢI rộng hơn lượt câm dài nhất đã đo (297,6 s), và mọi
    /// dòng phải có nghi < nặng. Đây là chốt «đừng ai hạ ngưỡng VAE cho đẹp».
    #[test]
    fn bang_nguong_giu_so_do() {
        let vae = nguong_cua("minimax", "video VAE decode");
        assert!(vae.nghi > Duration::from_millis(297_600), "{vae:?}");
        let denoise = nguong_cua("minimax", "denoise enqueue");
        assert!(denoise.nghi >= S(3 * 79), "denoise ≥ 3× bước chậm nhất đã đo: {denoise:?}");
        assert!(nguong_cua("sdcpp", "sinh-anh").nghi >= S(12 * 10), "sd-cli ≥ 12× khoảng im lớn nhất");
        assert!(nguong_cua("phude", "nghe").nghi >= Duration::from_millis(50 * 1720), "whisper ≥ 50× khoảng im lớn nhất (1,72 s)");
        for (l, p) in [
            ("sdcpp", "sinh-anh"),
            ("phude", "khoi-dong"),
            ("phude", "nghe"),
            ("model", "tai"),
            ("minimax", "khoi-dong"),
            ("minimax", "denoise"),
            ("minimax", "video VAE decode"),
            ("minimax", "prepare"),
            ("la", "la"),
        ] {
            let n = nguong_cua(l, p);
            assert!(n.nghi < n.nang, "{l}/{p}: {n:?}");
        }
    }

    fn bang_ngan(_: &str, pha: &str) -> Nguong {
        if pha == "cham" {
            giay(100, 200)
        } else {
            Nguong { nghi: Duration::from_millis(1000), nang: Duration::from_millis(2000) }
        }
    }

    fn so_thu(nhip: Duration) -> (Arc<SoCanh>, mpsc::Receiver<SuKienCanh>) {
        let (tx, rx) = mpsc::channel();
        let tx = Mutex::new(tx);
        let so = SoCanh::moi(
            Box::new(move |e| {
                let _ = tx.lock().unwrap().send(e);
            }),
            bang_ngan,
            nhip,
        );
        (so, rx)
    }

    /// Sổ cho phép GIỜ ẢO (`xet(t0 + …)`): KHÔNG dựng luồng nhịp. Vòng nhịp thức ngay ở `theo` đầu tiên và gọi
    /// `xet(Instant::now())` MỘT lần trước khi ngủ — chạy song song với các lần `xet` giờ ảo của phép thử, nó đổi
    /// `da_phat` giữa chừng ⇒ phép đỏ thất thường khi máy tải nặng (đo 25/09: 2/3 lượt chạy riêng đỏ). Nhịp 3 600 s
    /// không chặn được lần xét đầu ấy; đánh dấu «đã có nhịp» thì `theo` không dựng luồng.
    fn so_gio_ao() -> (Arc<SoCanh>, mpsc::Receiver<SuKienCanh>) {
        let (so, rx) = so_thu(Duration::from_secs(3600));
        so.khoa().co_nhip = true;
        (so, rx)
    }

    /// Xét theo thời gian TRUYỀN VÀO: chỉ phát khi mức ĐỔI, pha đổi thì ngưỡng đổi theo, hoãn
    /// hết khi có tiếng, vé rơi thì phát `ok` cho việc đang bị báo.
    #[test]
    fn xet_chi_phat_khi_muc_doi() {
        let (so, rx) = so_gio_ao();
        let ve = so.theo("sdcpp", "a", "nhanh");
        let t0 = so.khoa().viec.values().next().unwrap().lan_cuoi;
        assert!(so.xet(t0 + S(0)).is_empty());
        let e = so.xet(t0 + Duration::from_millis(1000));
        assert_eq!(e.len(), 1);
        assert_eq!((e[0].muc, e[0].viec.as_str(), e[0].nghi_giay), (MucIm::Nghi, "a", 1));
        assert!(so.xet(t0 + Duration::from_millis(1500)).is_empty(), "cùng mức ⇒ im lặng");
        assert_eq!(so.xet(t0 + S(2))[0].muc, MucIm::Nang);
        assert!(so.xet(t0 + S(50)).is_empty());
        // Hoãn: phát ngay, rồi im dù vẫn nặng.
        assert!(so.hoan("sdcpp", "a"));
        assert_eq!(rx.try_recv().unwrap().muc, MucIm::Hoan);
        assert!(so.xet(t0 + S(60)).is_empty());
        assert!(!so.hoan("sdcpp", "khong-co"), "việc lạ ⇒ false");
        // Có tiếng ⇒ hết hoãn, về ok; đổi sang pha chậm ⇒ ngưỡng 100 s.
        ve.co_tieng_pha("cham");
        let t1 = so.khoa().viec.values().next().unwrap().lan_cuoi;
        assert_eq!(so.xet(t1)[0].muc, MucIm::Ok);
        assert!(so.xet(t1 + S(99)).is_empty(), "pha chậm: 99 s chưa là nghi");
        assert_eq!(so.xet(t1 + S(100))[0].muc, MucIm::Nghi);
        // Vé rơi khi đang báo ⇒ một sự kiện `ok` để webview dọn chip.
        drop(ve);
        let cuoi = rx.try_recv().unwrap();
        assert_eq!((cuoi.muc, cuoi.viec.as_str()), (MucIm::Ok, "a"));
        assert_eq!(so.so_viec(), 0);
        assert!(rx.try_recv().is_err());
    }

    /// Hoãn có trần: đợt im kéo dài quá `HOAN_TOI_DA` thì báo lại.
    #[test]
    fn hoan_het_han_thi_bao_lai() {
        let (so, _rx) = so_gio_ao();
        let _ve = so.theo("sdcpp", "b", "nhanh");
        let t0 = so.khoa().viec.values().next().unwrap().lan_cuoi;
        so.xet(t0 + S(3));
        assert!(so.hoan("sdcpp", "b"));
        let han = so.khoa().viec.values().next().unwrap().hoan_toi.unwrap();
        assert!(so.xet(han - S(1)).is_empty());
        assert_eq!(so.xet(han)[0].muc, MucIm::Nang);
        assert_eq!(so.hien_tai().len(), 1);
    }

    /// VÉ RỖNG (sổ chưa mở) không làm gì và không hoảng.
    #[test]
    fn ve_rong_vo_hai() {
        let v = VeCanh::rong();
        v.co_tieng();
        v.co_tieng_pha("x");
        drop(v);
    }

    fn cho_muc(rx: &mpsc::Receiver<SuKienCanh>, muc: MucIm, han: Duration) -> Option<Duration> {
        let t0 = Instant::now();
        while t0.elapsed() < han {
            if let Ok(e) = rx.recv_timeout(Duration::from_millis(50)) {
                if e.muc == muc {
                    return Some(t0.elapsed());
                }
            }
        }
        None
    }

    /// Dựng một tiến trình THẬT in mỗi 100 ms, luồng đọc gọi `co_tieng` mỗi dòng — y khuôn nguồn.
    #[cfg(unix)]
    fn tien_trinh_in_deu(so: &Arc<SoCanh>) -> (std::process::Child, std::thread::JoinHandle<()>) {
        use std::io::{BufRead, BufReader};
        let mut child = crate::lenh::lenh_nhom("sh")
            .args(["-c", "while :; do echo tick; sleep 0.1; done"])
            .stdout(std::process::Stdio::piped())
            .spawn()
            .expect("spawn sh");
        let out = child.stdout.take().unwrap();
        let ve = so.theo("sdcpp", "that", "nhanh");
        let doc = std::thread::spawn(move || {
            for _ in BufReader::new(out).lines().map_while(Result::ok) {
                ve.co_tieng();
            }
        });
        (child, doc)
    }

    /// ĐỐI CHỨNG DƯƠNG — SIGSTOP một tiến trình thật đang in đều: phải lên `nghi` rồi `nang`
    /// ĐÚNG HẠN (≤ ngưỡng + nhịp + sai số), và SIGCONT phải về `ok` trong ≤ 1 nhịp. Tiến trình
    /// thử tự dọn (KILL cả nhóm) kể cả khi phép đỏ.
    #[cfg(unix)]
    #[test]
    fn sigstop_len_muc_dung_han_sigcont_ve_ok() {
        let (so, rx) = so_thu(Duration::from_millis(200));
        let (mut child, doc) = tien_trinh_in_deu(&so);
        let pid = child.id() as libc::pid_t;
        std::thread::sleep(Duration::from_millis(300));
        let t_stop = Instant::now();
        unsafe { libc::killpg(pid, libc::SIGSTOP) };
        let nghi = cho_muc(&rx, MucIm::Nghi, S(4)).map(|_| t_stop.elapsed());
        let nang = cho_muc(&rx, MucIm::Nang, S(4)).map(|_| t_stop.elapsed());
        unsafe { libc::killpg(pid, libc::SIGCONT) };
        let t_cont = Instant::now();
        let ok = cho_muc(&rx, MucIm::Ok, S(3)).map(|_| t_cont.elapsed());
        unsafe { libc::killpg(pid, libc::SIGKILL) };
        let _ = child.wait();
        let _ = doc.join();
        let nghi = nghi.expect("SIGSTOP 4 s mà không lên mức nghi");
        let nang = nang.expect("SIGSTOP mà không lên mức nặng");
        let ok = ok.expect("SIGCONT mà không về ok");
        eprintln!("[đo] SIGSTOP → nghi sau {nghi:?}, nặng sau {nang:?}; SIGCONT → ok sau {ok:?}");
        assert!(nghi >= Duration::from_millis(900) && nghi <= Duration::from_millis(1600), "nghi {nghi:?}");
        assert!(nang >= Duration::from_millis(1900) && nang <= Duration::from_millis(2600), "nặng {nang:?}");
        assert!(ok <= Duration::from_millis(600), "ok {ok:?}");
        assert_eq!(so.so_viec(), 0, "vé rơi cùng luồng đọc ⇒ sổ rỗng");
    }

    /// ĐỐI CHỨNG ÂM — cùng tiến trình, KHÔNG dừng, 3 s (1,5× ngưỡng nặng): 0 sự kiện nào.
    #[cfg(unix)]
    #[test]
    fn in_deu_thi_khong_bao_nham() {
        let (so, rx) = so_thu(Duration::from_millis(200));
        let (mut child, doc) = tien_trinh_in_deu(&so);
        std::thread::sleep(S(3));
        unsafe { libc::killpg(child.id() as libc::pid_t, libc::SIGKILL) };
        let _ = child.wait();
        let _ = doc.join();
        let bao: Vec<_> = rx.try_iter().collect();
        assert!(bao.is_empty(), "in mỗi 100 ms mà vẫn bị báo: {bao:?}");
    }

    /// MÁY ĐO giá đường nóng: `co_tieng` gọi mỗi khối stdout/dòng stderr của nguồn. So với việc
    /// nguồn vốn đã làm mỗi khối (sd-cli: `String::from_utf8_lossy` + `app.emit` khối 4 KB).
    #[test]
    #[ignore = "máy đo — chạy tay khi cần số"]
    fn do_gia_co_tieng() {
        let (so, _rx) = so_gio_ao();
        let _a = so.theo("sdcpp", "a", "nhanh");
        let _b = so.theo("phude", "b", "nghe");
        let ve = so.theo("minimax", "sinh", "denoise");
        let n = 1_000_000u32;
        let mut ns = Vec::new();
        for _ in 0..5 {
            let t = Instant::now();
            for _ in 0..n {
                ve.co_tieng();
            }
            ns.push(t.elapsed().as_nanos() as f64 / n as f64);
        }
        let khoi = vec![b'x'; 4096];
        let t = Instant::now();
        for _ in 0..10_000 {
            std::hint::black_box(String::from_utf8_lossy(std::hint::black_box(&khoi)).into_owned());
        }
        let ns_khoi = t.elapsed().as_nanos() as f64 / 10_000.0;
        ns.sort_by(|a, b| a.total_cmp(b));
        eprintln!("[đo] co_tieng trung vị {:.1} ns/lần (5 × 1e6, 3 việc trong sổ) · một from_utf8_lossy 4 KB {:.0} ns", ns[2], ns_khoi);
    }

    /// NGỦ KHI RỖNG: sổ không còn việc thì luồng nhịp không xét gì (đo gián tiếp — không phát, và
    /// việc mới vào vẫn được đánh thức và xét đúng hạn).
    #[test]
    fn so_rong_ngu_roi_thuc_lai() {
        let (so, rx) = so_thu(Duration::from_millis(100));
        drop(so.theo("sdcpp", "c", "nhanh"));
        std::thread::sleep(Duration::from_millis(300));
        let ve = so.theo("sdcpp", "d", "nhanh");
        let t = cho_muc(&rx, MucIm::Nghi, S(3)).expect("việc vào sau lúc ngủ phải được xét");
        assert!(t <= Duration::from_millis(1400), "{t:?}");
        drop(ve);
    }
}
