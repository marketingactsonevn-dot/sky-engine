//! Khuôn dây JSONL v1 với sky-h3-bridge — bản Rust của `native/h3-bridge/protocol.h`.
//!
//! BA NƠI MỘT CHỮ: C (protocol.c) ↔ file này ↔ gate `scripts/minimax/check-protocol.mjs`.
//! serde tag `cmd`/`type` + rename_all camelCase là toàn bộ phép biến hình — không viết tay
//! một chuỗi JSON nào ngoài test, để «đổi tên field» là lỗi biên dịch chứ không phải UI câm.
//!
//! `v` KHÔNG nằm trong enum: nó là chuyện của phong bì (WireRequest/parse_event kiểm `v == 1`),
//! không phải của từng lệnh — nhét vào enum là 7 chỗ lặp cùng một hằng.

use serde::{Deserialize, Serialize};

/// Phiên bản giao thức — khớp SKY_H3_PROTOCOL_VERSION bên C.
pub const PROTOCOL_VERSION: u32 = 1;

/// Tên event Tauri chở BridgeEvent lên webview (namespace riêng, cùng lệ model-download).
pub const KENH_GENERATE: &str = "minimax://generate";

/* ── Chiều đi: Rust → bridge ────────────────────────────────────────────────────────────────── */

/// Một tham chiếu Ref2VA trên dây — kind đúng bốn chuỗi của `core/types.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BridgeReference {
    pub kind: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_path: Option<String>,
}

/// Params of the generate command — field names match h3_adapter.c LETTER FOR LETTER.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GenerateParams {
    pub width: i32,
    pub height: i32,
    pub frames: i32,
    pub steps: i32,
    pub seed: u64,
    pub first_frame: Option<String>,
    pub last_frame: Option<String>,
    pub references: Vec<BridgeReference>,
    pub denoise_reuse: i32,
    pub dit_layers: i32,
    pub core_reuse: i32,
    pub token_reduction: bool,
    pub ssd_streaming: bool,
    pub preview_denoise: bool,
    /// KHUNG VẼ TRONG (`h3.h:101-102`) — chạy DiT/VAE nhỏ hơn rồi phóng lên bằng vImage.
    ///
    /// `0` cho CẢ HAI = KHÔNG ĐẶT, và đó là đường lui của cả tính năng: JSON đi xuống mang
    /// `renderWidth: 0, renderHeight: 0`, bridge để nguyên `H3_PARAMS_DEFAULT`, engine chạy
    /// đúng khung ra — hành vi giống hệt bản chưa có hai trường này.
    ///
    /// KHÔNG được sinh bằng phép nhân phần trăm. Engine đòi CÙNG LÚC: ≥ 32, bội 32, không lớn
    /// hơn khung ra, và `rw*height == rh*width` chằn chặn (`h3.c:495-512`) — «75% của 1344» ra
    /// 1008 là SAI vì 1008 không chia hết 32, và nó bị từ chối SAU KHI ĐÃ NẠP MODEL. Lưới nấc
    /// hợp lệ do `renderLadder` bên TS sinh; bridge C soi gương lại một lần nữa.
    pub render_width: i32,
    pub render_height: i32,
}

/// Bảy lệnh của hợp đồng dây v1 — biến thể serde hoá đúng chuỗi thường: "probe", "load"…
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "cmd", rename_all = "camelCase")]
pub enum BridgeCmd {
    // Probe/Load: bridge C phục vụ và gate `check:minimax:protocol` soi chữ, nhưng mã sản xuất
    // chưa gửi (Probe chỉ có test) — giữ để Rust không lệch nửa protocol với C.
    #[allow(dead_code)]
    #[serde(rename_all = "camelCase")]
    Probe { model_root: String },
    #[allow(dead_code)]
    #[serde(rename_all = "camelCase")]
    Load { model_root: String, cache: bool },
    #[serde(rename_all = "camelCase")]
    Generate {
        model_root: String,
        prompt: String,
        output_path: String,
        /// Preview area assigned and cleaned by Rust — None means the bridge skips preview.
        #[serde(skip_serializing_if = "Option::is_none")]
        preview_dir: Option<String>,
        /// Memory mode Fast → true (keeps the cache between runs).
        cache: bool,
        params: GenerateParams,
    },
    Cancel,
    Release,
    Status,
    Shutdown,
}

/// Phong bì request: v + id + lệnh phẳng vào cùng object (đúng khuôn một-dòng của bridge).
#[derive(Debug, Clone, Serialize)]
pub struct BridgeRequest {
    pub v: u32,
    pub id: String,
    #[serde(flatten)]
    pub cmd: BridgeCmd,
}

impl BridgeRequest {
    pub fn moi(id: impl Into<String>, cmd: BridgeCmd) -> Self {
        BridgeRequest { v: PROTOCOL_VERSION, id: id.into(), cmd }
    }

    /// MỘT dòng JSON + '\n' — đúng đơn vị bridge đọc.
    pub fn thanh_dong(&self) -> Result<String, serde_json::Error> {
        Ok(format!("{}\n", serde_json::to_string(self)?))
    }
}

/* ── Chiều về: bridge → Rust (→ nguyên khối lên webview qua KENH_GENERATE) ─────────────────── */

/// The seven events. Serialize so they are re-emitted to the webview UNCHANGED as tagged {type: …}
/// — the frontend reads the same contract, with no renaming layer in between.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum BridgeEvent {
    #[serde(rename_all = "camelCase")]
    Ready { h3_version: String, device: String },
    #[serde(rename_all = "camelCase")]
    Status {
        request_id: String,
        loaded: bool,
        busy: bool,
        cache_enabled: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        device: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model_bytes: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    Progress { request_id: String, phase: String, completed: i32, total: i32 },
    #[serde(rename_all = "camelCase")]
    Preview { request_id: String, path: String, step: i32, steps: i32 },
    #[serde(rename_all = "camelCase")]
    Done {
        request_id: String,
        output_path: String,
        width: i32,
        height: i32,
        frames: i32,
        fps: i32,
        seed: u64,
    },
    #[serde(rename_all = "camelCase")]
    Cancelled { request_id: String },
    #[serde(rename_all = "camelCase")]
    Error { request_id: String, code: String, message: String },
}

impl BridgeEvent {
    /// requestId của event — Ready là event phiên, không có địa chỉ.
    pub fn request_id(&self) -> Option<&str> {
        match self {
            BridgeEvent::Ready { .. } => None,
            BridgeEvent::Status { request_id, .. }
            | BridgeEvent::Progress { request_id, .. }
            | BridgeEvent::Preview { request_id, .. }
            | BridgeEvent::Done { request_id, .. }
            | BridgeEvent::Cancelled { request_id }
            | BridgeEvent::Error { request_id, .. } => Some(request_id),
        }
    }

    /// Event KẾT CỤC của một job — sau nó job không còn sống.
    pub fn la_ket_cuc(&self) -> bool {
        matches!(self, BridgeEvent::Done { .. } | BridgeEvent::Cancelled { .. } | BridgeEvent::Error { .. })
    }
}

/// Phong bì event để kiểm `v` TRƯỚC khi tin phần còn lại.
#[derive(Debug, Deserialize)]
struct WireEvent {
    v: i64,
    #[serde(flatten)]
    event: BridgeEvent,
}

/// Parse MỘT dòng stdout của bridge. Dòng không phải JSON/khác v1 là PROTOCOL GÃY — caller
/// (bridge.rs) coi bridge hỏng và đi đường restart, không đoán mò.
pub fn parse_event(line: &str) -> Result<BridgeEvent, String> {
    let wire: WireEvent =
        serde_json::from_str(line).map_err(|e| format!("dòng không phải event JSONL: {e}"))?;
    if wire.v != PROTOCOL_VERSION as i64 {
        return Err(format!("v={} khác phiên bản giao thức {}", wire.v, PROTOCOL_VERSION));
    }
    Ok(wire.event)
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
#[cfg(test)]
mod tests {
    use super::*;

    /// Round-trip request: serializes exactly the wire format the C bridge parses.
    #[test]
    fn request_dung_khuon_day() {
        let req = BridgeRequest::moi("p1", BridgeCmd::Probe { model_root: "/tmp/model".into() });
        let dong = req.thanh_dong().unwrap();
        assert_eq!(dong, "{\"v\":1,\"id\":\"p1\",\"cmd\":\"probe\",\"modelRoot\":\"/tmp/model\"}\n");

        let gen = BridgeRequest::moi(
            "g1",
            BridgeCmd::Generate {
                model_root: "/m".into(),
                prompt: "fox".into(),
                output_path: "/tmp/out.mp4".into(),
                preview_dir: None,
                cache: true,
                params: GenerateParams {
                    width: 864,
                    height: 480,
                    frames: 56,
                    steps: 20,
                    seed: 42,
                    first_frame: None,
                    last_frame: None,
                    references: vec![],
                    denoise_reuse: 2,
                    dit_layers: 45,
                    core_reuse: 1,
                    token_reduction: false,
                    ssd_streaming: false,
                    preview_denoise: true,
                    render_width: 0,
                    render_height: 0,
                },
            },
        );
        let json: serde_json::Value = serde_json::from_str(gen.thanh_dong().unwrap().trim()).unwrap();
        assert_eq!(json["cmd"], "generate");
        assert_eq!(json["params"]["width"], 864);
        assert_eq!(json["params"]["denoiseReuse"], 2);
        assert_eq!(json["params"]["ditLayers"], 45);
        assert_eq!(json["params"]["ssdStreaming"], false);
        // ĐƯỜNG LUI PHẢI CÓ MẶT TRÊN DÂY, không phải vắng mặt: bridge chỉ đè field nó THẤY, nên
        // 0/0 hiện ra và 0/0 vắng bóng cho cùng kết quả — nhưng chỉ bản HIỆN RA mới chứng minh
        // được rằng hai trường đã nối thông, và mới bắt được ngày ai đó đổi mặc định thành khác 0.
        assert_eq!(json["params"]["renderWidth"], 0);
        assert_eq!(json["params"]["renderHeight"], 0);
        // camelCase là hợp đồng — snake_case lọt ra dây là bridge C không thấy field.
        assert!(gen.thanh_dong().unwrap().contains("\"outputPath\""));
        assert!(!gen.thanh_dong().unwrap().contains("output_path"));
    }

    /// Round-trip event: the verbatim wire fixture parses to the right variant.
    #[test]
    fn event_parse_dung_fixture_plan() {
        let ev = parse_event(
            r#"{"v":1,"type":"progress","requestId":"x","phase":"denoise","completed":1,"total":20}"#,
        )
        .unwrap();
        assert_eq!(
            ev,
            BridgeEvent::Progress { request_id: "x".into(), phase: "denoise".into(), completed: 1, total: 20 }
        );
        assert_eq!(ev.request_id(), Some("x"));
        assert!(!ev.la_ket_cuc());

        let loi = parse_event(
            r#"{"v":1,"type":"error","requestId":"x","code":"H3_GENERATE_FAILED","message":"failed"}"#,
        )
        .unwrap();
        assert!(loi.la_ket_cuc());

        let ready = parse_event(r#"{"v":1,"type":"ready","h3Version":"0.1.0-dev","device":"unprobed"}"#).unwrap();
        assert_eq!(ready.request_id(), None);

        // Status của bridge thật mang thêm device/modelBytes tuỳ lúc — Option phải nuốt cả hai.
        let st = parse_event(
            r#"{"v":1,"type":"status","requestId":"s1","loaded":false,"busy":false,"cacheEnabled":true,"device":"Apple M5 Max"}"#,
        )
        .unwrap();
        match st {
            BridgeEvent::Status { loaded, device, model_bytes, .. } => {
                assert!(!loaded);
                assert_eq!(device.as_deref(), Some("Apple M5 Max"));
                assert_eq!(model_bytes, None);
            }
            khac => panic!("phải là Status, ra {khac:?}"),
        }
    }

    /// v != 1 và dòng rác đều bị TỪ CHỐI — restart path của bridge.rs dựa vào đây.
    #[test]
    fn tu_choi_v_khac_1_va_dong_rac() {
        assert!(parse_event(r#"{"v":2,"type":"cancelled","requestId":"x"}"#).is_err());
        assert!(parse_event(r#"{"type":"cancelled","requestId":"x"}"#).is_err());
        assert!(parse_event("h3: loading weights...").is_err());
        assert!(parse_event(r#"{"v":1,"type":"blast","requestId":"x"}"#).is_err());
    }

    /// ĐỦ 7 LỆNH + 7 SỰ KIỆN đúng chuỗi trên dây — gate check-protocol grep các literal này
    /// («ba nơi một chữ»); serde rename là phép biến hình duy nhất nên test này là chỗ chuỗi
    /// thật sự hiện hình trong Rust.
    #[test]
    fn du_bay_lenh_bay_su_kien_dung_chuoi() {
        let chuoi_cmd = |cmd: BridgeCmd| {
            let v: serde_json::Value =
                serde_json::from_str(&BridgeRequest::moi("i", cmd).thanh_dong().unwrap()).unwrap();
            v["cmd"].as_str().unwrap().to_string()
        };
        assert_eq!(chuoi_cmd(BridgeCmd::Probe { model_root: "/m".into() }), "probe");
        assert_eq!(chuoi_cmd(BridgeCmd::Load { model_root: "/m".into(), cache: true }), "load");
        assert_eq!(chuoi_cmd(BridgeCmd::Cancel), "cancel");
        assert_eq!(chuoi_cmd(BridgeCmd::Release), "release");
        assert_eq!(chuoi_cmd(BridgeCmd::Status), "status");
        assert_eq!(chuoi_cmd(BridgeCmd::Shutdown), "shutdown");
        // (variant "generate" đã có test riêng ở request_dung_khuon_day)

        let preview = parse_event(
            r#"{"v":1,"type":"preview","requestId":"g","path":"/tmp/p/step-0007.bmp","step":7,"steps":20}"#,
        )
        .unwrap();
        assert!(matches!(preview, BridgeEvent::Preview { step: 7, steps: 20, .. }));
        let done = parse_event(
            r#"{"v":1,"type":"done","requestId":"g","outputPath":"/o.mp4","width":864,"height":480,"frames":56,"fps":24,"seed":42}"#,
        )
        .unwrap();
        match done {
            BridgeEvent::Done { fps, seed, .. } => {
                assert_eq!((fps, seed), (24, 42));
            }
            khac => panic!("phải là Done, ra {khac:?}"),
        }
    }
}
