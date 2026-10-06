//! Shared data types of the MiniMax Model Manager.
//!
//! WHY A SEPARATE FILE: the downloader (download.rs), the store inspector (models.rs) and the IPC
//! commands (minimax.rs) all talk to the frontend with ONE set of JSON shapes. One file means a
//! frontend shape change has exactly one place to edit — and `#[serde(rename_all = "camelCase")]`
//! here is the CONTRACT with `src/minimax/core/types.ts` ('fl2va' | 'ref2va'…); a mismatch leaves
//! the UI silent.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// The two model packs — there is NO «full 498 GB» pack, and a third variant needs the manifest
/// and the gate check:minimax:model-manifest changed too.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum ModelPackageId {
    Fl2va,
    Ref2va,
}

impl ModelPackageId {
    /// Khoá tra trong manifest JSON (`packages.fl2va` / `packages.ref2va`).
    pub fn khoa(self) -> &'static str {
        match self {
            ModelPackageId::Fl2va => "fl2va",
            ModelPackageId::Ref2va => "ref2va",
        }
    }
}

/// State of one pack on disk. `Installed` ONLY with every file present + the right size + a quiet
/// h3 probe — a partial file NEVER counts as installed (a hard rule, `WS-MINIMAX.md` §3.1).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ModelPackageState {
    NotInstalled,
    Partial,
    Verifying,
    Installed,
    Invalid,
}

/// Snapshot of one pack: enough numbers for the UI to draw the model card + progress bar WITHOUT
/// keeping the list of 82 files in React state (heavy file metadata stays in Rust; only a summary
/// goes up).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PackageStatus {
    pub state: ModelPackageState,
    pub total_bytes: u64,
    /// Byte của các file FINAL đã đúng size manifest.
    pub verified_bytes: u64,
    /// Byte đang nằm trong `.downloads/<gói>/…​.part` — dùng lại được khi resume.
    pub partial_bytes: u64,
    pub files_total: usize,
    pub files_done: usize,
}

/// Ảnh chụp cả kho model — trả về từ `minimax_model_status`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub model_root: PathBuf,
    pub fl2va: PackageStatus,
    pub ref2va: PackageStatus,
    pub free_bytes: u64,
    /// Whether the licence of the current pinned revision is accepted — the gate before the first download.
    pub license_accepted: bool,
    pub repo: String,
    pub revision: String,
}

/// Download progress emitted on the `minimax://model-download` event.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub package: Option<ModelPackageId>,
    pub current_file: String,
    pub file_downloaded: u64,
    pub file_total: u64,
    pub package_downloaded: u64,
    pub package_total: u64,
    pub files_done: usize,
    pub files_total: usize,
}

/// Estimate before download — «how much more is needed», not «how big is the pack»: with 20 GB
/// verified + 10 GB of part files, only the missing rest is needed.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadEstimate {
    pub package_total_bytes: u64,
    pub already_present_bytes: u64,
    pub additional_bytes_required: u64,
    pub free_bytes_now: u64,
    pub free_bytes_after: u64,
    /// A warning ONLY (never block silently when the user deliberately overrides).
    pub warning: bool,
}

/// Lỗi có KIỂU cho mọi lệnh model — frontend rẽ nhánh theo `code`, không parse câu chữ.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoiModel {
    /// `LICENSE_ACCEPTANCE_REQUIRED` / `BUSY` / `DISK_FULL` / `INTEGRITY_ERROR` / `BAD_PATH` /
    /// `DOWNLOAD_FAILED` / `NO_ACTIVE_DOWNLOAD` — hằng chữ hoa để log grep được.
    pub code: &'static str,
    pub detail: String,
    /// Official links attached (licence case: model page + licence) — the source must be shown.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub urls: Vec<String>,
}

impl LoiModel {
    pub fn moi(code: &'static str, detail: impl Into<String>) -> Self {
        LoiModel { code, detail: detail.into(), urls: Vec::new() }
    }
}
