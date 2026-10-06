/**
 * GATE MODE «PHÓNG TO» — `npm run check:minimax:upscale` (mũi UPSCALE 28/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY CANH MỘT LỜI HỨA DUY NHẤT: «app không được nói dối về việc nó đang làm gì»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mode này phóng to bằng NỘI SUY ẢNH (`scale=…:flags=lanczos` + `unsharp` nhẹ), không phải AI.
 * Có ba cách để lời hứa đó vỡ, và gate soi đúng ba cách ấy:
 *
 *   1. VỠ Ở CHỮ    — UI thôi nói «không phải AI», hoặc dán lại câu «chưa nối engine» đã chết.
 *   2. VỠ Ở SỐ     — hằng trần khổ bên TS trôi khỏi hằng bên Rust, nên UI mời bấm một mức mà
 *                    Rust sẽ từ chối (hoặc tệ hơn: mờ một mức Rust chạy được).
 *   3. VỠ Ở ĐƯỜNG  — ai đó nối mode này vào bridge h3 (`BridgeCmd`/`minimax_generate`), tức
 *                    hứa một đường super-resolution mà engine không có.
 *
 * Bốn tầng dưới đây, chạy offline dưới 1 s (đủ chuẩn nằm trong `check:tatca`):
 *   A · PHÉP THUẦN của `core/upscale.ts` — khổ ra, kẹp trần, làm chẵn, phần trăm.
 *   B · HAI VẾ MỘT SỐ — đọc thẳng hằng trong `phongto.rs` và bắt TS phải khớp.
 *   C · ĐIỂM DANH NGUỒN — chữ trên UI, một cửa IPC, đăng ký lệnh, kênh event, không đụng h3.
 *   D · ĐỐI CHỨNG ÂM — một phép so lệch phải bị bắt (bộ so sánh có răng).
 *   E · `cargo test --lib phongto` CHẠY THẬT — nửa Rust của cùng bộ phép (khổ ra, chọn bộ mã,
 *       đọc ffprobe, dựng đối số). Không có tầng này thì tám phép Rust ấy không nằm dưới cổng
 *       nào cả, và một `#[test]` bị xoá sẽ không ai biết — cùng khuôn `check:dondep`.
 *
 * ⚠ KHÔNG có phép nào ở đây phát biểu về HÌNH DẠNG/pixel — jsdom không chạy layout (§I-bis mục 16).
 *   Phần chạy THẬT (ffmpeg ra file, ffprobe soi khổ/thời lượng/tiếng) nằm ở gate anh em
 *   `check:minimax:upscale-that`, và nó cần sidecar nên tự bỏ qua khi máy chưa có.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildHistoryDoc, parseHistoryDoc } from '../../src/minimax/core/history';
import type { MiniMaxUpscaleItem } from '../../src/minimax/core/types';
import {
  isFactorAvailable,
  lyDoKhongAi,
  MAX_SIDE_H264_PX,
  UPSCALE_AI_MODEL_FILE,
  MAX_SIDE_PX,
  secondsFromMicros,
  UPSCALE_FACTORS,
  upscalePercent,
  upscaleTargetSize,
} from '../../src/minimax/core/upscale';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   A · PHÉP THUẦN — khổ ra, trần, làm chẵn, phần trăm
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nA · PHÉP THUẦN CỦA core/upscale.ts');
{
  check('đúng hai mức phóng, đúng thứ tự 2× rồi 4×', UPSCALE_FACTORS.join(',') === '2,4');

  // Khổ native 16:9 của H3 — ca thường gặp nhất của chính app này.
  const h3 = { width: 1344, height: 768 };
  const x2 = upscaleTargetSize(h3, 2);
  const x4 = upscaleTargetSize(h3, 4);
  check('1344×768 ×2 → 2688×1536', x2?.width === 2688 && x2?.height === 1536);
  check('1344×768 ×4 → 5376×3072 (không bị trần chặn)', x4?.width === 5376 && x4?.height === 3072);

  // 9:16 native — cạnh DỌC mới là cạnh chạm trần trước, dễ quên nhất.
  const doc9 = upscaleTargetSize({ width: 768, height: 1344 }, 4);
  check('768×1344 ×4 → 3072×5376 (trần soi cả cạnh dọc)', doc9?.width === 3072 && doc9?.height === 5376);

  // Vượt trần thì NÓI KHÔNG, không hạ hộ xuống mức nhỏ hơn.
  check('4K ×4 vượt trần → null, KHÔNG tự hạ mức', upscaleTargetSize({ width: 3840, height: 2160 }, 4) === null);
  check('4K ×2 = 7680×4320 vẫn dưới trần', upscaleTargetSize({ width: 3840, height: 2160 }, 2) !== null);
  check(`cạnh chạm đúng trần ${MAX_SIDE_PX} vẫn nhận`, upscaleTargetSize({ width: MAX_SIDE_PX / 2, height: 100 }, 2) !== null);
  check('vượt trần 2 px là từ chối', upscaleTargetSize({ width: MAX_SIDE_PX / 2 + 1, height: 100 }, 2) === null);

  // Cạnh lẻ phải HẠ xuống chẵn (yuv420p lấy mẫu màu 2×2) — gương của `& !1` bên Rust.
  const le = upscaleTargetSize({ width: 721, height: 481 }, 2);
  check('cạnh lẻ ×2 hạ xuống chẵn (1442×962)', le?.width === 1442 && le?.height === 962);
  check('mọi khổ ra đều chẵn', [le, x2, x4, doc9].every((k) => k === null || (k.width % 2 === 0 && k.height % 2 === 0)));

  // Đầu vào rác không được panic và không được ra số.
  check('khổ 0 → null', upscaleTargetSize({ width: 0, height: 768 }, 2) === null);
  check('khổ NaN → null', upscaleTargetSize({ width: Number.NaN, height: 768 }, 2) === null);
  check('chưa chọn nguồn (null) → không có khổ ra', upscaleTargetSize(null, 2) === null);

  // CHƯA ĐO ĐƯỢC thì KHÔNG mờ nút — mờ vì chưa biết là nói dối theo chiều ngược lại.
  check('chưa biết khổ nguồn → mọi mức vẫn bật', isFactorAvailable(null, 2) && isFactorAvailable(null, 4));
  check('biết khổ rồi thì mức vượt trần mới mờ', isFactorAvailable({ width: 3840, height: 2160 }, 2) && !isFactorAvailable({ width: 3840, height: 2160 }, 4));

  // Phần trăm: `null` là câu trả lời THẬT khi không đo được thời lượng (thanh không xác định).
  check('không biết thời lượng → phần trăm null, KHÔNG chia cho 0', upscalePercent(1_000_000, 0) === null);
  check('nửa chặng → 50%', upscalePercent(1_000_000, 2_000_000) === 50);
  check('quá đích vẫn kẹp ở 100%', upscalePercent(9_000_000, 2_000_000) === 100);
  check('micro-giây → giây làm tròn 2 chữ số', secondsFromMicros(6_208_000) === 6.21);
  check('thời lượng 0 → 0 giây (không NaN)', secondsFromMicros(0) === 0);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   B · HAI VẾ MỘT SỐ — hằng TS phải bằng hằng Rust
   ══════════════════════════════════════════════════════════════════════════════════════════
   Trần khổ là số ĐO trên chính ffmpeg đóng kèm (h264 chết ở 4224×2304, hevc chạy tới 8192).
   Rust là nơi TỪ CHỐI thật; TS chỉ để tắt nút trước. Hai bản của một con số là hai bản sẽ lệch,
   và lúc lệch thì UI mời bấm một mức mà Rust sẽ ném lỗi vào mặt người dùng. */
console.log('\nB · HAI VẾ MỘT SỐ (core/upscale.ts ↔ minimax/phongto.rs)');
{
  const rsDayDu = doc('src-tauri', 'src', 'minimax', 'phongto.rs');
  // Cắt khối `#[cfg(test)]`: chính các test trong đó nhắc tên `libx264` để KHẲNG ĐỊNH nó vắng
  // mặt, và một phép grep ngây thơ trên cả file sẽ đọc lời phủ định thành lời khẳng định.
  const rs = rsDayDu.split('#[cfg(test)]')[0];
  const hang = (ten: string): number | null => {
    const m = rs.match(new RegExp(`pub const ${ten}: u32 = (\\d+);`));
    return m ? Number(m[1]) : null;
  };
  const tranRust = hang('TRAN_MOI_CANH');
  const tranH264Rust = hang('TRAN_MOI_CANH_H264');
  check('đọc được TRAN_MOI_CANH trong phongto.rs', tranRust !== null);
  check('đọc được TRAN_MOI_CANH_H264 trong phongto.rs', tranH264Rust !== null);
  check(`MAX_SIDE_PX (${MAX_SIDE_PX}) khớp TRAN_MOI_CANH (${tranRust})`, MAX_SIDE_PX === tranRust);
  check(`MAX_SIDE_H264_PX (${MAX_SIDE_H264_PX}) khớp TRAN_MOI_CANH_H264 (${tranH264Rust})`, MAX_SIDE_H264_PX === tranH264Rust);

  const mucRust = rs.match(/pub const MUC_PHONG_HOP_LE: \[u32; 2\] = \[(\d+), (\d+)\];/);
  check('đọc được MUC_PHONG_HOP_LE trong phongto.rs', mucRust !== null);
  check(
    'hai mức phóng khớp hai vế',
    mucRust !== null && UPSCALE_FACTORS.join(',') === `${mucRust[1]},${mucRust[2]}`,
  );

  // Bộ mã hình phải là VideoToolbox — bản ffmpeg đóng kèm LGPL cũ KHÔNG có libx264 (bản GPL v3 từ 31/08 thì có).
  // Soi CHUỖI LITERAL `"libx264"` chứ không soi chữ trần: chính chú thích trong file nhắc tên
  // đó để giải thích vì sao nó vắng mặt, và grep chữ trần sẽ đọc lời phủ định thành khẳng định.
  check(
    'Rust chỉ dùng bộ mã VideoToolbox (không một literal libx264 nào)',
    rs.includes('"h264_videotoolbox"') && rs.includes('"hevc_videotoolbox"') && !rs.includes('"libx264"'),
  );
  // HEVC không mang `hvc1` là file đúng mà QuickTime/WKWebView không mở nổi.
  check('nhánh hevc luôn kèm tag hvc1', rs.includes('"hvc1"'));
  // Chuỗi lọc là lời hứa «nội suy, không dựng thêm chi tiết» viết bằng cờ.
  check('chuỗi lọc là lanczos + unsharp nhẹ', rs.includes('flags=lanczos,unsharp=5:5:0.35:5:5:0.0'));
  // `-n`: đường ra do Rust bốc và bảo đảm chưa tồn tại; một `-y` lọt vào là cửa ghi đè file cũ.
  check('KHÔNG BAO GIỜ đè file có sẵn (-n, không -y)', rs.includes('"-n".into()') && !rs.includes('"-y".into()'));
  // Tiến độ thật đọc từ dòng `time=` — mà dòng đó chỉ có khi bật `-stats`.
  check('có -stats (không có nó thì tiến độ đứng im cả lượt)', rs.includes('"-stats".into()'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   C · ĐIỂM DANH NGUỒN — chữ, đường dây, và cái KHÔNG được đụng
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nC · ĐIỂM DANH NGUỒN');
{
  const panel = doc('src', 'minimax', 'components', 'UpscalePanel.tsx');
  const stage = doc('src', 'minimax', 'components', 'UpscaleStage.tsx');
  const host = doc('src', 'minimax', 'host.ts');
  const lib = doc('src-tauri', 'src', 'lib.rs');
  const i18n = doc('src', 'lib', 'i18n.ts');
  const svc = doc('src', 'minimax', 'services', 'upscaleService.ts');
  const controls = doc('src', 'minimax', 'components', 'GenerateControls.tsx');

  /* — 1 · CHỮ: UI phải nói thẳng đây không phải AI, và câu «chưa nối engine» phải CHẾT HẲN — */
  const cauThat = 'It is not AI — no new detail is invented.';
  check('UpscalePanel nói thẳng «không phải AI»', panel.includes(cauThat));
  check('câu đó có bản VI trong từ điển', i18n.includes('KHÔNG phải AI — không có chi tiết mới nào được dựng thêm.'));
  const cauChet = 'Upscale is not connected to the engine yet';
  check('câu «chưa nối engine» đã biến khỏi UI', !panel.includes(cauChet) && !controls.includes(cauChet));
  check('câu «chưa nối engine» đã biến khỏi từ điển (không để lại chờ ai dán lại)', !i18n.includes(cauChet));
  check('câu «Upscale has no engine behind it yet» cũng chết hẳn', !i18n.includes('Upscale has no engine behind it yet'));
  check('tooltip tab Upscale nói đúng bản chất', doc('src', 'minimax', 'components', 'ModeTabs.tsx').includes('image scaling, not AI'));

  /* — 2 · ĐƯỜNG DÂY: một cửa IPC, ba lệnh đăng ký, một kênh event hai vế — */
  for (const lenh of ['minimax_upscale_probe', 'minimax_upscale_start', 'minimax_upscale_cancel']) {
    check(`host.ts gọi ${lenh}`, host.includes(`'${lenh}'`));
    check(`lib.rs đăng ký ${lenh} trong generate_handler!`, lib.includes(`phongto::${lenh}`));
  }
  check('kênh event khai đúng một chuỗi ở TS', host.includes("UPSCALE_EVENT = 'minimax://upscale'"));
  check('kênh event khai đúng một chuỗi ở Rust', doc('src-tauri', 'src', 'minimax', 'phongto.rs').includes('"minimax://upscale"'));
  check('service là người DUY NHẤT ngoài host gọi lệnh phóng to', !panel.includes('invoke(') && !stage.includes('invoke(') && !svc.includes("invoke("));

  /* — 3 · KHÔNG ĐỤNG H3: mode này không được có một chữ nào dính bridge/generate — */
  const rs = doc('src-tauri', 'src', 'minimax', 'phongto.rs');
  check('phongto.rs không gọi bridge', !rs.includes('BridgeCmd') && !rs.includes('bridge.request'));
  check('phongto.rs không đụng kho model', !rs.includes('kham_goi') && !rs.includes('ModelPackageId'));
  check('service phóng to không gọi startGenerate', !svc.includes('startGenerate'));

  /* — 4 · KHÔNG GIẢ VỜ CHẠY ngoài vỏ Tauri: một lượt giả sẽ đẻ ra bản ghi Thư viện trỏ vào
       một file không tồn tại, tức app tự sinh ra thẻ «File not found». — */
  check('startUpscale đứng yên ngoài vỏ Tauri', /if \(!host\.isTauri\(\)\) return;.*\n.*\n.*try \{/s.test(svc) && svc.includes('KHÔNG có máy trạng thái giả'));

  /* — 5 · SỔ RIÊNG: bản ghi phóng to KHÔNG được nhét vào history của lượt sinh — */
  const types = doc('src', 'minimax', 'core', 'types.ts');
  check('có kiểu riêng MiniMaxUpscaleItem', types.includes('interface MiniMaxUpscaleItem'));
  check('MiniMaxHistoryItem KHÔNG mọc thêm factor/sourceName', !/interface MiniMaxHistoryItem[\s\S]*?\n}/.exec(types)?.[0].includes('factor'));
  check('thẻ Library biết mình thuộc loại nào', types.includes('kind: MiniMaxOutputKind'));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   F · BỘ PHÓNG AI (HM-AI-30, 24/09) — lựa chọn THỨ HAI, không được làm vỡ lời hứa của đường cũ
   ══════════════════════════════════════════════════════════════════════════════════════════
   Ba cách vỡ mới: (1) nhãn — bản AI mang câu «không phải AI» hoặc ngược lại; (2) rơi ngầm — bấm AI
   mà Rust lặng lẽ chạy Lanczos; (3) một tên file model trôi giữa bốn tầng (Rust · TS lõi · TS kho ·
   Python) — màn hình báo «có model» mà engine tìm file khác. */
console.log('\nF · BỘ PHÓNG AI');
{
  const rs = doc('src-tauri', 'src', 'minimax', 'phongto.rs');
  const rsAi = doc('src-tauri', 'src', 'minimax', 'phongto_ai.rs');
  const esr = doc('src-tauri', 'src', 'esrgan.rs');
  const py = readFileSync(join(APP, '..', 'engine', 'retouch', 'phong_to_video.py'), 'utf8');
  const khoTs = doc('src', 'lib', 'esrgan', 'model.ts');
  const panel = doc('src', 'minimax', 'components', 'UpscalePanel.tsx');
  const lib = doc('src', 'minimax', 'components', 'LibraryPanel.tsx');
  const host = doc('src', 'minimax', 'host.ts');
  const libRs = doc('src-tauri', 'src', 'lib.rs');

  /* — 1 · MỘT TÊN FILE, BỐN TẦNG — */
  const ten = UPSCALE_AI_MODEL_FILE;
  check(`esrgan.rs khai TEN_MODEL_VIDEO = "${ten}"`, esr.includes(`pub const TEN_MODEL_VIDEO: &str = "${ten}";`));
  check('esrgan.rs có dòng danh sách trắng cho file đó (kho_model tải + kiểm SHA)', esr.includes(`ten: "${ten}"`));
  check('lib/esrgan/model.ts khai cùng tên', khoTs.includes(`TEN_MODEL_VIDEO = '${ten}'`));
  check('engine Python khai cùng tên', py.includes(`TEN_FILE_VIDEO = "${ten}"`));

  /* — 2 · KHÔNG RƠI NGẦM: vắng `engine` = Lanczos; xin AI mà thiếu gì thì TỪ CHỐI có mã — */
  check('AskPhongTo.engine có #[serde(default)] (lời gọi cũ = Lanczos)', /#\[serde\(default\)\]\s*pub engine: BoPhong/.test(rs));
  check('BoPhong mặc định là Lanczos', /#\[default\]\s*Lanczos/.test(rs));
  check('thiếu model ⇒ AI_MODEL_MISSING (không chạy Lanczos thay)', rs.includes('"AI_MODEL_MISSING"') && rs.includes('"AI_ENGINE_MISSING"'));
  check('phongto rẽ nhánh MỘT chỗ, cùng ba closure', rs.includes('None => crate::cut::spawn_and_track(&args, tien_do, dang_ky, lay_lai)') && rs.includes('Some(viec) => super::phongto_ai::chay(viec, tien_do, dang_ky, lay_lai)'));
  check('huỷ giết CẢ NHÓM (Python + hai ffmpeg cháu)', rs.includes('crate::lenh::dung_nhom(&mut child, std::time::Duration::ZERO)') && rsAi.includes('crate::lenh::lenh_nhom('));
  check('AI ghi file TẠM rồi mới đổi tên', rsAi.includes('.dangghi') && rsAi.includes('std::fs::rename(&viec.tam, &viec.ra)'));
  check('host.ts gọi minimax_upscale_ai_san_sang', host.includes("'minimax_upscale_ai_san_sang'"));
  check('lib.rs đăng ký minimax_upscale_ai_san_sang', libRs.includes('phongto_ai::minimax_upscale_ai_san_sang'));

  /* — 3 · NHÃN THẬT: câu Lanczos còn nguyên, câu AI nói trước giá của nó, thẻ Library phân biệt — */
  check('panel còn câu «không phải AI» cho Lanczos', panel.includes('It is not AI — no new detail is invented.'));
  check('panel nói trước AI có thể nhấp nháy và chậm', panel.includes('fine texture can flicker between frames') && panel.includes('much slower than Lanczos'));
  check('nút Lanczos tự mang chữ «not AI»', panel.includes("t('Lanczos — not AI')"));
  check('thẻ Library: AI nói AI, còn lại nói «not AI»', lib.includes("item.engine === 'ai'") && lib.includes('Enlarged with AI (Real-ESRGAN compact).') && lib.includes('Enlarged with an image algorithm — not AI.'));

  /* — 4 · LÝ DO MỜ theo thứ tự sửa — */
  check('ngoài bản cài ⇒ desktop', lyDoKhongAi(true, true, false) === 'desktop');
  check('đang hỏi ⇒ checking', lyDoKhongAi(null, true, true) === 'checking' && lyDoKhongAi(true, null, true) === 'checking');
  check('thiếu engine đứng TRƯỚC thiếu model', lyDoKhongAi(false, false, true) === 'engine');
  check('chỉ thiếu model ⇒ model', lyDoKhongAi(false, true, true) === 'model');
  check('đủ ⇒ bấm được', lyDoKhongAi(true, true, true) === null);

  /* — 5 · SỔ LỊCH SỬ: chỉ chữ `ai` đúng từng ký tự mới là AI — */
  // Qua ĐÚNG cặp ghi/đọc của app (`buildHistoryDoc` → `parseHistoryDoc`), trường lạ ép kiểu tay.
  const ghi = (engine: unknown) => buildHistoryDoc([], [{
    id: 'u', createdAt: '2026-09-24T00:00:00Z', outputPath: '/x.mp4', sourceName: 'a.mp4', factor: 2,
    width: 20, height: 10, sourceWidth: 10, sourceHeight: 5, seconds: 1,
    ...(engine === undefined ? {} : { engine }),
  } as MiniMaxUpscaleItem]);
  const eng = (e: unknown) => {
    try {
      return parseHistoryDoc(ghi(e)).upscales[0]?.engine;
    } catch (err) {
      return `ném: ${String(err)}`;
    }
  };
  check('bản ghi cũ (không có engine) ⇒ vắng (UI đọc = Lanczos), round-trip không đổi', eng(undefined) === undefined, String(eng(undefined)));
  check('engine "ai" ⇒ ai · "lanczos" ⇒ lanczos', eng('ai') === 'ai' && eng('lanczos') === 'lanczos', `${eng('ai')} ${eng('lanczos')}`);
  check('engine lạ ("AI", 1) ⇒ vắng — không tự phong AI', eng('AI') === undefined && eng(1) === undefined);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   D · ĐỐI CHỨNG ÂM — bộ so sánh phải có răng
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nD · ĐỐI CHỨNG ÂM');
{
  // Một phép so SAI phải rơi vào `hong`. Không có bước này thì cả gate có thể đang in dấu ✓
  // cho một hàm `check` bị hỏng, và đó là gate tệ hơn không có gate.
  const truocDo = hong.length;
  check('Một phép so lệch phải bị bắt', upscaleTargetSize({ width: 1344, height: 768 }, 2)?.width === 999);
  const batDuoc = hong.length === truocDo + 1;
  if (batDuoc) hong.pop();
  dem -= 1;
  check('bộ so sánh CÓ RĂNG (phép sai vừa rồi đã bị bắt và gỡ khỏi sổ)', batDuoc);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   E · NỬA RUST CỦA CÙNG BỘ PHÉP — chạy thật, không chỉ soi chữ
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nE · cargo test --lib phongto (chạy thật)');
{
  const rsDayDu = doc('src-tauri', 'src', 'minimax', 'phongto.rs');
  // Điểm danh theo TÊN — xoá/đổi tên/quên `#[test]` đều bị bắt ở đây, trước cả khi cargo chạy.
  const PHEP_RUST = [
    'kho_ra_kep_tran_va_lam_chan',
    'bo_ma_doi_theo_kho_va_hevc_luon_co_tag',
    'doc_anh_chup_lay_dung_luong_hinh',
    'doc_anh_chup_bo_qua_anh_bia',
    'doc_anh_chup_video_cam_va_khong_co_hinh',
    'xu_tieng_chon_dung_nhanh',
    'doi_so_dung_khuon',
    // Phép CHẠY THẬT: bộ đối số sản xuất đi qua đúng `cut::spawn_and_track` rồi được
    // `probe_source_blocking` đọc lại — mắt xích duy nhất chứng minh bản mirror JS của
    // `check:minimax:upscale-that` không trôi khỏi bản Rust.
    'phong_to_chay_that_ra_dung_kho_va_giu_tieng',
  ];
  for (const ten of PHEP_RUST) {
    check(`phép Rust «${ten}» còn là #[test]`, new RegExp(`\\[test\\][\\s\\S]{0,40}fn ${ten}\\(`).test(rsDayDu));
  }
  // HM-AI-30: nhánh AI — `cargo test --lib phongto` gom cả module `phongto_ai` (lọc theo chuỗi con).
  const rsAiDayDu = doc('src-tauri', 'src', 'minimax', 'phongto_ai.rs');
  const PHEP_RUST_AI = [
    'doc_nhip_va_ma_tran_tu_ffprobe',
    'doi_so_ma_giu_hop_dong_file_ra',
    'doi_so_giai_ra_rgb24_dung_khung',
    'doi_so_khop_fixture_cua_bo_kiem_python',
    'duong_tam_an_va_canh_duong_that',
    'dong_tien_do_va_dong_cuoi',
    'huy_giet_ca_chau_va_xoa_file_tam',
  ];
  for (const ten of PHEP_RUST_AI) {
    check(`phép Rust AI «${ten}» còn là #[test]`, new RegExp(`\\[test\\][\\s\\S]{0,40}fn ${ten}\\(`).test(rsAiDayDu));
  }
  check('phongto_ai.rs không có #[ignore]', !rsAiDayDu.includes('#[ignore]'));
  PHEP_RUST.push(...PHEP_RUST_AI);
  check('phongto.rs không có #[ignore] (phép thử bị tắt tiếng)', !rsDayDu.includes('#[ignore]'));

  const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };
  const r = spawnSync('cargo', ['test', '--lib', 'phongto'], {
    cwd: join(APP, 'src-tauri'),
    env,
    encoding: 'utf8',
    timeout: 10 * 60 * 1000,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
  if (r.error) {
    // Máy không có cargo → ĐỎ RÕ LỜI, không miễn im lặng (cùng luật check:dondep): gate của một
    // đường ống có nửa Rust mà bỏ qua nửa đó thì nó đang canh một nửa sự thật.
    check(`chạy được cargo (${r.error.message})`, false);
  } else if (ket === null) {
    check(`cargo test in dòng kết quả — log cuối:\n${out.split('\n').slice(-8).join('\n')}`, false);
  } else {
    const dat = Number(ket[2]);
    const truot = Number(ket[3]);
    check(`cargo test --lib phongto XANH (${dat} đạt, ${truot} trượt)`, ket[1] === 'ok' && truot === 0);
    check(`cargo chạy đủ ${PHEP_RUST.length} phép (không có phép câm) — chạy ${dat}`, dat >= PHEP_RUST.length);
  }
}

console.log(`\n${hong.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${dem - hong.length}/${dem} phép thử\n`);
if (hong.length > 0) {
  for (const d of hong) console.error(`  ✗ ${d}`);
  process.exit(1);
}
console.log('PASS MINIMAX_UPSCALE_IS_NOT_AI');
console.log('PASS MINIMAX_UPSCALE_CAPS_MIRRORED');
