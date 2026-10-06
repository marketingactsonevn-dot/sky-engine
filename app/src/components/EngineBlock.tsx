/**
 * KHỐI «ENGINE» DÙNG CHUNG CHO CẢ BỐN CONFIG HUB (28/08, lệnh Đại ca «đều cần có nút update
 * engine như của bên download»).
 *
 * ==========================================================================================
 * VÌ SAO MỘT COMPONENT CHỨ KHÔNG BỐN KHỐI CHÉP TAY
 * ==========================================================================================
 * Bốn workspace có bốn loại «engine» khác hẳn nhau về BẢN CHẤT cập nhật (xem bảng dưới), nhưng
 * Đại ca đọc chúng ở CÙNG MỘT CHỖ — Control Center — nên chúng phải có CÙNG MỘT HÌNH DẠNG:
 * tên · phiên bản đang dùng · nút kiểm · kết quả kiểm · (nếu tải nóng được) nút tải + báo cáo.
 * Bốn bản chép tay là bốn thứ sẽ lệch nhau sau lần sửa thứ hai — đúng cái đã xảy ra với chip
 * phiên bản của ba workspace (xem `lib/phienBan.ts`).
 *
 * ==========================================================================================
 * `mode` LÀ LỜI THẬT VỀ ENGINE, KHÔNG PHẢI MỘT TUỲ CHỌN GIAO DIỆN
 * ==========================================================================================
 * Khảo sát 28/08 — bốn engine, hai nhóm:
 *
 *   | Workspace | «Engine» là gì                        | Tải nóng được?                        |
 *   |-----------|---------------------------------------|---------------------------------------|
 *   | Download  | yt-dlp (PyInstaller, một file)        | ĐƯỢC — đã có từ 16/08, xem download.rs|
 *   | Fast Cut  | ffmpeg/ffprobe sidecar GPL v3 tự dựng | KHÔNG — dựng từ nguồn, theo bản cài   |
 *   | Retouch   | engine Python + model đóng trong .app | KHÔNG — nó LÀ bản cài                 |
 *   | MiniMax   | sky-h3-bridge + h3 (nguồn PIN)        | KHÔNG — revision pin + gate cấm đổi   |
 *
 * `mode='hot'`   → có nút **Cập nhật** tải thật, có báo cáo sau tải, có cờ cần-restart.
 * `mode='withApp'` → **KHÔNG có nút tải**. Đây là điều kiện chính của mũi này: một nút «Cập
 * nhật» mà bên dưới không có đường tải nào là một nút GIẢ, và nút giả tệ hơn không có nút —
 * người dùng bấm, không thấy gì đổi, rồi thôi tin cả màn hình. Thay vào đó khối nói thẳng
 * «cập nhật đi kèm bản cài app» và mời bấm **Kiểm tra bản app mới**, nối vào đúng cơ chế
 * `check_update` (`vongdoi.rs`) đã có — vẫn đáp ứng «app có thể check xem có version mới chưa».
 *
 * Gate `check:engineupdate` đóng đinh đúng bất biến ấy: `withApp` KHÔNG BAO GIỜ render nút tải.
 * (Gate đo SỰ CÓ MẶT của nút trong DOM, KHÔNG đo pixel — xem §I-bis mục 16 của
 *  BAY-FAST-CUT. Cách ghi neo là **`§I-bis mục 16`**: `I-bis` là định danh MỤC, còn 16 là số
 *  thứ tự TRONG mục ấy. Viết dính thành «§I-bis-16» hay «§I-16» CẠNH tên file luật thì
 *  `npm run check:anchor` đỏ — nó đi tìm một mục mang đúng định danh đó và không có mục nào như
 *  thế; đứng trơ không tên file thì cổng KHÔNG quét, nên cách viết dính lọt qua xanh — đo 24/09.)
 *
 * KHÔNG đọc store nào, không gọi IPC nào: mỗi chỗ cắm tự biết engine của mình lấy số ở đâu và
 * truyền xuống. Cùng lẽ với `StatRow` — hình dạng ở đây, sự thật ở chỗ gọi.
 */
import type { ReactNode } from 'react';
import { ArrowDownToLine, Cpu, RefreshCw, RotateCcw, Settings2 } from 'lucide-react';
import { Button, Callout, Chip, HubMuc, HubTongQuan, ProgressBar } from './ui';
import type { OTongQuan } from './ui';
import { useT } from '../lib/i18n';

/** Xem bảng ở đầu file — đây là bản chất của engine, không phải kiểu trình bày. */
export type EngineUpdateMode = 'hot' | 'withApp';

export interface EngineBlockProps {
  /** Tên engine như người dùng gọi nó: `yt-dlp`, `FFmpeg (GPL v3)`, `MiniMax H3`… */
  engineName: string;
  /**
   * Phiên bản ĐANG DÙNG, đọc từ nguồn thật (binary `--version`, `/health`, status IPC).
   * `null` = CHƯA HỎI XONG (hiện «đang hỏi…»); chuỗi rỗng = hỏi rồi mà không thấy engine.
   * Ba trạng thái, không hai — «chưa biết» và «không có» là hai màn hình khác nhau (§I-9).
   */
  version: string | null;
  /**
   * Chữ thay cho «not found» khi `version === ''` — MŨI DỌN 28/08.
   *
   * VÌ SAO CẦN: `version === ''` gộp HAI sự thật rất khác nhau vào một chữ. «Hỏi được engine, nó
   * bảo chưa cài» là một chuyện; «không hỏi được ai cả vì đang xem trong trình duyệt, không có
   * vỏ native» là chuyện khác hẳn — và chuyện thứ hai KHÔNG PHẢI LỖI. Đại ca đọc «không tìm
   * thấy» ở bản dev web rồi tưởng runtime H3 hỏng (báo 28/08). Chỗ gọi nào phân biệt được hai ca
   * thì truyền chữ đúng vào đây; không truyền thì vẫn là «not found» như cũ.
   */
  missingLabel?: ReactNode;
  /** Dòng phụ dưới phiên bản: đường dẫn binary, revision pin, ngày phát hành… */
  detail?: ReactNode;
  mode: EngineUpdateMode;

  /* ── Kiểm bản mới — CẢ HAI mode đều có ────────────────────────────────────────────────── */
  checking: boolean;
  /** Câu trả lời của lượt kiểm gần nhất; `null` = chưa kiểm lần nào trong phiên này. */
  checkResult?: ReactNode;
  /** `true` khi kết quả là «có bản mới» — chỉ đổi màu chữ, không đổi bố cục. */
  checkFound?: boolean;
  onCheck: () => void;
  checkLabel?: string;
  checkTitle?: string;

  /* ── Tải bản mới — CHỈ mode 'hot' (xem khối giải thích trên) ──────────────────────────── */
  updating?: boolean;
  /** 0..100, hoặc `null` khi curl chưa in được phần trăm nào ⇒ thanh indeterminate. */
  updatePercent?: number | null;
  onUpdate?: () => void;
  updateLabel?: string;
  updateTitle?: string;
  /** BÁO CÁO SAU TẢI — Đại ca đòi đích danh «cần có báo cáo là đã download». */
  report?: ReactNode;
  /** Lỗi lượt tải, đã là chữ người (Rust trả câu tiếng người, không trả mã). */
  updateError?: ReactNode;

  /* ── Yêu cầu khởi động lại ────────────────────────────────────────────────────────────── */
  /** Bật là hiện dải yêu cầu restart. CHỈ bật khi thật sự cần — xem chỗ gọi. */
  restartNeeded?: boolean;
  restartBusy?: boolean;
  onRestart?: () => void;
  restartLabel?: string;
  /** Câu giải thích restart để làm gì; khối tự có câu mặc định nếu không truyền. */
  restartNote?: ReactNode;

  /**
   * Ô SỐ LIỆU RIÊNG của engine này, đứng sau ô «Phiên bản» mà khối tự dựng (06/09 vòng 7).
   *
   * VÌ SAO THÊM, KHI ĐÃ CÓ `detail`: `detail` là một node TỰ DO, nên bốn chỗ gọi đắp vào đó bốn
   * kiểu — Retouch một `StatRow` «API», Fast Cut NĂM `StatRow` liền nhau, Download một, MiniMax
   * một cộng hai `Callout`. Dựng đứng như thế thì ở drawer hẹp, cột giá trị của mỗi hàng chỉ còn
   * vài chục pixel và ĐO ĐƯỢC là ba chip của Fast Cut bị cắt cụt thành «ĐANG KIỂM…».
   *
   * `soLieu` là cùng những sự thật ấy nhưng khai theo CẤU TRÚC, nên khối xếp chúng NGANG thành
   * một dải đọc-một-lượt (`HubTongQuan`) và mỗi ô có nguyên bề rộng cột cho chữ của nó. `detail`
   * ở lại cho thứ KHÔNG phải nhãn–giá trị (một `Callout` «không thấy FFmpeg»).
   */
  soLieu?: (OTongQuan | null | false | undefined)[];

  /** Dòng phụ của ô «phiên bản» — vai mà engine ấy đảm nhiệm («Render và sóng âm»). */
  phienBanPhu?: ReactNode;

  /**
   * Chip trạng thái ở góc phải khối tổng quan. Không truyền thì khối tự suy từ `version`:
   * đang hỏi ⇒ neutral · không thấy ⇒ đỏ · có số ⇒ xanh lá.
   */
  trangThai?: ReactNode;
}

export function EngineBlock({
  engineName, version, missingLabel, detail, mode,
  checking, checkResult, checkFound, onCheck, checkLabel, checkTitle,
  updating = false, updatePercent = null, onUpdate, updateLabel, updateTitle, report, updateError,
  restartNeeded = false, restartBusy = false, onRestart, restartLabel, restartNote,
  soLieu, trangThai, phienBanPhu,
}: EngineBlockProps) {
  const t = useT();

  /* Nút tải chỉ tồn tại khi CÓ ĐƯỜNG TẢI THẬT. Hai điều kiện, không một: `mode==='hot'` là lời
     khai của chỗ gọi, `onUpdate` là bằng chứng có hàm chạy. Thiếu bằng chứng thì không vẽ nút —
     một chỗ gọi khai nhầm 'hot' rồi quên truyền hàm cũng không đẻ ra được nút giả. */
  const coNutTai = mode === 'hot' && typeof onUpdate === 'function';

  /* Chip trạng thái: ba ca của `version` (§I-9) thành ba màu. Chỗ gọi nào biết rõ hơn thì truyền
     `trangThai` đè lên — MiniMax chẳng hạn phân biệt được «không có vỏ native» với «thiếu thật». */
  /* ⚠ CA «KHÔNG CÓ SỐ» CÓ **HAI** NGHĨA, VÀ CHIP PHẢI PHÂN BIỆT ĐƯỢC (bắt bởi `check:engineupdate`
     ngay lượt chạy đầu của bản vá này). Bản đầu tôi viết chip đỏ «not found» cho mọi `version === ''`
     — nên ở bản xem thử trình duyệt, ô số liệu nói «chỉ có ở bản cài» còn chip ngay cạnh nó nói
     «không tìm thấy». Đó đúng bằng sự mơ hồ mà `missingLabel` sinh ra để dẹp: 28/08 Boss đọc «không
     tìm thấy» ở bản dev web rồi tưởng runtime H3 hỏng.
     Luật: có `missingLabel` ⇒ chỗ gọi ĐÃ phân biệt được hai ca, chip mượn đúng chữ ấy và giữ tone
     TRUNG TÍNH (không phải lỗi). Không có ⇒ mới là «không tìm thấy» thật, và mới được đỏ. */
  const chip = trangThai ?? (
    version === null
      ? <Chip tone="neutral">{t('checking…')}</Chip>
      : version === ''
        ? (missingLabel !== undefined
            ? <Chip tone="neutral">{missingLabel}</Chip>
            : <Chip tone="red">{t('not found')}</Chip>)
        : <Chip tone="green">{t('Ready')}</Chip>
  );

  return (
    <HubMuc data-hub-muc="engine" icon={<Cpu />} title={t('Engine & model')} khung={false}>
      {/* KHỐI TỔNG QUAN — dải số liệu NGANG thay cho danh sách nhãn–giá trị DỰNG ĐỨNG (06/09 v7).
          Ô đầu luôn là phiên bản engine và do khối tự dựng: nó là câu trả lời cho chính câu hỏi
          người ta mở Config Hub để hỏi, nên không để chỗ gọi quên. Các ô sau là `soLieu` của chỗ
          gọi. Trạng thái nằm ở CHIP góc phải và KHÔNG lặp lại thành một ô — mẫu Boss gửi có cả
          hai, nhưng chính Boss đã gọi tên «thông tin kỹ thuật LẶP» ở vòng 4, nên ở đây giữ một. */}
      <HubTongQuan
        icon={<Settings2 />}
        title={t('Engine overview')}
        trangThai={chip}
        soLieu={[
          {
            nhan: engineName,
            gia: version === null ? t('checking…') : version === '' ? (missingLabel ?? t('not found')) : version,
            mono: !!version,
            tone: version ? 'default' : 'muted',
            phu: phienBanPhu,
          },
          ...(soLieu ?? []),
        ]}
        /* CÂU NÓI THẬT của nhóm «đi theo bản cài» — nằm ở chân khối, ngay cạnh hàng nút, vì nó là
           lý do hàng nút KHÔNG có nút tải. Giữ thường trực, không cất vào chấm «?»: nó giải thích
           một thứ VẮNG MẶT, mà không ai đi rê chuột tìm lời giải cho một cái nút họ không biết là
           đáng có (mũi TEXT 29/08 đã thử dời rồi phải trả lại; `check:engineupdate` canh). */
        ghiChu={mode === 'withApp'
          ? t('This engine ships inside the app — it updates with the app installer, not over the network.')
          : undefined}
        hanhDong={(
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowDownToLine className={checking ? 'motion-safe:animate-spin' : undefined} />}
              disabled={checking || updating}
              onClick={onCheck}
              title={checkTitle ?? (mode === 'hot'
                ? t('Ask the engine’s own release page whether a newer build exists. One request, nothing is downloaded.')
                : t('Ask the update server whether a newer SKY Engine installer exists. One request, nothing is downloaded.'))}
            >
              {checking
                ? t('Checking…')
                : checkLabel ?? (mode === 'hot' ? t('Check for a new engine') : t('Check for a new app build'))}
            </Button>
            {coNutTai ? (
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw className={updating ? 'motion-safe:animate-spin' : undefined} />}
                disabled={updating || checking}
                onClick={onUpdate}
                title={updateTitle}
              >
                {updating ? t('Updating…') : updateLabel ?? t('Update engine')}
              </Button>
            ) : null}
          </div>
        )}
      >
        {/* MỌI THỨ CỦA ENGINE NẰM TRONG MỘT THẺ (07/09 v8). Trước hôm nay `detail`, thanh tiến độ,
            hai dòng kết quả và dải «cần khởi động lại» rơi xuống NGOÀI thẻ tổng quan, đứng trần
            trên nền tab — nên một câu như «bản xem thử trình duyệt không thấy runtime H3» trông
            như một đoạn văn lạc, không thuộc về khối nào. Chúng là chi tiết CỦA engine ấy, nên ở
            trong thẻ của engine ấy. */}
        {detail ? <div className="text-caption text-ink-soft">{detail}</div> : null}

      {updating ? (
        <div className="mt-1">
          {updatePercent !== null ? (
            <ProgressBar value={updatePercent} size="sm" aria-label={t('Update progress')} />
          ) : (
            <ProgressBar indeterminate size="sm" aria-label={t('Updating — no percentage available')} />
          )}
        </div>
      ) : null}

      {/* Ba dòng kết quả, mỗi thứ một dòng riêng và KHÔNG loại trừ nhau: sau một lượt tải xong
          thì báo cáo (đã tải gì) và kết quả kiểm (bản nào mới nhất) đều còn đúng, giấu một cái
          là bắt người dùng bấm lại để đọc thứ họ vừa thấy. */}
      {checkResult ? (
        <p className={checkFound ? 'text-caption text-brand-ink' : 'text-caption text-ink-soft'}>{checkResult}</p>
      ) : null}
      {/* `info`, không phải `warn`/`error`: đây là tin MỪNG (tải xong). Bảng tone chỉ có bốn ô
          (neutral · info · warn · error) — không bịa ô «success» thứ năm cho một dòng báo cáo. */}
      {report ? <Callout tone="info" size="sm">{report}</Callout> : null}
      {updateError ? <Callout tone="error" size="sm">{updateError}</Callout> : null}

      {/* YÊU CẦU KHỞI ĐỘNG LẠI — lệnh Đại ca «nếu update làm cần restart app thì cũng cần hiện
          yêu cầu restart». Dải này CHỈ mọc khi chỗ gọi bật `restartNeeded`, và chỗ gọi chỉ bật
          khi điều đó ĐÚNG. Nút bên trong nối vào cơ chế restart SẴN CÓ (`restartEngine` của
          `lib/api.ts`, cùng hàm mà nút khởi động lại ở chân drawer gọi) — không có cơ chế
          restart thứ hai. */}
      {restartNeeded ? (
        <Callout
          tone="warn"
          size="sm"
          title={t('Restart required')}
          actions={onRestart ? (
            <Button size="sm" variant="secondary" icon={<RotateCcw className={restartBusy ? 'motion-safe:animate-spin' : undefined} />} disabled={restartBusy} onClick={onRestart}>
              {restartBusy ? t('Restarting…') : restartLabel ?? t('Restart engine')}
            </Button>
          ) : undefined}
        >
          {restartNote ?? t('The new build is on disk, but the copy in memory is still the old one. Restart before the next run.')}
        </Callout>
      ) : null}
      </HubTongQuan>
    </HubMuc>
  );
}
