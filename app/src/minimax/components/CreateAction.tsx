/**
 * HÀNH ĐỘNG CHÍNH CỦA CỘT CREATE — nút TẠO VIDEO (hoặc PHÓNG TO), GHIM Ở CHÂN CỘT.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO TÁCH RA KHỎI `GenerateControls` (mũi XẤU-A, 29/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đo bằng Chrome thật trước khi sửa — nút TẠO VIDEO nằm CUỐI danh sách cuộn của cột Create,
 * nên nó chìm dưới đáy ô cuộn ở CẢ HAI cỡ cửa sổ:
 *
 *     1512×950 — nút ở y 804…844, ô cuộn kết thúc ở y 766  ⇒  chìm  78 px
 *     1280×800 — nút ở y 804…844, ô cuộn kết thúc ở y 616  ⇒  chìm 228 px
 *
 * Và cùng với nó chìm luôn cái Callout nói VÌ SAO nút mờ: câu «Chế độ này cần Gói video lõi
 * (FL2VA) — mở Thiết lập…» bị mép ô cuộn cắt ngang giữa chừng, 18 px ở cỡ lớn và 168 px ở cỡ
 * nhỏ. Tức ở trạng thái mở app lần đầu, thứ người dùng KHÔNG thấy là: nút để bắt đầu, và lời
 * giải thích vì sao chưa bắt đầu được. Cả hai đứng sau một cú cuộn mà không có gì báo là có.
 *
 * Đây KHÔNG phải lỗi của `GenerateControls`: một danh sách thiết lập dài thì phải cuộn, đúng.
 * Lỗi là để HÀNH ĐỘNG nằm chung dòng chảy với THIẾT LẬP. Nên cột Create từ nay có hai tầng —
 * thân cuộn (mọi thông số) và chân GHIM (đúng một việc để bấm). Khuôn ấy giống hệt chân một
 * hộp thoại, và nó là lý do file này tồn tại tách khỏi file kia.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT FILE RIÊNG, KHÔNG PHẢI MỘT EXPORT THỨ HAI CỦA `GenerateControls.tsx`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai component này subscribe hai BỘ TRƯỜNG khác hẳn nhau — bên kia là aspect/duration/preset/
 * memory/seed (đổi theo từng cú gõ), bên này là trạng thái máy + gói model. Ở chung một file
 * thì Vite Fast Refresh nạp lại cả hai mỗi lần sửa một, và người đọc dễ tưởng nút là phần đuôi
 * của bảng thiết lập — đúng cái hiểu lầm vừa phải chữa.
 *
 * `UpscaleAction` đi cùng sang đây vì nó cũng là HÀNH ĐỘNG CHÍNH, chỉ của tab khác. Luật cũ vẫn
 * nguyên: nó là MỘT NÚT KHÁC chứ không phải nút Generate đổi nhãn (chạy ffmpeg, không đòi gói
 * model, máy trạng thái riêng `upStatus`) — gộp hai đường đời vào một cái tên là để dành một
 * ngày ai đó sửa nhánh này mà vô tình sửa nhánh kia.
 */
import { Clapperboard, Maximize2, Settings, SquareStop } from 'lucide-react';
import { Button, Callout } from '../../components/ui';
import { useT, type TFunction } from '../../lib/i18n';
import { ASPECT_SIZES, requiredPackageForMode } from '../core/presets';
import { validateRequest, type MiniMaxValidationCode } from '../core/validation';
import { MAX_REFERENCES } from '../core/presets';
import { lyDoKhongAi, MAX_SIDE_PX, upscaleTargetSize } from '../core/upscale';
import { isTauri } from '../host';
import { openHostControlCenter } from '../hostShell';
import { startGenerate } from '../services/generateService';
import { cancelUpscale, startUpscale } from '../services/upscaleService';
import { useStore } from '../store/useStore';
import { NutThemHangCho } from './HangChoPanel';

/**
 * Mã lỗi validation → MỘT câu tiếng người. Ba mã kích thước gộp một câu: kích thước đến từ
 * `ASPECT_SIZES` (đã qua gate) nên các mã đó về lý không bao giờ nổ — câu gộp là lưới an toàn,
 * không phải ba tình huống người dùng phân biệt được bằng hành động.
 */
function reasonFor(code: MiniMaxValidationCode, t: TFunction): string {
  switch (code) {
    case 'PROMPT_EMPTY':
      return t('Write a prompt first.');
    case 'FIRST_FRAME_MISSING':
      return t('Choose a start frame.');
    case 'LAST_WITHOUT_FIRST':
      return t('There is an end frame but no start frame.');
    case 'REFERENCES_EMPTY':
      return t('Add at least one reference.');
    case 'UNSUPPORTED_MODE_COMBINATION':
      return t('Start/end frames and references cannot mix in one request.');
    case 'SEED_INVALID':
      return t('Seed must be digits only, up to 19.');
    case 'DURATION_OUT_OF_RANGE':
      return t('Duration must be between 1 and 15 seconds.');
    case 'WIDTH_NOT_MULTIPLE_32':
    case 'HEIGHT_NOT_MULTIPLE_32':
    case 'PIXELS_OVER_CAP':
      return t('The output size is outside the engine limits.');
    case 'TOO_MANY_REFERENCES':
      return t('The engine takes at most {max} references — remove some.', { max: MAX_REFERENCES });
    /* BỐN CÂU RIÊNG cho khung vẽ trong, không gộp một câu như ba mã kích thước ở trên. Lý do
       khác hẳn: ba mã kia đến từ `ASPECT_SIZES` (đã qua gate) nên về lý không nổ, còn bốn mã
       này đến từ một con số NGƯỜI hoặc MÁY đặt, và bốn cách sửa khác nhau hẳn nhau. Câu phải
       nói SAI CHỖ NÀO, vì nếu không thì người dùng chỉ còn cách đoán. */
    case 'RENDER_CANVAS_PAIR':
      return t('Set both internal render sides, or neither.');
    case 'RENDER_CANVAS_STEP':
      return t('Each internal render side must be a multiple of 32 pixels, at least 32.');
    case 'RENDER_CANVAS_TOO_BIG':
      return t('The internal render canvas cannot be larger than the output size.');
    case 'RENDER_CANVAS_ASPECT':
      return t('The internal render canvas must match the output aspect ratio exactly.');
  }
}

/**
 * HÀNH ĐỘNG CỦA TAB PHÓNG TO — nút chạy + lý do khi nó mờ + nút Huỷ khi đang chạy.
 *
 * Tách thành component riêng (không phải một nhánh `if` dài trong component dưới) vì nó
 * subscribe một BỘ TRƯỜNG KHÁC HẲN: `upStatus`/`upscaleSourcePath`/khổ nguồn, không một trường
 * nào của lượt generate. Nhét chung thì mọi cú gõ prompt cũng vẽ lại nút này và ngược lại.
 *
 * BỐN LÝ DO MỜ, mỗi lý do MỘT CÂU — «một nút mờ không lời giải thích thì không phân biệt được
 * với một nút hỏng». Thứ tự ưu tiên đi từ việc người dùng phải làm trước nhất.
 */
function UpscaleAction() {
  const t = useT();
  const sourcePath = useStore((s) => s.upscaleSourcePath);
  const factor = useStore((s) => s.upscaleFactor);
  const srcW = useStore((s) => s.upscaleSourceWidth);
  const srcH = useStore((s) => s.upscaleSourceHeight);
  const probeError = useStore((s) => s.upscaleProbeError);
  const upStatus = useStore((s) => s.upStatus);
  const genStatus = useStore((s) => s.genStatus);
  const engine = useStore((s) => s.upscaleEngine);
  const aiCoModel = useStore((s) => s.upscaleAiCoModel);
  const aiCoEngine = useStore((s) => s.upscaleAiCoEngine);
  const desktop = isTauri();

  const dangChay = upStatus === 'running' || upStatus === 'cancelling';
  // Store tự hạ `ai` về `lanczos` khi mất model; nhánh này chỉ còn ca «đang hỏi» (HM-AI-30).
  const aiChuaSan = engine === 'ai' && lyDoKhongAi(aiCoModel, aiCoEngine, desktop) !== null;
  const nguon = srcW !== null && srcH !== null ? { width: srcW, height: srcH } : null;
  const genBan = genStatus === 'generating' || genStatus === 'cancelling';

  // Một câu, hoặc null khi không có gì cản. Rust cũng chặn lại từng ca này — đây là lời giải
  // thích, không phải lưới an toàn duy nhất.
  const lyDo: string | null = !desktop
    ? t('Available in the desktop app.')
    : sourcePath === null
      ? t('Choose a video to enlarge.')
      : probeError !== null
        ? t('Could not read this video — pick another file.')
        : nguon === null
          ? t('Reading the video…')
          : upscaleTargetSize(nguon, factor) === null
            ? t('{f}× would exceed {max} px on one side — pick a smaller step.', { f: factor, max: MAX_SIDE_PX })
            : genBan
              ? t('A video is being generated right now — wait for it to finish.')
              : aiChuaSan
                ? t('Checking the AI upscaler…')
                : null;

  const blocked = lyDo !== null || dangChay;

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="primary"
        size="lg"
        icon={<Maximize2 />}
        className="w-full"
        disabled={blocked}
        aria-label={t('Enlarge the video')}
        title={lyDo ?? undefined}
        onClick={() => {
          if (blocked) return;
          void startUpscale();
        }}
      >
        {dangChay ? t('Enlarging…') : t('Enlarge')}
      </Button>
      {dangChay ? (
        <Button
          variant="ghost"
          size="sm"
          icon={<SquareStop />}
          className="w-full"
          disabled={upStatus === 'cancelling'}
          onClick={() => void cancelUpscale()}
        >
          {upStatus === 'cancelling' ? t('Stopping…') : t('Stop')}
        </Button>
      ) : lyDo !== null ? (
        <div className="text-caption text-ink-soft">{lyDo}</div>
      ) : null}
    </div>
  );
}

/** Nút GENERATE + lời giải thích khi nó mờ. Không cầm một thông số sinh-video nào. */
function GenerateAction() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ (mảng references là mảng
  // sống trong store — tham chiếu ổn định, hợp lệ).
  const mode = useStore((s) => s.mode);
  const prompt = useStore((s) => s.prompt);
  const firstFramePath = useStore((s) => s.firstFramePath);
  const lastFramePath = useStore((s) => s.lastFramePath);
  const references = useStore((s) => s.references);
  const aspect = useStore((s) => s.aspect);
  const durationSec = useStore((s) => s.durationSec);
  const seed = useStore((s) => s.seed);
  const fl2vaState = useStore((s) => s.fl2vaState);
  const ref2vaState = useStore((s) => s.ref2vaState);
  const genStatus = useStore((s) => s.genStatus);
  /* Lượt PHÓNG TO cũng khoá nút này (mũi UPSCALE 28/08): Rust từ chối hai việc song song, và
     luật đó phải ĐỐI XỨNG hai chiều — nút Phóng to đã mờ khi đang generate, nên nút Generate
     cũng phải mờ khi đang phóng to, kèm câu nói rõ đang chờ cái gì. */
  const upStatus = useStore((s) => s.upStatus);
  /* Tên file vừa bị gỡ khỏi nháp vì không còn trên đĩa (`services/kiemDauVao.ts`) — mảng gán
     nguyên khối, tham chiếu ổn định; `.join` nằm NGOÀI selector. */
  const dauVaoMat = useStore((s) => s.dauVaoMat);

  const size = ASPECT_SIZES[aspect];

  /* Bản nháp dựng từ CHÍNH các trường đã subscribe (không gọi requestDraft() của store — hàm đó
     đọc get() ngoài vòng reactive, còn ở đây mọi đầu vào đổi là component tự render lại). */
  const codes = validateRequest({
    mode,
    prompt,
    firstFramePath,
    lastFramePath,
    references,
    width: size.width,
    height: size.height,
    durationSec,
    seed,
  });

  // Is the model pack this mode needs `ready`? If not, Generate is dimmed + a Callout shows the way.
  const packId = requiredPackageForMode(mode);
  const packState = packId === 'fl2va' ? fl2vaState : ref2vaState;
  const packMissing = packState !== 'ready';
  const packName = packId === 'fl2va' ? t('Core Video Pack (FL2VA)') : t('Reference Pack (Ref2VA)');

  const busy = genStatus === 'generating' || genStatus === 'cancelling';
  const upBan = upStatus === 'running' || upStatus === 'cancelling';
  const blocked = codes.length > 0 || packMissing || busy || upBan;

  return (
    <div className="flex flex-col gap-2">
      {packMissing ? (
        <Callout
          tone="warn"
          size="sm"
          /* NÚT XUỐNG DƯỚI (11/09): cột Create rộng 300px, nút «Mở Trung tâm cấu hình» ~180px, nên
             ổ phải `shrink-0` chỉ chừa ~90px cho câu — câu hai dòng bị ép thành SÁU, và cả khối
             cao thêm ~90px, ăn mất chừng ấy chiều cao của vùng cuộn phía trên (đo 11/09: vùng
             cuộn 368px cho 582px nội dung ⇒ ô «Chất lượng» bị cắt ngay dưới nhãn của nó). */
          actionsBelow
          /* NÚT, KHÔNG CHỈ CHỮ (10/09, gói C — brief §5.1): «thiếu model có action mở đúng vị trí
             trong Config Hub». Câu chỉ đường bên dưới nói «open Settings» từ 28/08, nhưng không có
             gì để bấm — người dùng phải tự tìm bánh răng trên header. Nút này mở Trung tâm cấu
             hình (đã theo workspace ⇒ đúng mục Engine & model). Không tự tải, không tự đổi model. */
          actions={
            <Button size="sm" variant="secondary" icon={<Settings />} onClick={openHostControlCenter}>
              {t('Open Config Hub')}
            </Button>
          }
        >
          {/* CHỈ ĐƯỜNG PHẢI TRỎ ĐÚNG CHỖ (28/08, điểm 1): tab «Models» giữa thân đã dọn về
              Control Center, nên câu cũ «download it in the Models panel» nay chỉ vào một
              panel không còn tồn tại. Một câu chỉ đường sai còn tệ hơn không chỉ gì.

              CÂU NÀY TỪNG BỊ CẮT GIỮA CHỪNG (mũi XẤU-A, 29/08): nó đứng cuối một ô cuộn nên mép
              ô nuốt mất 18 px ở cửa sổ 1512 và 168 px ở 1280 — người đọc thấy nửa câu rồi hết.
              Nay nó ở chân GHIM cùng cái nút mà nó giải thích, không còn mép nào cắt được. */}
          {/* CÂU NÓI SỰ THẬT, NÚT NÓI HÀNH ĐỘNG (rút gọn 11/09). Callout đã có một nút thật ghi
              «Mở Trung tâm cấu hình» ngay trên; câu cũ nói thêm «mở Thiết lập để tải» — vừa gọi
              SAI tên nơi cần tới, vừa lặp lại việc cái nút đã nói. Bỏ nửa sau: người dùng đọc
              thiếu cái gì, rồi bấm đúng cái nút đang sáng dưới mũi mình. */}
          {t('This mode needs the {pack}.', { pack: packName })}
        </Callout>
      ) : null}
      {/* HM-AI-16: nút ICON phụ «Thêm vào hàng chờ» đứng CẠNH nút chính, cùng bậc `lg` — không
          thêm hàng mới vào chân ghim (đo từng px, xem đầu file). Không khoá theo «đang sinh». */}
      <div className="flex gap-2">
      <Button
        variant="primary"
        size="lg"
        icon={<Clapperboard />}
        className="min-w-0 flex-1"
        disabled={blocked}
        /* HỢP ĐỒNG DOM của phím tắt ⌘Return (`hooks/usePhimTatMiniMax.ts`): phím tắt BẤM CHÍNH
           NÚT NÀY thay vì gọi thẳng service, nên `blocked` ở trên là một luật chặn duy nhất cho
           cả chuột lẫn bàn phím. Xem docstring của hook. */
        data-minimax-tao=""
        aria-label={t('Generate the video')}
        onClick={() => {
          // Lưới cuối cùng trước máy trạng thái — nút mờ đã chặn, đây là chặn cho bàn phím/test.
          if (blocked) return;
          // The REAL path through generateService (host.ts → Rust → bridge); outside the Tauri
          // shell the service falls back to a pure state transition — the mock behaviour.
          void startGenerate();
        }}
      >
        {busy ? t('Generating…') : t('Generate')}
      </Button>
      <NutThemHangCho
        lyDoKhoa={packMissing ? t('This mode needs the {pack}.', { pack: packName }) : codes.length > 0 ? reasonFor(codes[0], t) : null}
      />
      </div>
      {/* Lý do bị khoá — MỘT câu, ưu tiên lỗi validation đầu tiên; đang chạy thì không phải
          «lỗi» nên không hiện gì (trạng thái chạy là việc của khu preview). */}
      {!busy && upBan ? (
        <div className="text-caption text-ink-soft">
          {t('A video is being enlarged right now — wait for it to finish.')}
        </div>
      ) : !busy && dauVaoMat.length > 0 ? (
        /* File trong nháp cất đã mất khi quay lại tab: nói TÊN nó, đứng trước lý do validation
           (lý do ấy — «Chọn khung đầu» — là HỆ QUẢ của việc gỡ, câu này mới là nguyên nhân). */
        <div data-minimax-dau-vao-mat="" className="text-caption text-danger">
          {t('No longer on disk, removed from the draft: {names}', { names: dauVaoMat.join(', ') })}
        </div>
      ) : !busy && codes.length > 0 ? (
        <div className="text-caption text-ink-soft">{reasonFor(codes[0], t)}</div>
      ) : null}
    </div>
  );
}

/**
 * MỘT CHÂN CỘT, HAI HÀNH ĐỘNG — tab Phóng to có nút của nó, ba tab kia có nút Generate.
 *
 * Cửa gác đặt ở ĐÂY chứ không ở `MiniMaxWorkspace`: workspace chỉ biết «cột Create có một chân
 * ghim», nó không cầm luật hiển thị nào — đúng khuôn mà năm component prop-less của cột này đã
 * theo (mỗi component tự đọc store, tự gác cửa theo tab).
 */
export function CreateAction() {
  const modeTab = useStore((s) => s.modeTab);
  return modeTab === 'upscale' ? <UpscaleAction /> : <GenerateAction />;
}
