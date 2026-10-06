import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TienTrinhMoCoiDialog } from './components/TienTrinhMoCoiDialog';
import { initUiScale } from './lib/uiScale';
import { apMau } from './lib/mauThuongHieu';
import { initCutSettings } from './cut/host';
import { initDownloadSettings } from './download/host';
import { initDropRouter } from './lib/dropRouter';
import { initFlushOnClose } from './lib/flushOnClose';
import { initSuCo } from './lib/telemetryKhoiDong';
import { initLutRoot } from './lib/khoLut';
import { initChipNenModel } from './lib/chipNenModel';
import { initCanhTreo } from './lib/canhTreo';
import { goKhoaAiNgoaiCu } from './lib/storage';
import { useStore } from './store/useStore';
import './index.css';

// Khoá API cũ của thẻ «AI ngoài» (gỡ ở 4.4) — gỡ đúng MỘT khoá ấy, không đọc giá trị (`TAY-A17`).
goKhoaAiNgoaiCu();
// Cỡ giao diện đã lưu áp TRƯỚC lượt vẽ đầu — áp sau là cả app nhảy cỡ ngay trước mắt.
initUiScale();
/* Màu chủ đạo do người dùng chọn — áp TRƯỚC lượt vẽ đầu, nếu không app nháy một nhịp xanh mặc
   định rồi mới đổi màu. `apMau` tự đọc `localStorage`; chưa chọn gì thì nó không ghi biến nào. */
apMau();
// Thiết lập của workspace Cut (thư mục xuất, chế độ cắt…) cũng phục hồi TRƯỚC lượt vẽ đầu, cùng
// lẽ; và từ đây tự lưu mỗi khi đổi. Xem `src/cut/host.ts`.
initCutSettings();
// Và của workspace Download (mức chất lượng, thư mục lưu, công tắc clipboard) — cùng lẽ, cùng
// khuôn. Chỉ localStorage, không đụng native. Xem `src/download/host.ts`.
initDownloadSettings();

// ⌘Q phải đợi ba mạch tự-lưu ghi xong mới được đóng cửa sổ — xem lib/flushOnClose.
void initFlushOnClose();

/* GỐC KHO LUT HỎI VỎ RUST, không đợi engine Python — ở tầng này vì Fast Cut (không dựng engine)
   cũng cần. Không `await`: trả lời muộn thì `LutPanel` tự vẽ lại qua `useSyncExternalStore`. */
void initLutRoot();

/* CHIP VIỆC NỀN CỦA SỔ TẢI MODEL (HM-AI-02) — cắm ở TẦNG NÀY vì lượt tải bắt đầu được từ
   Config Hub của ba workspace và sống lâu hơn cả hub; gương chỉ đọc `modelRegistry`, không hỏi gì. */
initChipNenModel();
/* CANH VIỆC TREO (HM-AI-10) — người nghe DUY NHẤT của kênh `canh-treo`; chỉ gắn cảnh báo
   «có vẻ đứng» lên chip header, không giết gì. Tầng này vì chip là của Header chung. */
initCanhTreo();

/* TELEMETRY LỖI TỰ NGUYỆN — gắn ở tầng này, không trong component: `window.onerror` phải bắt cả
   lỗi ngoài cây React, và «webview vừa sập?» phải hỏi ngay lượt nạp đầu (cây có thể chết lại trước
   khi effect chạy). Không gửi gì ở đây: sổ chỉ nhớ, dải báo trong Header mới hỏi người dùng. */
void initSuCo();
/* ROUTER CÚ THẢ (`lib/dropRouter.ts`) — thả trượt ra ngoài mọi vùng thì tính cho vùng mặc định của
   workspace đang mở: người dùng đang cầm file thì ý định đã rõ, nuốt im mới là sai. */
void initDropRouter(() => {
  const w = useStore.getState().workspace;
  return w === 'cut' ? 'cut-source' : w === 'download' ? 'download' : 'retouch-photos';
});

/* LƯỚI CUỐI KÉO-THẢ — vùng nào không preventDefault thì webview NAVIGATE sang file:// và mất
   phiên. `dragDropEnabled` chỉ có trong bản cài; bản web (dev) vẫn cần lưới này. Gắn ở window:
   bubble chạy sau mọi handler React và sau router ở document, nên không tranh việc với ai. */
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

const host = document.getElementById('root');
if (!host) throw new Error('index.html is missing its #root element');

/* ═══ NGÃ RẼ TỰ KIỂM — `?kichban=<tên>` ═════════════════════════════════════════════════════════
 *
 * Kịch bản đo chạy TRONG app thật (component + store thật, WKWebView của bản cài) — không chép mã
 * app sang trang tĩnh (`public/tu-kiem.html` cố ý không import `src/`). `import()` động: bản
 * thường không tải byte nào của mã đo. Ngã rẽ đứng SAU mọi `init*` để chạy đúng môi trường app.
 *
 * Đường vào: `SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=<tên>` (xem `tukiem.rs`);
 * mỗi tên có người lái ở `scripts/tukiem/`. Không có query thì nhánh này không tồn tại.
 */
const kichBan = new URLSearchParams(window.location.search).get('kichban');
if (kichBan === 'bed') {
  void import('./cut/tukiem/doBed').then((m) => m.chayDoBed());
} else if (kichBan === 'phat') {
  // Phát liên tục qua nhiều nguồn: đồng hồ + độ trễ, jsdom không có.
  void import('./cut/tukiem/doPhat').then((m) => m.chayDoPhat());
} else if (kichBan === 'keotay') {
  // Kéo dải tiếng bằng pointer thật trên `<Timeline>` thật rồi Play.
  void import('./cut/tukiem/doKeoTay').then((m) => m.chayDoKeoTay());
} else if (kichBan === 'khoahang') {
  // Khoá hàng tiếng + lớp phủ: mọi cửa sửa phải từ chối, không bước undo rỗng.
  void import('./cut/tukiem/doKhoaHang').then((m) => m.chayDoKhoaHang());
} else if (kichBan === 'thumb') {
  // Ô ảnh clip trên timeline: đếm pixel ảnh đang bày (blob đã thu hồi · khung gần đen).
  void import('./cut/tukiem/doThumb').then((m) => m.chayDoThumb());
} else if (kichBan === 'wmnen') {
  // Lô xoá watermark chạy nền: chip header, tự ẩn, LaMa nhả RAM — worker Python thật.
  void import('./cut/tukiem/doWmNen').then((m) => m.chayDoWmNen());
} else if (kichBan === 'dltailai') {
  // Download: tải MP3 rồi «Tải lại» thành video với yt-dlp + ffmpeg sidecar thật.
  void import('./tukiem/doTaiLai').then((m) => m.chayDoTaiLai());
} else if (kichBan === 'fc2') {
  // B-roll `drawImage(<video>)`, đường cong theo giờ, hàng ẩn, chuyển cảnh.
  void import('./cut/tukiem/doFc2').then((m) => m.chayDoFc2());
} else if (kichBan === 'xemthukhop') {
  // Xem thử ≡ file ra, cùng ma trận ca với `check:cut:xemthu:khop`.
  void import('./cut/tukiem/doXemThuKhop').then((m) => m.chayDoXemThuKhop());
} else if (kichBan === 'maugoi') {
  // Gói mẫu qua file thật: xuất → dời gốc → nhập hồ sơ mới → khởi động lại → render.
  void import('./cut/tukiem/doMauGoi').then((m) => m.chayDoMauGoi());
} else if (kichBan === 'chuai') {
  // Nút ✦ gợi ý chữ AI trên máy: `llm_sinh`/`llm_huy` → llama-server bản cài.
  void import('./cut/tukiem/doChuAi').then((m) => m.chayDoChuAi());
} else if (kichBan === 'matna') {
  // Mặt nạ clip: pixel lớp phủ 2D ≡ mặt nạ khi cắt thật.
  void import('./cut/tukiem/doMatNa').then((m) => m.chayDoMatNa());
} else if (kichBan === 'hieusuat') {
  // Hiệu suất khung xem Cut: tua/phát/quay lại workspace, đo tới khung trình bằng rVFC.
  void import('./cut/tukiem/doHieuSuat').then((m) => m.chayDoHieuSuat());
} else if (kichBan === 'rthieusuat') {
  // Hiệu suất Retouch: kéo thanh với engine thật, đo tới lúc `afterUrl` đổi.
  void import('./tukiem/doRetouchHieuSuat').then((m) => m.chayDoRetouchHieuSuat());
} else if (kichBan === 'nghiemthufx') {
  // Nghiệm thu làn FX: Ripple, bản cứu, «Sửa» B-roll, font script trong WKWebView.
  void import('./cut/tukiem/doNghiemThuFx').then((m) => m.chayDoNghiemThuFx());
} else if (kichBan === 'mo4k') {
  // Nguồn 4K trong trình phát thật: khung đầu, tua, B-roll 4K, quay lại workspace.
  void import('./cut/tukiem/doMo4k').then((m) => m.chayDoMo4k());
} else if (kichBan === 'tocdo') {
  // Tốc độ clip: phát 2×/0,5× + cắt 2× thật qua `run_cut`.
  void import('./cut/tukiem/doTocDo').then((m) => m.chayDoTocDo());
} else if (kichBan === 'tocdoramp') {
  // Đường tốc độ tuỳ chỉnh: kéo chấm ở toạ độ màn hình thật, undo, nam châm, phát ramp.
  void import('./cut/tukiem/doTocDoRamp').then((m) => m.chayDoTocDoRamp());
} else if (kichBan === 'speedtest') {
  // Đo tốc độ Internet thật qua CSP bản cài; Stop/rời workspace phải gỡ iframe.
  void import('./tukiem/doSpeedtest').then((m) => m.chayDoSpeedtest());
} else if (kichBan === 'mmbocuc') {
  // Bố cục MiniMax + phóng to: toạ độ thật, draft qua tab, ffmpeg sidecar (KHÔNG sinh video).
  void import('./tukiem/doMmBoCuc').then((m) => m.chayDoMmBoCuc());
} else if (kichBan === 'mmgia') {
  // MiniMax không sinh: bridge GIẢ — nháp, cô lập đầu vào, hàng chờ khi bridge chết.
  void import('./tukiem/doMmGia').then((m) => m.chayDoMmGia());
} else if (kichBan === 'nguon') {
  // Trần số nguồn: RSS WebContent, số `<video>` WebKit giữ sống, nhịp vẽ ở 6–48 nguồn.
  void import('./cut/tukiem/doNguon').then((m) => m.chayDoNguon());
} else if (kichBan === 'nhip') {
  // Nhịp vẽ timeline khi cuộn/zoom (jsdom không có nhịp vẽ).
  void import('./cut/tukiem/doNhipThumb').then((m) => m.chayDoNhip());
} else if (kichBan === 'cove') {
  // Cọ tab Thiết kế: thứ tự DOM giữa cây React và canvas Fabric trong bản release.
  void import('./tukiem/doCove').then((m) => m.chayDoCove());
} else if (kichBan === 'gopben') {
  // Gộp / nhập / mở lại app: hai lượt bản cài cùng hồ sơ, `<App>` thật khôi phục phiên.
  void import('./tukiem/doGopBen').then((m) => m.chayDoGopBen());
} else if (kichBan === 'crop') {
  // Cọ trên ảnh đã cắt: toạ độ qua `getBoundingClientRect`, CSS `zoom`, bản release.
  void import('./tukiem/doCrop').then((m) => m.chayDoCrop());
} else if (kichBan === 'nghiemthu') {
  // Nghiệm thu gom: vỏ chung, album lỗi lưu + PDF ICC, huỷ tải, Retouch trên bản cài.
  void import('./tukiem/doNghiemThu').then((m) => m.chayDoNghiemThu());
} else {
  createRoot(host).render(
    <React.StrictMode>
      {/* Boundary ngoài <App>, trong StrictMode: lỗi render là màn lỗi + nút tải lại, không #root trống. */}
      <ErrorBoundary>
        <App />
        {/* Tiến trình mồ côi của lần trước — ngoài <App> để đứng trên mọi workspace; không có gì thì `null`. */}
        <TienTrinhMoCoiDialog />
      </ErrorBoundary>
    </React.StrictMode>,
  );
}
