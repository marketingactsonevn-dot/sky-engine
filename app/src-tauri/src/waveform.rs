//! Bounded, streaming timeline peaks. No full-file bytes/PCM or temporary WAV in WebView.
use std::io::{BufReader, Read};
use std::process::Stdio;
use serde::Serialize;
use tauri::State;
use crate::cut::{find_binary, Running};

const SAMPLE_RATE: usize = 24_000;
const BASE_SAMPLES: usize = 24; // exact 1 ms boundaries, unlike fractional 22050/1000 bins
const MAX_BINS: usize = 1_048_576; // <= 8 MiB extrema, independent of source duration

#[derive(Serialize, Debug)]
pub struct Peaks { pub min: Vec<f32>, pub max: Vec<f32>, pub hz: f64 }

fn read_peaks(reader: impl Read, max_bins: usize, channels: usize) -> Result<Peaks, String> {
    let mut reader = BufReader::with_capacity(64 * 1024, reader);
    let mut out = Peaks { min: Vec::new(), max: Vec::new(), hz: 1000.0 };
    let mut bin_samples = BASE_SAMPLES * channels;
    let mut count = 0;
    let (mut low, mut high) = (f32::INFINITY, f32::NEG_INFINITY);
    let mut bytes = [0u8; 4];
    loop {
        // read_exact distinguishes clean EOF from malformed/truncated PCM.
        match reader.read(&mut bytes[..1]) {
            Ok(0) => break,
            Ok(_) => reader.read_exact(&mut bytes[1..]).map_err(|e| format!("Incomplete waveform PCM: {e}"))?,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(format!("Could not read waveform: {e}")),
        }
        let sample = f32::from_le_bytes(bytes);
        let sample = if sample.is_finite() { sample } else { 0.0 };
        low = low.min(sample); high = high.max(sample); count += 1;
        if count == bin_samples {
            out.min.push(low); out.max.push(high);
            count = 0; low = f32::INFINITY; high = f32::NEG_INFINITY;
            if out.min.len() == max_bins {
                for i in 0..max_bins / 2 {
                    out.min[i] = out.min[2*i].min(out.min[2*i+1]);
                    out.max[i] = out.max[2*i].max(out.max[2*i+1]);
                }
                out.min.truncate(max_bins / 2); out.max.truncate(max_bins / 2);
                bin_samples *= 2; out.hz = (SAMPLE_RATE * channels) as f64 / bin_samples as f64;
            }
        }
    }
    if count % channels != 0 { return Err("Incomplete waveform audio frame".into()); }
    if count > 0 { out.min.push(low); out.max.push(high); }
    Ok(out)
}

#[tauri::command]
pub async fn extract_waveform(running: State<'_, Running>, path: String, task_id: String) -> Result<Peaks, String> {
    if !std::path::Path::new(&path).is_file() { return Err("Waveform source is not a file".into()); }
    let running = running.nhan_ban();
    tauri::async_runtime::spawn_blocking(move || extract(&running, &path, &task_id))
        .await.map_err(|e| format!("Waveform worker failed: {e}"))?
}

fn extract(running: &Running, path: &str, task_id: &str) -> Result<Peaks, String> {
    // Chặn huỷ sớm (R08): mỗi lượt sóng mang task_id duy nhất, nên kiểm bia mộ trước và sau probe
    // để không spawn ffmpeg khi người dựng đóng dự án/huỷ ngay lúc probe đang chạy.
    running.mo_chang(task_id, true, None)?;
    let ffmpeg = find_binary("ffmpeg").ok_or("FFmpeg is not available")?;
    let probe: serde_json::Value = serde_json::from_str(&crate::cut::probe_source_blocking(path.to_owned())?)
        .map_err(|e| format!("Could not read waveform channel count: {e}"))?;
    running.mo_chang(task_id, true, None)?;
    let channels = probe["streams"].as_array().and_then(|streams| streams.iter()
        .find(|s| s["codec_type"].as_str() == Some("audio")))
        .and_then(|s| s["channels"].as_u64()).filter(|n| (1..=64).contains(n))
        .ok_or("Waveform source has no supported audio channels")? as usize;
    // Nhóm riêng (HM-KT-01 mũi 3): mọi con của sổ `cut::Running` đứng đầu nhóm — cửa dừng
    // chung `cut::giet` (Huỷ · thoát app) với tới cả nhóm.
    let mut child = crate::lenh::lenh_nhom(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-threads", "1", "-i", path,
            "-map", "0:a:0", "-vn", "-ar", "24000", "-f", "f32le", "pipe:1"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|e| format!("Could not start waveform extraction: {e}"))?;
    let stdout = child.stdout.take().ok_or("No waveform output pipe")?;
    running.dang_ky(task_id, child)?;
    // Preserve extrema of every original channel; mono downmix can cancel opposite-phase stereo.
    let peaks = read_peaks(stdout, MAX_BINS, channels);
    let mut child = running.thu_hoi(task_id)?;
    if peaks.is_err() { crate::cut::giet(&mut child); }
    let status = child.wait().map_err(|e| format!("Waveform process failed: {e}"))?;
    if !status.success() { return Err("FFmpeg could not decode this audio track".into()); }
    peaks
}

#[cfg(test)]
mod tests {
    use super::*;
    fn bytes(samples: &[f32]) -> Vec<u8> { samples.iter().flat_map(|v| v.to_le_bytes()).collect() }
    #[test]
    fn signed_edges_partial_bin_and_adaptive_tail() {
        let mut input = vec![0.0f32; BASE_SAMPLES * 43 + 3];
        input[0] = -0.75; input[BASE_SAMPLES - 1] = 0.2;
        input[BASE_SAMPLES * 20] = 0.9; *input.last_mut().unwrap() = -0.4;
        let peaks = read_peaks(&bytes(&input)[..], 8, 1).unwrap();
        assert!(peaks.min.len() <= 8);
        let samples_per_bin = (SAMPLE_RATE as f64 / peaks.hz) as usize;
        for (i, chunk) in input.chunks(samples_per_bin).enumerate() {
            assert_eq!(peaks.min[i], chunk.iter().copied().fold(f32::INFINITY, f32::min));
            assert_eq!(peaks.max[i], chunk.iter().copied().fold(f32::NEG_INFINITY, f32::max));
        }
        assert_eq!(*peaks.min.last().unwrap(), -0.4);
        assert_ne!(-peaks.min[0], peaks.max[0]); // old mirrored magnitude fails
    }
    #[test]
    fn opposite_phase_stereo_keeps_transients_and_time_scale() {
        let samples: Vec<f32> = (0..BASE_SAMPLES * 5).flat_map(|_| [0.75, -0.75]).collect();
        let peaks = read_peaks(&bytes(&samples)[..], 8, 2).unwrap();
        assert_eq!(peaks.hz, 1000.0);
        assert_eq!(peaks.min.len(), 5);
        assert!(peaks.min.iter().all(|v| *v == -0.75));
        assert!(peaks.max.iter().all(|v| *v == 0.75));
    }
    #[test]
    fn malformed_pcm_is_not_successful_silence() {
        assert!(read_peaks(&[0, 1, 2][..], 8, 1).is_err());
    }
    #[test]
    fn decode_real_wav_without_full_pcm_or_temp_file() {
        if find_binary("ffmpeg").is_none() { return; }
        let dir = std::env::temp_dir().join(format!("sky-waveform-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("asymmetric.wav");
        let samples: Vec<i16> = (0..2400).map(|i| if i % 24 == 0 { -24576 } else { 4096 }).collect();
        let size = samples.len() as u32 * 2;
        let mut wav = Vec::new();
        wav.extend(b"RIFF"); wav.extend((36 + size).to_le_bytes()); wav.extend(b"WAVEfmt ");
        wav.extend(16u32.to_le_bytes()); wav.extend(1u16.to_le_bytes()); wav.extend(1u16.to_le_bytes());
        wav.extend(24000u32.to_le_bytes()); wav.extend(48000u32.to_le_bytes());
        wav.extend(2u16.to_le_bytes()); wav.extend(16u16.to_le_bytes()); wav.extend(b"data"); wav.extend(size.to_le_bytes());
        for s in samples { wav.extend(s.to_le_bytes()); }
        std::fs::write(&path, wav).unwrap();
        let running = Running::default();
        let peaks = extract(&running, path.to_str().unwrap(), "waveform-test").unwrap();
        assert_eq!(peaks.min.len(), 100); assert_eq!(peaks.hz, 1000.0);
        assert!(peaks.min.iter().all(|v| (*v + 0.75).abs() < 1e-6));
        assert!(peaks.max.iter().all(|v| (*v - 0.125).abs() < 1e-6));
        assert!(!running.is_busy());
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    #[ignore = "explicit long-file acceptance; decodes 30 minutes of real FLAC"]
    fn long_file_keeps_final_transient_with_bounded_peaks() {
        let ffmpeg = find_binary("ffmpeg").expect("FFmpeg required for long-file acceptance");
        let dir = std::env::temp_dir().join(format!("sky-waveform-long-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("long.flac");
        let status = crate::lenh::lenh(ffmpeg).args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y",
            "-f", "lavfi", "-i", "aevalsrc=if(gt(t\\,1801)\\,-0.5\\,0):s=24000:d=1801.004",
            "-threads", "1", path.to_str().unwrap()]).status().unwrap();
        assert!(status.success());
        let running = Running::default();
        let peaks = extract(&running, path.to_str().unwrap(), "waveform-long-test").unwrap();
        assert!(peaks.hz < 1000.0);
        assert!(peaks.min.len() <= MAX_BINS);
        assert!(peaks.min.len() as f64 / peaks.hz > 1801.0);
        assert!(*peaks.min.last().unwrap() < -0.49);
        assert_eq!(peaks.max[0], 0.0);
        assert!(!running.is_busy());
        println!("long waveform: {:.3}s, {} bins at {} Hz, {} bytes extrema; tail {}",
            peaks.min.len() as f64 / peaks.hz, peaks.min.len(), peaks.hz,
            (peaks.min.len() + peaks.max.len()) * 4, peaks.min.last().unwrap());
        std::fs::remove_dir_all(dir).unwrap();
    }

}
