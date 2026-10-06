//! ADVANCED PARAMETERS of watermark removal — the CONTRACT with Config Hub.
//!
//! The rules live in `docs/WS-FAST-CUT-XUAT.md` §6.
//!
//! VÌ SAO MỘT FILE RIÊNG. Config Hub của Fast Cut (`src/cut/services/watermarkSettings.ts`)
//! bày các trường này thành nút; tham số nằm rải trong hàm dò và hàm xoá thì mỗi chỗ tìm sót là
//! một nút bấm không nối vào gì. Gom về đây: một struct cho phía DÒ, một struct cho phía XOÁ,
//! mỗi trường một câu «nút này làm gì», và `Default` là ĐÚNG bộ số mà đường mặc định chạy.
//!
//! MỌI TRƯỜNG ĐỀU `Option` KHI QUA IPC (xem `serde(default)`): frontend gửi thiếu trường nào thì
//! trường ấy lấy mặc định, chứ không phải 0. Một `sensitivity: 0` do JS quên gửi mà bị hiểu là
//! «độ nhạy 0» là một lượt dò không tìm thấy gì và không ai hiểu vì sao.

use serde::{Deserialize, Serialize};

/// Số khung rút ra để phân tích. 12 là chỗ đo được: dưới 8 thì một cảnh đứng yên vài giây làm
/// «cạnh bền» giả mọc khắp nơi; trên 16 thì mỗi lượt dò tốn thêm giây mà bản đồ cạnh không đổi
/// (watermark tĩnh thì 12 lần nhìn đã đủ khẳng định nó tĩnh).
pub const SO_KHUNG_MAC_DINH: u32 = 12;
/// Trần số khung — lệnh này nhận số từ JS, và 500 khung là 500 lần spawn ffmpeg.
pub const SO_KHUNG_TRAN: u32 = 48;
/// Bề rộng lưới phân tích. Watermark nhỏ nhất còn đáng gọi là watermark chiếm vài phần trăm bề
/// rộng khung, nên 320 px vẫn còn 10–40 px cho nó — đủ để dựng bbox chính xác tới ~0,3% bề rộng
/// nguồn. Chạy phân tích ở khổ gốc 4K là gấp 144 lần số phép cho cùng một cái hộp.
pub const BE_RONG_PHAN_TICH_MAC_DINH: u32 = 320;

/// Tham số phía DÒ VÙNG.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThamSoDo {
    /// Số khung rải đều trên trục thời gian đem ra so.
    pub sample_frames: u32,
    /// Bề rộng lưới phân tích (px). Cao suy ra theo tỉ lệ khung nguồn.
    pub analysis_width: u32,
    /// ĐỘ NHẠY 0–100. Cao = hạ ngưỡng «cạnh bền», bắt được watermark mờ hơn nhưng cũng nhặt
    /// thêm cạnh của cảnh tĩnh. 50 là mức mà bộ fixture của gate dò đúng ±2 px.
    pub sensitivity: u8,
    /// Sàn diện tích, phần NGHÌN của khung. Dưới mức này thì đó là hạt nhiễu, không phải logo.
    pub min_area_permille: u32,
    /// Trần diện tích, phần TRĂM của khung. Trên mức này thì cái «vùng tĩnh» ấy là cả cái nền,
    /// và xoá nó đi là xoá luôn video.
    pub max_area_percent: u32,
    /// Dải biên được phép chứa vùng, phần TRĂM mỗi cạnh. Watermark Gemini/Flow nằm GÓC hoặc
    /// DẢI DƯỚI; giới hạn vùng tìm ở dải biên là cách rẻ nhất để một khung tranh treo tường
    /// đứng yên giữa hình không bị chấm là logo.
    pub border_band_percent: u32,
    /// Trần số vùng trả về (nhiều watermark trên một clip).
    pub max_regions: u32,
    /// NGƯỠNG TỰ BẬT, phần trăm 0–100: chỉ vùng có điểm tin cậy ≥ ngưỡng này mới nằm trong
    /// `regions` (UI tự vẽ hộp); phần còn lại rơi xuống `suggestions` cho người dùng tự mở.
    ///
    /// Vì sao phải có (đo 29/08 trên 4 video Gemini thật của Đại ca): thuật «cạnh bền» chấm
    /// sản-phẩm-đứng-yên 44–56% — mà bản cũ HIỆN HẾT. Ba hộp trên một video một watermark
    /// chính là bệnh này. 70 là mức mà watermark thật (đã có mồi sparkle ≥ 72%) qua được còn
    /// vật thể tĩnh (≤ 67% sau khi phạt vật đặc trong `cham_diem`) thì không.
    pub min_confidence: u8,
}

impl Default for ThamSoDo {
    fn default() -> Self {
        Self {
            sample_frames: SO_KHUNG_MAC_DINH,
            analysis_width: BE_RONG_PHAN_TICH_MAC_DINH,
            sensitivity: 50,
            min_area_permille: 1,
            max_area_percent: 12,
            border_band_percent: 35,
            max_regions: 3,
            min_confidence: 70,
        }
    }
}

impl ThamSoDo {
    /// Kẹp mọi trường về khoảng chạy được. Lệnh IPC nhận struct này TỪ JS — một
    /// `analysis_width: 0` lọt vào là một phép chia cho 0, và `sample_frames: 100000` là một
    /// lượt dò không bao giờ xong. Kẹp, không từ chối: người dùng kéo thanh trượt quá tay thì
    /// nhận mức trần, không nhận một hộp thoại lỗi.
    pub fn kep(mut self) -> Self {
        self.sample_frames = self.sample_frames.clamp(3, SO_KHUNG_TRAN);
        // Chẵn hoá: `scale` ra yuv/gray với bề rộng lẻ vẫn chạy, nhưng lưới chẵn cho phép
        // ánh xạ bbox về khổ nguồn không lệch nửa pixel ở cạnh phải.
        self.analysis_width = (self.analysis_width.clamp(80, 960)) & !1;
        self.sensitivity = self.sensitivity.min(100);
        self.min_area_permille = self.min_area_permille.clamp(1, 200);
        self.max_area_percent = self.max_area_percent.clamp(1, 90);
        self.border_band_percent = self.border_band_percent.clamp(5, 100);
        self.max_regions = self.max_regions.clamp(1, 8);
        self.min_confidence = self.min_confidence.min(100);
        self
    }

    /// Ngưỡng «cạnh bền» tính theo phân vị: độ nhạy cao → phân vị thấp → nhiều pixel lọt.
    ///
    /// Vì sao phân vị chứ không phải một số tuyệt đối: biên độ gradient phụ thuộc vào chất
    /// lượng nén và độ tương phản của từng clip. Một ngưỡng cứng đúng cho clip 4K sạch sẽ là
    /// ngưỡng nuốt trọn một clip 720p nén nặng.
    pub fn phan_vi_nguong(&self) -> f32 {
        // sens 0 → 0.998 · 50 → 0.978 · 100 → 0.958
        1.0 - (0.002 + f32::from(self.sensitivity) * 0.0004)
    }
}

/// Chất lượng ảnh của file ra. VideoToolbox không có CRF — thang của nó 1–100 và CAO là tốt;
/// `doi_so::` đổi sang `-crf` khi máy phải rơi về libx264 (xem hàm `bo_ma_hinh`).
pub const CHAT_LUONG_MAC_DINH: u8 = 80;

/// HAI NẤC CHẤT LƯỢNG XOÁ — hợp đồng với Config Hub («Nhanh (làm mờ)» · «Đẹp (AI inpaint)»).
///
/// Vì sao hai nấc chứ không một thanh trượt: hai đường là hai THUẬT khác hẳn nhau, không phải
/// hai mức của cùng một thuật. `Fast` là `removelogo` của ffmpeg — nội suy từ pixel quanh viền,
/// vài giây một clip, nhưng trên nền CHI TIẾT (vân gỗ, chữ) nó để lại một mảng nhoè.
/// `Quality` đi qua LaMa inpainting của engine Python (đúng model heal của Retouch): vùng
/// watermark được THAY bằng nội dung sinh từ nền lân cận — chuẩn «xoá xong nền liền lạc như
/// chưa từng có» mà Đại ca chỉ đích danh (erasio). MẶC ĐỊNH là Fast từ 06/09 — đo trên
/// video của Boss (clip 8 s, dấu Veo 24×24): Fast 0,38 s, Quality 186,8 s ở 849 % CPU (model chạy
/// CPUExecutionProvider, GPU vô can) mà Fast lại còn ÍT VỆT HƠN trên nguồn nền động ấy. Quality chỉ
/// hơn khi nền TĨNH; để nó làm mặc định thì lượt xoá đầu tiên của người dùng mất ba phút và trông
/// như treo. Đổi nấc là một cú bấm. Máy
/// không có engine Python thì `watermark_run` tự rơi về Fast (xem `tim_duong_dep`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PhuongPhapXoa {
    /// removelogo — nhanh, có thể nhoè trên nền chi tiết.
    Fast,
    /// LaMa inpaint qua engine Python — chậm hơn, nền liền lạc.
    Quality,
}

/// Tham số phía XOÁ.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThamSoXoa {
    /// NỞ MẶT NẠ (px, ở khổ NGUỒN). Bbox máy dò bám sát mép chữ; watermark thật còn một quầng
    /// khử răng cưa rộng 2–4 px quanh nó mà bản đồ cạnh không bắt. Nở ra là cách rẻ nhất để
    /// quầng ấy không ở lại thành một vệt mờ hình chữ.
    pub padding_px: u32,
    /// CƯỜNG ĐỘ 0–100: sau khi nội suy xong, làm mượt thêm bao nhiêu trong vùng.
    /// 0 = không đụng (đường mặc định, và là đường đã đo sạch 85–97%).
    /// Nó KHÔNG lặp `removelogo` — lặp là vô nghĩa: `removelogo` nội suy từ các pixel NGOÀI mặt
    /// nạ, nên lượt hai đọc đúng bấy nhiêu pixel biên và cho đúng bấy nhiêu kết quả. Cường độ ở
    /// đây là sigma của `gblur` giới hạn trong vùng, dành cho ca nền có hạt mà nội suy để lại
    /// một mảng phẳng lộ liễu.
    pub strength: u8,
    /// FEATHER (px): mảng làm mượt trùm RỘNG hơn vùng bao nhiêu, để mối nối giữa phần nội suy
    /// và nền không thành một cạnh chữ nhật sắc. Chỉ có tác dụng khi `strength > 0`.
    pub feather_px: u32,
    /// Chất lượng ảnh ra (1–100, cao là tốt — thang VideoToolbox).
    pub quality: u8,
    /// Keep the original audio UNCHANGED. Default `true`; the re-encode path runs only when the
    /// audio codec does not fit in mp4.
    pub keep_audio: bool,
    /// Nấc chất lượng xoá — xem `PhuongPhapXoa`. JSON: `"method": "fast" | "quality"`.
    pub method: PhuongPhapXoa,
}

impl Default for ThamSoXoa {
    fn default() -> Self {
        Self {
            padding_px: 4,
            strength: 0,
            feather_px: 6,
            quality: CHAT_LUONG_MAC_DINH,
            keep_audio: true,
            method: PhuongPhapXoa::Fast,
        }
    }
}

impl ThamSoXoa {
    /// Kẹp — cùng lẽ với `ThamSoDo::kep`.
    pub fn kep(mut self) -> Self {
        self.padding_px = self.padding_px.min(256);
        self.strength = self.strength.min(100);
        self.feather_px = self.feather_px.min(256);
        self.quality = self.quality.clamp(1, 100);
        self
    }

    /// Sigma của `gblur` ứng với cường độ. 100 → 8.0 là mức mà một mảng 260×60 px đã nhoè hẳn;
    /// cao hơn nữa chỉ đổi một vệt mờ lấy một vệt mờ to hơn.
    pub fn sigma(&self) -> f32 {
        f32::from(self.strength) / 100.0 * 8.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kep_do_chan_moi_bien() {
        let t = ThamSoDo {
            sample_frames: 0,
            analysis_width: 3,
            sensitivity: 250,
            min_area_permille: 0,
            max_area_percent: 0,
            border_band_percent: 0,
            max_regions: 0,
            min_confidence: 255,
        }
        .kep();
        assert_eq!(t.sample_frames, 3, "dưới sàn phải nâng lên sàn");
        assert_eq!(t.analysis_width, 80, "dưới sàn phải nâng, và phải CHẴN");
        assert_eq!(t.sensitivity, 100);
        assert_eq!(t.min_area_permille, 1);
        assert_eq!(t.max_area_percent, 1);
        assert_eq!(t.border_band_percent, 5);
        assert_eq!(t.max_regions, 1);
        assert_eq!(t.min_confidence, 100, "quá 100 phải kẹp về 100");

        let t = ThamSoDo {
            sample_frames: 9_999,
            analysis_width: 4_001,
            ..Default::default()
        }
        .kep();
        assert_eq!(t.sample_frames, SO_KHUNG_TRAN);
        assert_eq!(t.analysis_width, 960);
        assert_eq!(t.analysis_width % 2, 0);
    }

    #[test]
    fn phan_vi_giam_theo_do_nhay() {
        let thap = ThamSoDo { sensitivity: 0, ..Default::default() }.phan_vi_nguong();
        let giua = ThamSoDo { sensitivity: 50, ..Default::default() }.phan_vi_nguong();
        let cao = ThamSoDo { sensitivity: 100, ..Default::default() }.phan_vi_nguong();
        assert!(thap > giua && giua > cao, "độ nhạy cao phải HẠ ngưỡng: {thap} {giua} {cao}");
        assert!(cao > 0.9, "ngay ở độ nhạy 100 vẫn phải là phân vị cao — {cao}");
        assert!(thap < 1.0);
    }

    #[test]
    fn kep_xoa_va_sigma() {
        let t = ThamSoXoa {
            padding_px: 9_999,
            strength: 200,
            feather_px: 9_999,
            quality: 0,
            keep_audio: true,
            method: PhuongPhapXoa::Fast,
        }
        .kep();
        assert_eq!(t.padding_px, 256);
        assert_eq!(t.strength, 100);
        assert_eq!(t.feather_px, 256);
        assert_eq!(t.quality, 1);
        assert!((t.sigma() - 8.0).abs() < 1e-6);
        assert_eq!(ThamSoXoa::default().sigma(), 0.0, "mặc định KHÔNG làm mượt thêm");
    }

    /// Mặc định phải là bộ số mà đường chạy thật dùng — nếu ai đổi mặc định, test này bắt phải
    /// đọc lại chú thích chứ không đổi lặng lẽ.
    #[test]
    fn mac_dinh_dung_bo_da_do() {
        let d = ThamSoDo::default();
        assert_eq!(d.sample_frames, 12);
        assert_eq!(d.analysis_width, 320);
        assert_eq!(d.sensitivity, 50);
        assert_eq!(d.min_confidence, 70, "ngưỡng tự bật — hạ nó là mời lại bệnh 3 hộp");
        let x = ThamSoXoa::default();
        assert_eq!(x.padding_px, 4);
        assert_eq!(x.quality, 80);
        assert!(x.keep_audio);
        // MẶC ĐỊNH là Nhanh (removelogo) từ 06/09. Dòng cũ ghi «phải là một quyết định, không
        // phải một cú trôi» — và đây ĐÚNG là quyết định của Boss, có số: trên video Boss thử
        // (clip 8 s, dấu Veo 24×24) Nhanh 0,38 s còn Đẹp 186,8 s ở 849 % CPU, mà Nhanh lại ÍT
        // VỆT HƠN vì nền động. Đẹp chỉ hơn ở nền tĩnh và vẫn đổi được bằng một cú bấm.
        assert_eq!(x.method, PhuongPhapXoa::Fast);
    }

    /// `serde(default)` là lưới cho «JS quên gửi một trường»: `{}` phải ra ĐÚNG mặc định, không
    /// phải toàn số 0.
    #[test]
    fn json_thieu_truong_lay_mac_dinh() {
        let d: ThamSoDo = serde_json::from_str("{}").expect("JSON rỗng phải đọc được");
        assert_eq!(d, ThamSoDo::default());
        let d: ThamSoDo = serde_json::from_str(r#"{"sensitivity":80}"#).expect("một trường");
        assert_eq!(d.sensitivity, 80);
        assert_eq!(d.sample_frames, SO_KHUNG_MAC_DINH, "trường thiếu KHÔNG được thành 0");
        let x: ThamSoXoa = serde_json::from_str(r#"{"paddingPx":12}"#).expect("camelCase");
        assert_eq!(x.padding_px, 12);
        assert!(x.keep_audio, "keepAudio thiếu phải là true — giữ tiếng gốc là mặc định của spec");
        assert_eq!(x.method, PhuongPhapXoa::Fast, "method thiếu phải là fast (mặc định 06/09)");
        // Hai giá trị JSON của Config Hub — đúng chuỗi «fast»/«quality», không phải PascalCase.
        let x: ThamSoXoa = serde_json::from_str(r#"{"method":"fast"}"#).expect("fast đọc được");
        assert_eq!(x.method, PhuongPhapXoa::Fast);
        let x: ThamSoXoa = serde_json::from_str(r#"{"method":"quality"}"#).expect("quality đọc được");
        assert_eq!(x.method, PhuongPhapXoa::Quality);
        let d: ThamSoDo = serde_json::from_str(r#"{"minConfidence":55}"#).expect("camelCase");
        assert_eq!(d.min_confidence, 55);
    }
}
