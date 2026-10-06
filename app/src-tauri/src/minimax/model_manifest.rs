//! Manifest model PIN CỨNG — nguồn sự thật duy nhất về «tải file nào, từ đâu, nặng bao nhiêu».
//!
//! WHY `include_str!` and not reading the file at run time: the manifest is part of the RELEASE
//! CONTRACT (production never queries `main` and then downloads arbitrary files). Built into the
//! binary, «the app says one thing, the manifest on disk another» cannot happen — and the frontend
//! imports the SAME JSON file, so the two sides never disagree on the list.
//!
//! File JSON do `app/scripts/minimax/build-model-manifest.mjs` sinh MỘT LẦN từ tree API của
//! Hugging Face tại revision pin, rồi check-in. Gate `check:minimax:model-manifest` soát nó
//! offline mỗi lượt check:tatca (đúng nguồn, đúng revision, không dính thư mục Diffusers gốc —
//! phần biến 288 GB thành 498 GB).

use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

use super::types::ModelPackageId;

/// The pinned MiniMax-H3 revision. Changing it CHANGES THE CHECKPOINT — regenerate the manifest,
/// rerun the gate and re-verify the engine; never change it in passing.
pub const PINNED_REVISION: &str = "42ed227ee7df40d41602854ae760620d6eb651fe";
pub const REPO: &str = "MiniMaxAI/MiniMax-H3";
/// The two official links for the licence dialog — sent with the LICENSE_ACCEPTANCE_REQUIRED error.
pub const URL_MODEL: &str = "https://huggingface.co/MiniMaxAI/MiniMax-H3";
pub const URL_LICENSE: &str = "https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE";

#[derive(Debug, Clone, Deserialize)]
pub struct ManifestFile {
    pub path: String,
    pub size: u64,
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPackage {
    /// Tên thư mục trên repo/đĩa: `FL2VA` / `Ref2VA`.
    pub prefix: String,
    pub files: Vec<ManifestFile>,
    pub total_bytes: u64,
}

#[derive(Debug, Deserialize)]
pub struct Manifest {
    pub repo: String,
    pub revision: String,
    pub packages: HashMap<String, ManifestPackage>,
}

/// JSON generated — đường tương đối từ src-tauri/src/minimax/ về app/src/minimax/core/.
const MANIFEST_JSON: &str = include_str!("../../../src/minimax/core/modelManifest.generated.json");

/// Manifest parse MỘT lần cho cả đời tiến trình. `expect` chứ không `Result`: JSON hỏng nghĩa là
/// bản build hỏng (gate đã phải chặn từ trước) — chết sớm to tiếng hơn là chạy với kho rỗng.
pub fn manifest() -> &'static Manifest {
    static M: OnceLock<Manifest> = OnceLock::new();
    M.get_or_init(|| {
        let m: Manifest =
            serde_json::from_str(MANIFEST_JSON).expect("modelManifest.generated.json hỏng — chạy lại build-model-manifest.mjs");
        assert_eq!(m.revision, PINNED_REVISION, "manifest lệch revision pin — sinh lại manifest hoặc sửa PINNED_REVISION có chủ ý");
        assert_eq!(m.repo, REPO, "manifest lệch repo chính thức");
        m
    })
}

/// Gói theo id — panic nếu manifest thiếu gói (gate đã bảo đảm có đủ hai).
pub fn goi(id: ModelPackageId) -> &'static ManifestPackage {
    manifest().packages.get(id.khoa()).expect("manifest thiếu gói V1")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Manifest nhúng phải parse được, đúng pin, hai gói đều thật (82 file, ~144 GB) và không
    /// dính thư mục Diffusers gốc — bản sao Rust của gate Node, vì Rust là bên TẢI THẬT.
    #[test]
    fn manifest_dung_pin_va_du_hai_goi() {
        let m = manifest();
        assert_eq!(m.revision, PINNED_REVISION);
        for id in [ModelPackageId::Fl2va, ModelPackageId::Ref2va] {
            let g = goi(id);
            assert!(!g.files.is_empty(), "{:?} rỗng", id);
            assert!(g.total_bytes > 100_000_000_000 && g.total_bytes < 180_000_000_000);
            let tong: u64 = g.files.iter().map(|f| f.size).sum();
            assert_eq!(tong, g.total_bytes, "totalBytes lệch tổng size");
            for f in &g.files {
                let hop_le = f.path == "model_index.json" || f.path.starts_with(&format!("{}/", g.prefix));
                assert!(hop_le, "path lạc gói: {}", f.path);
                for cam in ["text_encoder/", "transformer/", "transformer_ref/", "vae/", "audio_vae/"] {
                    assert!(!f.path.starts_with(cam), "dính Diffusers gốc: {}", f.path);
                }
                assert!(f.url.starts_with(&format!("https://huggingface.co/{REPO}/resolve/{PINNED_REVISION}/")));
            }
        }
    }
}
