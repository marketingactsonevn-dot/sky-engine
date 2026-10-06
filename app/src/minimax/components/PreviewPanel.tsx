/**
 * SÂN KHẤU PREVIEW CỦA MINIMAX — tấm lớn nhất màn hình, từ 28/08 là VÙNG TRUNG TÂM của workspace
 * (cột Create đã dời sang phải — «điểm 8»).
 *
 * ĐIỂM 6 CỦA ĐẠI CA — KHUNG XEM GIỮ ĐÚNG TỈ LỆ ĐÃ CHỌN VÀ KHÔNG NHẢY:
 * Trước bản này, sân khấu là một hộp co theo nội dung: màn rỗng cao một kiểu, lúc chạy có ảnh
 * mốc cao kiểu khác, xong việc lại cao kiểu thứ ba. Mỗi lần đổi trạng thái là cả cột nhấp nháy.
 * Giờ nó là KHUNG CỐ ĐỊNH TỈ LỆ, đúng thủ pháp của một player chuyên nghiệp:
 *
 *   · một khung duy nhất mang `aspect-ratio` = ĐÚNG kích thước native của tỉ lệ đang chọn;
 *   · sáu trạng thái vẽ BÊN TRONG khung đó, không cái nào được đổi kích thước nó;
 *   · phần thừa của thân là letterbox — nền `bg-sunken` của khung, không phải khoảng trắng;
 *   · hàng hành động nằm NGOÀI khung và cao CỐ ĐỊNH (`h-control-lg`), nên đổi trạng thái không
 *     đẩy khung lên xuống. Đây là nửa còn lại của lời hứa «khung không nhảy»: nếu hàng dưới
 *     cao thấp thất thường thì khung vẫn phải co theo dù nó có aspect-ratio.
 *
 * VÌ SAO LẤY KÍCH THƯỚC NATIVE CHỨ KHÔNG LẤY CON SỐ TRÊN NHÃN: nhãn «16:9» là Ý ĐỒ BỐ CỤC,
 * output thật là 1344×768 (presets.ts giải thích vì sao — ràng buộc bội-32 của engine). Khung
 * xem phải là hình dạng của FILE SẼ RA, không phải của cái nhãn; lệch 1,6% thì mắt không thấy,
 * còn một khung nói dối thì người dùng phát hiện lúc mở file trong Finder. Store giữ `aspect`
 * (mũi INPUT sở hữu — ở đây chỉ ĐỌC), `ASPECT_SIZES` dịch sang cặp số.
 *
 * SÁU TRẠNG THÁI, mỗi trạng thái vẫn là MỘT nhánh render tường minh:
 * Empty (có lời chỉ đường — luật UX-01) · Generating (progress + CÂU NGƯỜI + đồng hồ + Cancel;
 * từ 28/08 giữa khung không còn một chữ nào của đường ống engine — xem khối «VẤN ĐỀ 7» dưới) · Preview frame
 * (ảnh mốc giữa chừng) · Completed (video thật + hàng hành động) · Error (câu tiếng người, mã thô
 * trong tooltip) · Cancelled (nói rõ output dở đã bị dọn).
 *
 * COMPLETED GIỜ PHÁT ĐƯỢC: trong vỏ Tauri, đường đĩa → `asset://` qua `toFileSrc` (cùng đường
 * LibraryPanel dùng) và `<video controls>` của WebView làm player — không thêm thư viện nào.
 * Ngoài vỏ (bản web/gate) giữ icon + chữ, không có `<video>` gãy src.
 *
 * LUẬT SELECTOR: một trường một selector, trả nguyên thuỷ.
 */
import React from 'react';
import { AlertTriangle, Clapperboard, FolderOpen, ImagePlay, Play, RotateCcw, Scissors, SquareStop } from 'lucide-react';
import { Button, Card, Chip, IconButton, InfoDot, ProgressBar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { ASPECT_SIZES } from '../core/presets';
import { dongHo, useDongHoLuot } from '../hooks/useDongHoLuot';
import { isTauri, toFileSrc } from '../host';
import { moVideoTrongFastCut } from '../hostShell';
import { cancelRun, openOutput } from '../services/generateService';
import { tiepCanh } from '../services/tiepCanh';
import { tabHasEngine, useStore } from '../store/useStore';
import { UpscaleStage } from './UpscaleStage';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VẤN ĐỀ 7 CỦA ĐẠI CA (28/08, mũi MM-UI): GIỮA KHUNG XEM ĐANG IN TIẾNG LÒNG CỦA ENGINE
   ══════════════════════════════════════════════════════════════════════════════════════════
   «giữa preview đang hiện chữ nội bộ của engine (text encoder, denoise, encoder, Audio VAE…).
   Không muốn thuật ngữ đường ống engine chiếm giữa khung xem.»

   NGUỒN GỐC — bản trước là ba nhánh `if` rồi `return phase ?? t('Working…')`: chuỗi phase THÔ do
   engine cấp được IN THẲNG ra giữa sân khấu bất cứ khi nào nó không trúng ba nhánh ấy.

   TÁI HIỆN THÀNH SỐ (repro 28/08 — mount workspace thật, bơm ĐÚNG các chuỗi mà `sky-h3-bridge`
   phát ra; danh sách lấy từ chính binary `strings src-tauri/binaries/sky-h3-bridge-*` cộng
   «prepare» do `native/h3-bridge/main.c` tự phát):

     phase «prepare»          → giữa khung «Đang chuẩn bị model…»   ✓
     phase «text encoder»     → giữa khung «text encoder»           ✗
     phase «denoise»          → giữa khung «Đang khử nhiễu…»        ~ (dịch rồi, nhưng «khử
                                                                       nhiễu» vẫn là từ đường ống)
     phase «audio VAE»        → giữa khung «audio VAE»              ✗
     phase «video VAE load»   → giữa khung «video VAE load»         ✗
     phase «preview VAE load» → giữa khung «preview VAE load»       ✗
     phase «FFmpeg»           → giữa khung «FFmpeg»                 ✗

   → **5 trên 7 pha THẬT in nguyên văn ra giữa khung.** Tệ hơn: chuỗi ấy hiện HAI LẦN cùng lúc
   (chip đầu thẻ + giữa khung) — bản ghi repro: «Xem trước · text encoder · text encoder · 40% · Huỷ».

   VÌ SAO GATE XANH SUỐT — ĐÚNG LOẠI BUG CỦA `GENERATE_FAILED` (§N5 `BAY-NATIVE.md`):
   `mockAdapter` chỉ bơm hai mã `denoise` và `decode`, mà **`decode` KHÔNG TỒN TẠI trong engine
   thật** (`strings src-tauri/binaries/sky-h3-bridge-* | grep -cx decode` → **0**). Gate hỏi bằng
   đúng cái mã của mock nên năm nhánh chết trốn được trọn vẹn. Từ đợt này `check:minimax:layout`
   bơm BẢY MÃ THẬT đọc từ binary, KHÔNG lấy từ mock.

   LUẬT MỚI — GIỮA KHUNG KHÔNG BAO GIỜ ĐƯỢC IN MỘT CHUỖI DO ENGINE CẤP:
     · `BANG_PHA` dưới đây là DANH SÁCH TRẮNG mã → câu người. Mã lạ (engine nâng cấp, pha mới)
       rơi về MỘT câu người chung — không phải về chính nó. Đây là khác biệt gốc: bản cũ mặc định
       TIN chuỗi engine, bản này mặc định KHÔNG.
     · Mã thô KHÔNG bị vứt, nó CHUYỂN CHỖ (đúng lời Đại ca «đừng vứt thông tin — chuyển chỗ»):
       nó nằm trong `title` của dòng nhỏ dưới thanh tiến trình, đường của người soi log.
   Năm câu người này cố ý tả VIỆC ĐANG XẢY RA VỚI VIDEO, không tả kiến trúc model. */

/* ── BẢNG DỊCH — SỬA 29/08: BẢN ĐẦU CHỈ PHỦ 8/14 MÃ, VÀ HỤT ĐÚNG HAI MÃ DÀI NHẤT ────────────
   Bản đầu của bảng này chép tay bảy mã «đọc từ binary». Đếm lại trên chính binary đang đóng gói:

     for s in prepare tokenizer 'text encoder' 'refine text' 'precompute AdaLN' \
              'load transformer core' 'video VAE load' 'preview VAE load' 'denoise enqueue' \
              denoise 'audio VAE' 'video VAE decode' 'deliver frames' FFmpeg; do
       strings src-tauri/binaries/sky-h3-bridge-aarch64-apple-darwin | grep -cx "$s"; done
     → 1 cho cả MƯỜI BỐN chuỗi.

   Sáu mã rơi vào lưới an toàn «Đang tạo video…», và trong đó có `denoise enqueue` (73,0% thời
   gian một lượt đo thật) cùng `video VAE decode` (23,4%) — cộng lại **96,4% quãng thời gian Đại
   ca ngồi nhìn màn hình**. Tức bản đầu đã dọn sạch chữ engine khỏi giữa khung nhưng đổi lại
   người dùng nhìn MỘT câu không đổi suốt mười lăm phút. Đó mới là nửa vấn đề 7.

   Bản này phủ đủ 14, và bảng thứ tự/trọng số dùng để soạn nó là `core/phases.ts` (mũi H3 dựng
   từ nhật ký một lượt chạy thật) — gate nay cũng lấy danh sách mã TỪ CHÍNH BẢNG ẤY, nên bảng
   mọc thêm một nấc mà quên dịch là phép đỏ ngay.

   MỘT LỖI THỨ HAI BẢN ĐẦU MẮC, sửa luôn: ba mã VAE bị gộp chung câu «Finishing the picture…»,
   nhưng `video VAE load` và `preview VAE load` là pha NẠP, chạy ở ~2% đầu lượt — nói «đang hoàn
   thiện hình» lúc chưa vẽ nét nào là nói sai thứ tự. Nay chúng về nhóm «chuẩn bị», đúng chỗ
   chúng đứng trong `H3_PHASES`.

   ⚠ KHOÁ PHẢI VIẾT THƯỜNG SẴN — `chuanHoaPha` thường hoá VẾ TRÁI, nên một khoá còn chữ hoa
   («audio VAE», «precompute AdaLN») là một nhánh KHÔNG BAO GIỜ TRÚNG, và nó trốn được mọi phép
   canh «có phải câu người không» vì lưới an toàn cũng là câu người. Bẫy này đã sập một lần. */

/** Bảng phẳng mã→câu, khoá đã thường hoá (thường + gọn khoảng trắng) để «Audio VAE» ≡ «audio vae». */
const BANG_PHA: Readonly<Record<string, string>> = Object.freeze({
  /* NẠP (≈2,2% đầu lượt) — mọi thứ máy phải dựng xong trước khi vẽ được nét đầu tiên. */
  prepare: 'Getting things ready…',
  'precompute adaln': 'Getting things ready…',
  'load transformer core': 'Getting things ready…',
  'video vae load': 'Getting things ready…',
  'preview vae load': 'Getting things ready…',
  /* ĐỌC CÂU LỆNH (≈1,0%) — điều DUY NHẤT người dùng cần biết ở ba pha này. */
  tokenizer: 'Reading your description…',
  'text encoder': 'Reading your description…',
  'refine text': 'Reading your description…',
  /* VẼ — pha dài nhất, 73,0%. «Dựng hình» là việc người dùng THẤY trên ảnh mốc; «khử nhiễu» là
     việc máy làm, và đó đúng là chữ Đại ca không muốn thấy. Hai mã, một nghĩa: h3 phát
     `denoise enqueue` khi xếp việc và `denoise` khi chạy. */
  'denoise enqueue': 'Drawing the picture…',
  denoise: 'Drawing the picture…',
  /* TIẾNG (0,1%) — H3 sinh cả audio; pha này ngắn nhưng nó là pha DUY NHẤT nói về âm thanh. */
  'audio vae': 'Adding the sound…',
  /* DỰNG THÀNH KHUNG HÌNH THẬT — 23,4%, pha dài THỨ HAI và trước 29/08 nó hoàn toàn CÂM (h3
     không phát event; bridge tự đặt mốc — xem `on_progress` trong main.c). Nó BẮT BUỘC phải có
     câu riêng khác câu của denoise: gộp hai pha dài nhất vào một câu là để màn hình đứng yên
     một chữ suốt 96,4% lượt chạy. */
  'video vae decode': 'Turning it into real frames…',
  /* GHI FILE — hai pha cuối, và là hai câu duy nhất nói tới một cái file. */
  'deliver frames': 'Saving the video file…',
  ffmpeg: 'Saving the video file…',
});

/** Thường hoá mã phase: engine viết hoa/thường không đồng nhất («audio VAE», «FFmpeg»). */
function chuanHoaPha(phase: string): string {
  return phase.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Mã phase thô → CÂU NGƯỜI. Không có đường nào trả về chuỗi của engine (xem khối luật trên).
 * `phase === null` (chưa có nhịp progress nào) cũng ra đúng câu chung ấy: một khung câm còn tệ hơn.
 */
export function phaseLabel(t: (s: string) => string, phase: string | null): string {
  const chung = t('Making your video…');
  if (phase === null) return chung;
  const nhan = BANG_PHA[chuanHoaPha(phase)];
  return nhan === undefined ? chung : t(nhan);
}

/** Raw error code → one human sentence. An unknown code falls back to a generic one; the raw code stays in the tooltip. */
/**
 * MÃ THÔ → CÂU TIẾNG NGƯỜI. Danh sách này phải khớp mã ENGINE THẬT phát ra, không phải mã mock.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BUG SĂN ĐƯỢC 28/08 (mũi BUG-A): `GENERATE_FAILED` LÀ MỘT NHÁNH CHẾT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bridge C phát `H3_GENERATE_FAILED` (`native/h3-bridge/main.c`), và Rust chuyển tiếp event
 * NGUYÊN KHUÔN — không có tầng đổi tên nào ở giữa. Chuỗi `GENERATE_FAILED` chỉ tồn tại trong
 * `mockAdapter` và trong gate; nên nhánh đầu tiên của hàm này chưa bao giờ chạy trên máy thật,
 * còn lượt render hỏng thật thì rơi xuống câu chung «Something went wrong». Gate xanh suốt vì
 * gate hỏi bằng đúng cái mã mock. Giữ CẢ HAI chuỗi: mã thật đứng trước, mã mock ở lại cho lối
 * duyệt UI ngoài vỏ Tauri. Luật: `docs/BAY-NATIVE.md` §N5.
 *
 * Bốn mã còn lại vào cùng đợt vì chúng là bốn ca người dùng GẶP ĐƯỢC và bốn việc phải làm khác
 * hẳn nhau — «Something went wrong» không nói được cái nào: engine chưa cài (đóng gói thiếu),
 * engine chết giữa chừng (chạy lại là xong), kho model hỏng layout (phải xác minh/tải lại), và
 * tổ hợp tham số engine từ chối (đổi mode/khổ). Mã thô vẫn nằm trong tooltip cho người soi log.
 */
function errorLabel(t: (s: string) => string, code: string | null): string {
  if (code === 'H3_GENERATE_FAILED' || code === 'GENERATE_FAILED') {
    return t('The engine could not finish this video. Nothing was saved.');
  }
  // Chỉ đường đổi 28/08 (điểm 1): gói model nay tải trong Control Center, không còn tab Models
  // giữa thân — xem chú thích cùng cớ ở `GenerateControls`.
  if (code === 'MODEL_NOT_INSTALLED') return t('The model for this mode is not installed yet. Open Config Hub to download it.');
  if (code === 'MODEL_LAYOUT_INVALID') return t('The model files are incomplete or damaged — re-download the pack in Settings.');
  if (code === 'ENGINE_MISSING') return t('The MiniMax engine is not installed in this build — reinstall the app.');
  if (code === 'BRIDGE_DIED' || code === 'BRIDGE_PROTOCOL_BROKEN') {
    return t('The engine stopped unexpectedly. Nothing was saved — try the run again.');
  }
  if (code === 'UNSUPPORTED_MODE_COMBINATION' || code === 'INVALID_PARAMS' || code === 'BAD_REQUEST') {
    return t('The engine refused these settings — change the mode or the size and try again.');
  }
  if (code === 'BUSY') return t('Something else is already running — wait for it to finish.');
  if (code === 'OUTPUT_WRITE_FAILED') return t('The video rendered but could not be written to disk — check the output folder.');
  return t('Something went wrong — the video was not created.');
}

export function PreviewPanel() {
  const t = useT();
  const modeTab = useStore((s) => s.modeTab);
  const genStatus = useStore((s) => s.genStatus);
  const genPercent = useStore((s) => s.genPercent);
  const genPhase = useStore((s) => s.genPhase);
  const genPreviewPath = useStore((s) => s.genPreviewPath);
  const genOutputPath = useStore((s) => s.genOutputPath);
  const genError = useStore((s) => s.genError);
  const aspect = useStore((s) => s.aspect);
  const resetGeneration = useStore((s) => s.resetGeneration);
  /* Tham chiếu sẵn có trong store — `.find` nằm NGOÀI selector (React #185). */
  const history = useStore((s) => s.history);

  const busy = genStatus === 'generating' || genStatus === 'cancelling';

  /* «TIẾP CẢNH» (HM-AI-01): bản ghi của đúng video đang đứng trên sân khấu — nó mang prompt/seed/
     khổ/độ dài để dựng lượt kế. Không tìm thấy (mock/gate đẩy thẳng trạng thái) thì nút MỜ kèm lý
     do, không biến mất (§I-10). `tiepLoi` là mã thô của lần trích hỏng gần nhất — nói bằng tooltip
     + chữ đỏ trên chính nút (cùng lệ nút xoá của thẻ Thư viện), không mọc thêm dòng làm khung nhảy. */
  const histXong = genOutputPath === null ? null : (history.find((h) => h.outputPath === genOutputPath) ?? null);
  const [dangTiep, setDangTiep] = React.useState(false);
  /* Lỗi gắn với ĐƯỜNG video nó thuộc về — video mới lên sân khấu thì lỗi cũ tự hết hiệu lực,
     không cần một effect dọn. */
  const [tiepLoiCua, setTiepLoiCua] = React.useState<{ path: string; code: string } | null>(null);
  const tiepLoi = tiepLoiCua !== null && tiepLoiCua.path === genOutputPath ? tiepLoiCua.code : null;
  const batTiepCanh = async () => {
    if (histXong === null || dangTiep) return;
    setDangTiep(true);
    setTiepLoiCua(null);
    const kq = await tiepCanh(histXong);
    setDangTiep(false);
    if (!kq.ok) setTiepLoiCua({ path: histXong.outputPath, code: kq.code });
  };
  /* Hai nút output chỉ sống trong vỏ Tauri (Finder là chuyện desktop); bản web mờ kèm lý do —
     hằng theo phiên, không phải state, nên đọc thẳng chứ không selector. */
  const desktop = isTauri();

  /* Kích thước THẬT của tỉ lệ đang chọn — nguồn duy nhất cho cả `aspect-ratio` của khung lẫn
     con số in trên chip đầu thẻ. Hai chỗ đọc một bảng thì không bao giờ lệch nhau. */
  const size = ASPECT_SIZES[aspect];

  /* Video của trạng thái Completed: đường đĩa → asset:// một lần cho mỗi output. */
  const [videoSrc, setVideoSrc] = React.useState<string | null>(null);
  React.useEffect(() => {
    let song = true;
    if (desktop && genStatus === 'completed' && genOutputPath !== null) {
      void toFileSrc(genOutputPath).then((url) => {
        if (song) setVideoSrc(url);
      });
    } else {
      setVideoSrc(null);
    }
    return () => {
      song = false;
    };
  }, [desktop, genStatus, genOutputPath]);

  /* ══ ĐỒNG HỒ CỦA LƯỢT CHẠY — «đã chạy» + «còn khoảng», đọc từ hook CHUNG ═════════════════
     Đại ca chốt người dùng cần biết ĐÚNG BỐN THỨ: đang chạy · bao lâu nữa (nếu ước được) ·
     phần trăm · huỷ được. Phép tính và mốc KHÔNG còn ở đây từ 12/09: dải «đang render» ở tab
     Phóng to cần đúng hai con số này, và hai bản chép tay là hai bản sẽ lệch. Toàn bộ lý lẽ
     (mốc lên store · ước cho CẢ LƯỢT · điều kiện dám nói ≥4 s và ≥5%) nằm ở
     `hooks/useDongHoLuot.ts` — MỘT chỗ, hai người đọc. */
  const { daChay, conLai } = useDongHoLuot();

  /* ── TAB PHÓNG TO CÓ SÂN KHẤU RIÊNG (mũi UPSCALE 28/08) — xem đầu `UpscaleStage.tsx` ──────
     Đứng SAU toàn bộ hook, không phải trước: một `return` sớm nằm trên `useState`/`useEffect`
     là số hook đổi giữa hai lần render, tức React ném «rendered fewer hooks than expected»
     ngay cú chuyển tab đầu tiên. Sáu trạng thái bên dưới đều là chuyện của một lượt SINH; ở
     tab này không có lượt sinh nào, và tỉ lệ khung là của FILE NGUỒN chứ không của `aspect`.

     HỎI QUA `tabHasEngine` CHỨ KHÔNG SO `=== 'upscale'` (12/09): «sân khấu sinh có mặt ở tab
     nào» là một luật mà nay CÓ NGƯỜI THỨ HAI đọc — dải «đang render» (`LuotDangChay`) hiện ra
     đúng ở những tab KHÔNG có sân khấu này. Hai chỗ so tên tab bằng tay là hai chỗ sẽ quên
     nhau vào ngày mọc tab thứ năm; hỏi chung một hàm thì không. */
  if (!tabHasEngine(modeTab)) return <UpscaleStage />;

  return (
    <Card
      padding="md"
      className="flex min-h-0 flex-1 flex-col"
      title={t('Preview')}
      /* Chip LUÔN có mặt: đang chạy thì nó là bước hiện tại, còn lại nó là kích thước thật sẽ
         ra. Một ô hành động lúc có lúc không làm hàng tiêu đề đổi chiều cao — tức khung dưới nhảy.
         TỪ 28/08 (vấn đề 7): chip nói CÂU NGƯỜI, và mã thô của engine nằm trong `title` — đây là
         một trong hai chỗ «chuyển tới» mà Đại ca cho phép giữ thông tin kỹ thuật. */
      actions={
        /* HAI CHIP ĐỨNG CẠNH NHAU, KHÔNG LOẠI TRỪ NHAU (sửa 11/09). Bản cũ là một tam thức: bận
           thì CHỈ có chip pha, rảnh thì mới có chip kích thước — nghĩa là suốt lượt render, quãng
           người dùng nhìn màn hình lâu nhất, con số 1344×768 KHÔNG còn ở đâu trên thanh preview.
           §5.1 đòi «trên thanh preview có tiêu đề, độ phân giải/aspect THỰC…», không có mệnh đề
           miễn trừ cho lúc đang chạy. */
        <span className="flex items-center gap-1.5">
          <Chip shape="square" tone="neutral" title={t('The real pixel size this aspect produces')}>
            {`${size.width}×${size.height}`}
          </Chip>
          {busy ? (
            <Chip
              shape="square"
              tone="blue"
              data-minimax-preview-step=""
              title={genPhase === null ? undefined : t('Engine step: {ma}', { ma: genPhase })}
            >
              {phaseLabel(t, genPhase)}
            </Chip>
          ) : (
          /* CHIP KÍCH THƯỚC + CHẤM «?» ĐI LIỀN NHAU (mũi B, 29/08).
             Cái chấm này TRƯỚC ĐÂY đứng một mình giữa hàng hành động dưới khung xem — căn giữa,
             không chữ nào bên cạnh, cách thứ gần nhất hàng trăm pixel (ảnh
             `dep-29-08/soat/ws-minimax-*.png`, y=666). Câu nó giữ là «khung giữ đúng tỉ lệ anh
             chọn, không xê dịch», tức nó nói về TỈ LỆ VÀ KÍCH THƯỚC — mà kích thước đang được in
             ra ở đúng con chip này. Đứng cạnh chip thì cái chấm có chủ; đứng giữa hàng dưới thì
             nó là một dấu hỏi hỏi về không gì cả.
             Chỉ ở nhánh KHÔNG BẬN: lúc đang chạy, chip là bước hiện tại của engine và câu này
             không nói về nó. Hàng hành động dưới khung vẫn cao cố định `h-control-lg` ở cả sáu
             trạng thái, nên bỏ cái chấm ra khỏi đó không làm khung nhảy. */
          genStatus === 'idle' ? (
            <InfoDot label={t('Stage')} align="end">
              {t('The stage keeps the aspect you picked — nothing here moves when a run starts.')}
            </InfoDot>
          ) : null
          )}
        </span>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {/* ── Ô CHỨA KHUNG: chiếm hết chỗ còn lại, căn giữa khung, cắt phần dư ─────────────── */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {/*
            KHUNG XEM. `aspect-ratio` inline vì con số đến từ dữ liệu (bảng ASPECT_SIZES), không
            phải từ bảng token — một class Tailwind sinh sẵn cho năm tỉ lệ là năm chuỗi phải nhớ
            đồng bộ với presets.ts.

            VÌ SAO `absolute inset-0 m-auto` CHỨ KHÔNG `w-full max-h-full` (sửa 28/08 sau khi ĐO
            TRÊN TRÌNH DUYỆT THẬT): bản trước tin rằng «chiều cao chạm trần thì trình duyệt thu cả
            hai cạnh để giữ tỉ lệ». KHÔNG ĐÚNG — đo được: chọn 9:16 ở cửa sổ 1512×950 ra hộp
            1060×498 (aspect-ratio khai 768/1344 mà hộp vẫn NẰM NGANG), vì `w-full` ghim bề ngang
            trước rồi `max-h-full` cắt cụt chiều cao, tỉ lệ vỡ im lặng. Bộ ba absolute + inset-0 +
            margin auto là khuôn letterbox đúng: cả hai trục cùng bị ràng buộc bởi ô chứa, hộp co
            theo cạnh chật hơn và tự căn giữa — đúng ngữ nghĩa `object-fit: contain`.
            BÀI HỌC KÈM: jsdom không chạy layout nên gate cũ xanh trong khi mắt thấy sai — phép đo
            tỉ lệ khung PHẢI chạy trên trình duyệt thật (xem gate `check:minimax:layout`).
          */}
          <div
            data-minimax-preview-frame={aspect}
            style={{ aspectRatio: `${size.width} / ${size.height}` }}
            className="absolute inset-0 m-auto flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-control bg-sunken p-5"
          >
            {genStatus === 'idle' && (
              <div className="flex flex-col items-center gap-3">
                <Clapperboard className="size-8 text-ink-soft" aria-hidden />
                <div className="text-title">{t('No video yet')}</div>
                {/* Lời chỉ đường của màn rỗng — nói rõ ba bước, không bắt người dùng đoán.
                    CHỮ ĐỔI THEO ĐIỂM 8: cụm Create đã sang PHẢI, câu cũ chỉ sang trái là chỉ sai. */}
                <div className="max-w-md text-center text-caption text-ink-soft">
                  {t('Pick a mode on the right, describe the video, then press Generate — the result plays here.')}
                </div>
              </div>
            )}

            {busy && (
              <>
                {/* PREVIEW FRAME: có ảnh mốc thì ảnh lấp đầy khung (letterbox bằng nền khung);
                    chưa có thì CÂU NGƯỜI đứng giữa. Cả hai đều KHÔNG đổi kích thước khung. */}
                {genPreviewPath !== null ? (
                  <img
                    src={genPreviewPath}
                    alt={t('Preview frame of the video being generated')}
                    className="absolute inset-0 size-full object-contain"
                  />
                ) : (
                  /* GIỮA KHUNG — vùng mà vấn đề 7 nói tới. Đúng MỘT câu, và câu ấy KHÔNG ĐỔI
                     theo pha: «bỏ hẳn tên pha khỏi giữa canvas» là nhánh Đại ca cho phép, và nó
                     là nhánh êm nhất — giữa sân khấu không nhấp nháy chữ mỗi khi engine sang
                     bước khác. Tên bước (đã dịch sang câu người) sống ở CHIP nhỏ đầu thẻ, mã
                     thô sống ở tooltip. Không lặp chữ ở hai chỗ. */
                  <div data-minimax-stage-center="" className="text-title">
                    {t('Making your video…')}
                  </div>
                )}
                {/* Thanh tiến độ NỔI TRÊN khung, dán đáy — chỗ của nó ở mọi player. Nó không
                    chiếm chỗ trong dòng chảy nên ảnh mốc hiện ra không đẩy gì cả. */}
                <div className="absolute inset-x-5 bottom-5 flex flex-col gap-1">
                  <ProgressBar value={genPercent} aria-label={t('Generation progress')} />
                  {/* DÒNG NHỎ — chỗ «chuyển tới» của mọi thứ đã dọn khỏi giữa khung. Ba mẩu, mỗi
                      mẩu trả lời đúng một câu Đại ca liệt kê: bao nhiêu · đã bao lâu · còn bao lâu.
                      `title` mang MÃ THÔ của engine cho người soi log (thông tin không bị vứt).
                      Ước lượng là cho CẢ LƯỢT (`genPercent` nay là phần trăm cả lượt — xem khối
                      đồng hồ ở trên); im lặng khi chưa đủ mẫu, chứ không đoán. */}
                  <div
                    data-minimax-progress-line=""
                    className="flex items-center gap-2 text-mono text-ink-soft"
                    title={genPhase === null ? undefined : t('Engine step: {ma}', { ma: genPhase })}
                  >
                    <span className="tabular-nums">{`${genPercent}%`}</span>
                    <span data-minimax-elapsed="" className="tabular-nums">
                      {t('{t} elapsed', { t: dongHo(daChay) })}
                    </span>
                    {/* VẮNG MẶT khi chưa đủ mẫu — đó là một trạng thái CÓ NGHĨA, nên nó có dấu
                        riêng để gate hỏi được «có đoán bừa không» mà không phải dò chữ. */}
                    {conLai !== null && (
                      <span data-minimax-eta="" className="tabular-nums">
                        {t('about {t} left', { t: dongHo(conLai) })}
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}

            {genStatus === 'completed' && (
              videoSrc !== null ? (
                /* Player thật: controls native của WebView, lấp đầy khung, letterbox bằng nền. */
                <video
                  src={videoSrc}
                  controls
                  className="absolute inset-0 size-full bg-sunken object-contain"
                  title={genOutputPath ?? undefined}
                />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <Play className="size-8 text-ink-soft" aria-hidden />
                  <div className="text-title">{t('Video ready')}</div>
                </div>
              )
            )}

            {genStatus === 'error' && (
              <div className="flex flex-col items-center gap-3">
                <AlertTriangle className="size-8 text-danger" aria-hidden />
                {/* Câu tiếng người là UI chính; mã thô sống trong tooltip cho người cần soi log. */}
                <div className="max-w-md text-center text-body" title={genError ?? undefined}>
                  {errorLabel(t, genError)}
                </div>
              </div>
            )}

            {genStatus === 'cancelled' && (
              <div className="flex flex-col items-center gap-3">
                <SquareStop className="size-8 text-ink-soft" aria-hidden />
                <div className="text-title">{t('Cancelled')}</div>
                <div className="max-w-md text-center text-caption text-ink-soft">
                  {t('This run was stopped and its half-made output removed. Nothing was saved.')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── HÀNG HÀNH ĐỘNG — cao CỐ ĐỊNH ở CẢ SÁU trạng thái, kể cả trạng thái không có nút.
              Đây là điều kiện thứ hai của «khung không nhảy»: khung tính chiều cao từ chỗ còn
              lại, nên hàng dưới mà cao thấp thất thường thì aspect-ratio cũng cứu không nổi. ── */}
        <div className="flex h-control-lg shrink-0 items-center justify-center gap-2">
          {/* HÀNG NÀY RỖNG Ở TRẠNG THÁI NGHỈ, VÀ ĐÓ LÀ CHỦ Ý. Cái chấm «?» từng đứng ở đây một
              mình đã lên cạnh chip kích thước trên đầu thẻ (mũi B, 29/08 — xem ghi chú ở `actions`
              của <Card>). Hàng vẫn giữ `h-control-lg` để khung xem không nhảy khi nút DỪNG hiện
              ra: chiều cao là việc của hàng, không phải của thứ nằm trong nó. */}

          {busy && (genStatus === 'cancelling' ? (
            <>
              {/* Cancel is a PROCESS: once pressed, the button changes its words AT ONCE instead of going mute. */}
              <Button variant="secondary" size="md" disabled icon={<SquareStop />}>
                {t('Cancelling…')}
              </Button>
              <span className="truncate text-caption text-ink-soft">
                {t('Waiting for the engine to stop — the half-made output will be removed.')}
              </span>
            </>
          ) : (
            <Button
              variant="secondary"
              size="md"
              icon={<SquareStop />}
              title={t('Stop this run — the half-made output is deleted, nothing is kept')}
              onClick={() => void cancelRun()}
            >
              {t('Cancel')}
            </Button>
          ))}

          {genStatus === 'completed' && (
            <>
              {genOutputPath !== null && (
                <span className="min-w-0 flex-1 truncate text-mono text-ink-soft" title={genOutputPath}>
                  {genOutputPath}
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={<Play />}
                disabled={!desktop}
                title={desktop ? t('Reveals the finished video in Finder.') : t('Available in the desktop app.')}
                onClick={() => void openOutput(genOutputPath ?? undefined)}
              >
                {t('Open file')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderOpen />}
                disabled={!desktop}
                title={desktop ? t('Opens the MiniMax output folder in Finder.') : t('Available in the desktop app.')}
                onClick={() => void openOutput()}
              >
                {t('Open folder')}
              </Button>
              {/* HM-AI-01 — HAI NÚT PHỤ, không nút chính nào mới (luật «mỗi mặt màn một hành động
                  chính», `docs/WS-MINIMAX.md`). «Mở trong Fast Cut» đi đúng cơ chế chung với
                  Download (`lib/moTrongFastCut.ts`, qua `hostShell`); «Tiếp cảnh» chỉ ĐẶT đầu vào
                  cho lượt kế, không bấm sinh.
                  GỌN VÌ ĐÃ ĐO (24/09, trình duyệt thật, cửa sổ 1024 = `minWidth` của app): hàng này
                  rộng 572 px; hai nút chữ đầy đủ («Mở trong Fast Cut» 153 + «Tiếp cảnh từ khung
                  cuối» 192) đẩy tổng lên 681 px ⇒ tràn CẢ HAI mép (hàng căn giữa, cao cố định, không
                  xuống dòng được). Nên Fast Cut là NÚT ICON (kéo đúng hình kéo của dòng Download —
                  cùng việc, cùng hình) và «Tiếp cảnh» là chữ ngắn; câu giải thích đầy đủ ở tooltip. */}
              <IconButton
                variant="secondary"
                size="sm"
                data-minimax-open-fastcut=""
                disabled={!desktop || genOutputPath === null}
                aria-label={t('Open in Fast Cut')}
                title={desktop ? t('Open in Fast Cut — the file becomes the cut source') : t('Available in the desktop app.')}
                onClick={() => {
                  if (genOutputPath !== null) moVideoTrongFastCut(genOutputPath);
                }}
              >
                <Scissors />
              </IconButton>
              <Button
                variant="secondary"
                size="sm"
                icon={<ImagePlay />}
                data-minimax-continue-scene=""
                disabled={!desktop || histXong === null || dangTiep}
                className={tiepLoi !== null ? 'text-danger' : undefined}
                title={
                  !desktop
                    ? t('Available in the desktop app.')
                    : histXong === null
                      ? t('This video has no saved run to continue from.')
                      : tiepLoi !== null
                        ? `${t('Could not read the last frame of this video — try again, or pick a start frame by hand.')} (${tiepLoi})`
                        : t('Set up the next scene: this video’s real last frame becomes the start frame (F2V), with the same prompt, seed, quality, size and length. Nothing runs until you press Generate.')
                }
                onClick={() => void batTiepCanh()}
              >
                {t('Continue scene')}
              </Button>
              {/* `secondary` chứ không `primary` (11/09): ở trạng thái «đã xong» có BA nút cùng
                  mang vai chính trên một mặt màn — «New video» ở đây, «Generate» của `CreateAction`
                  (sáng lại vì prompt vẫn còn) và «EXPORT» trên header. Luật §3 của brief: mỗi mặt
                  màn CHỈ MỘT hành động chính. «New video» chỉ dọn sân khấu; việc chính lúc ấy vẫn
                  là lượt Generate kế. EXPORT không đụng — nó là khuôn chung của cả bốn workspace. */}
              <Button variant="secondary" size="sm" icon={<RotateCcw />} onClick={resetGeneration}
                title={t('Clear the stage and set up the next video')}
              >
                {t('New video')}
              </Button>
            </>
          )}

          {genStatus === 'error' && (
            <Button variant="secondary" size="sm" icon={<RotateCcw />} onClick={resetGeneration}>
              {t('Try again')}
            </Button>
          )}

          {genStatus === 'cancelled' && (
            <Button variant="secondary" size="sm" icon={<RotateCcw />} onClick={resetGeneration}>
              {t('Start over')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
