/**
 * THE «COLOUR» BLOCK OF THE CLIP PROPERTIES PANEL.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA THỨ Ở ĐÂY, VÀ THỨ THỨ BA MỚI LÀ THỨ KHÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. BẢNG MÀU CẢ KHO — cùng kho `.cube` mà tab Retouch đang dùng, không một byte tài sản mới.
 *      Ba nhóm quen thuộc (`film-luts` · `melanin` · `seoul`), có ô tìm, có 42 màu chọn sẵn
 *      đứng trước để không phải cuộn qua 122 biến thể ± của cùng một dòng Polaroid.
 *   2. CƯỜNG ĐỘ — thanh trượt 5…100%. Có ngay từ bản đầu chứ không «để sau»: kho này được
 *      dựng cho ẢNH TĨNH 8-bit, và trên video nhiều LUT (nhất là nhóm `seoul`) gắt hơn hẳn.
 *      Không có thanh này thì lựa chọn duy nhất là bật/tắt, và Đại ca sẽ tắt.
 *   3. Ô MẪU — và đây là chỗ phải đọc kỹ trước khi sửa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO Ô MẪU LÀ MỘT Ô RIÊNG, VÀ VÌ SAO DÒNG CHỮ DƯỚI NÓ KHÔNG ĐƯỢC XOÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khung xem lớn của Fast Cut KHÔNG áp được LUT, và đó là KIẾN TRÚC chứ không phải thiếu công:
 * khung ấy là một thẻ `<video>` với một `<canvas>` TRONG SUỐT đè lên, và cả `VideoPlayer.tsx`
 * (3282 dòng) có ĐÚNG MỘT lời `drawImage` — vẽ một ảnh overlay, không bao giờ vẽ thẻ `<video>`.
 * Pixel video không đi qua canvas, nên không có chỗ nào để nhuộm màu.
 *
 * Đã cân ba lối và chọn lối C: một ô mẫu TĨNH trên MỘT khung đã chụp, cộng **một dòng
 * chữ bắt buộc** nói rằng khung xem lớn chưa áp màu. Dòng chữ ấy là điều kiện của cả lối: không
 * có nó thì lối C biến thành một kiểu nói dối khác — Đại ca chọn màu, nhìn khung lớn, thấy không
 * đổi gì, và kết luận app hỏng.
 *
 * Ô mẫu đi qua CHÍNH ffmpeg và CHÍNH `chuoiLut` mà lượt render dùng (`buildXemThuMauArgs`), nên
 * nó không thể lệch màu với file ra. Một ô mẫu vẽ bằng WebGL hay bằng một bảng chép tay thì có
 * thể, và nó sẽ lệch một cách không ai kiểm được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI Ô, KHÔNG MỘT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng bài học với hai nút «Gốc» / «Đã khử ồn» của khối TIẾNG ngay trên: một khung đã cân màu
 * nhìn MỘT MÌNH thì lúc nào cũng «có vẻ ổn». Phải có vế gốc bên cạnh mới thấy cái gì đã mất —
 * và câu Đại ca chấm là câu về DA NGƯỜI, thứ chỉ so sánh mới trả lời được.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Palette, RotateCcw, Search, Trash2, X } from 'lucide-react';
import {
  Button,
  Callout,
  ConfirmPopover,
  IconButton,
  Input,
  PopoverAnchor,
  Slider,
} from './ui';
import { cn } from './ui/cn';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
/* Giá trị ĐANG KÉO đi thẳng vào lớp xem thử qua kênh riêng, không qua store — xem `xemThuTay.ts`. */
import { keoNum, nhaNum } from './xemThuTay';
import { sourceOf } from '../store/sources';
import { chuoiMauNguon } from '../engine/mauNguon';
import { engine } from '../engine';
import { chinhMauCuaClip, lutCuongCuaClip } from '../core/fingerprint';
import { KHOA_CHINH_MAU, NHAN_CHINH_MAU, NUM_MOT_CUC } from '../engine/types';
import type { ChinhMau, KhoaChinhMau } from '../engine/types';
import { CURATED_LUTS, LUT_GROUPS, LUT_TOTAL, lutGroupOf, lutLabel } from '../../lib/lutLibrary';
import { PRESET_MAU_GOC, laPresetGoc, presetRong, truongMauCuaClip } from '../core/presetMau';
import type { VideoSegment } from '../types';

/**
 * Nấc của thanh cường độ, tính bằng phần trăm.
 *
 * NĂM chứ không MỘT: một thanh đi từng 1% cho 96 vị trí mà mắt không phân biệt nổi hai vị trí
 * cạnh nhau, và mỗi vị trí là một con dấu clip khác nhau — tức mỗi lần chạm nhẹ là một lần cả
 * clip thành «phải cắt lại». Ô 10 của con dấu làm tròn tới HAI chữ số thập phân đúng để 45% và
 * 50% vẫn là hai màu khác nhau; đổi nấc này xuống dưới 1% là phải đọc lại `lutCuongCuaClip`.
 */
const NAC_CUONG = 5;

/** Bao lâu sau lần chỉnh cuối mới đi dựng ô mẫu. Đủ để kéo hết thanh trượt mà chỉ chạy một lượt. */
const CHO_MS = 350;

/** Ô mẫu lấy khung ở đâu trong clip — 1/3 vào trong, không phải khung đầu. */
const VI_TRI_KHUNG = 1 / 3;

/**
 * CHÍN NÚM CHỈNH MÀU, THEO THỨ TỰ NGƯỜI DỰNG QUEN ĐỌC (mũi MÀU, 04/09).
 *
 * Đại ca: «phải có thêm chức năng chỉnh màu cho video, giống như của CapCut». Thứ tự dưới đây là
 * thứ tự CapCut bày, và nó không tuỳ tiện: tông (phơi sáng · tương phản) → màu (bão hoà · rực ·
 * nhiệt · sắc ám) → hai đầu dải (vùng sáng · vùng tối) → nét. Người dựng quét mắt từ trên xuống
 * và dừng ở nhóm mình cần, không phải đọc chín nhãn.
 *
 * NHÃN LÀ KHOÁ TIẾNG ANH đi qua `t()` như mọi chuỗi khác; bản Việt nằm ở `lib/i18n.cut.ts`.
 *
 * `KHOA_CHINH_MAU` (engine/types.ts) là bảng CHỦ — CẢ THỨ TỰ lẫn sĩ số tới từ nó, còn ở đây chỉ
 * có nhãn. Và nhãn là một `Record<KhoaChinhMau, string>` chứ không một mảng: thêm một núm vào
 * `ChinhMau` mà quên khai nhãn thì `tsc` ĐỎ NGAY tại đây, kèm tên núm thiếu. Một mảng chép tay
 * thì im lặng — và im lặng ở đây nghĩa là một núm con dấu vẫn băm mà Đại ca không có cửa nào bấm.
 */
/* Bảng nhãn nay ở `engine/types.ts`, cạnh chính `KHOA_CHINH_MAU` — xem chú thích tại đó về vì
   sao nó rời khỏi file component này (bảng lớp hiệu chỉnh cũng bày chín núm ấy). */
const NUM_MAU = KHOA_CHINH_MAU.map((khoa) => ({ khoa, nhan: NHAN_CHINH_MAU[khoa] }));

export function BangChonMau({ clip }: { clip: VideoSegment }) {
  const t = useT();
  const updateSegment = useStore((s) => s.updateSegment);
  const sources = useStore((s) => s.sources);

  const [dangMoBang, datDangMoBang] = useState(false);
  const [tuTim, datTuTim] = useState('');
  const [oGoc, datOGoc] = useState<string | null>(null);
  const [oMau, datOMau] = useState<string | null>(null);
  const [dangVe, datDangVe] = useState(false);
  const [loiOMau, datLoiOMau] = useState<string | null>(null);
  /* Bản nháp của thanh trượt: `onChange` chạy suốt cú kéo, và ghi thẳng vào store mỗi khung là
     ghi vào con dấu clip mỗi khung — cả timeline vẽ lại theo. Ghi vào store ở `onCommit`. */
  const [nhapCuong, datNhapCuong] = useState<number | null>(null);
  /* Bản nháp của MỘT núm màu — cùng lý do với `nhapCuong` ngay trên, và MỘT chứ không chín: một
     ngón tay kéo một núm. Giữ chín bản nháp là giữ tám giá trị không ai đang chạm, và tám chỗ để
     chúng lệch khỏi store sau một lần đổi clip. */
  const [nhapNum, datNhapNum] = useState<{ khoa: KhoaChinhMau; gia: number } | null>(null);

  const nguon = sourceOf(sources, clip);
  const duongNguon = nguon?.ref.path ?? null;
  /* MÀU NGUỒN (HM-FC-15/36): nguồn HDR hay clip ghi đè dải thì CẢ HAI vế ô mẫu đọc khung như lượt render đọc —
     CHÍNH `chuoiMauNguon`. Chuỗi (không object) nên đứng thẳng trong mảng dep. SDR không ghi đè ⇒ null. */
  const mauNguon = chuoiMauNguon({ video: nguon?.probe?.video, daiMau: clip.daiMau });
  const veDuoc = typeof engine.xemThuMau === 'function' && !!duongNguon;

  const cuong = nhapCuong ?? Math.round(lutCuongCuaClip(clip) * 100);
  const lutId = clip.lutId ?? null;

  /* CHÍN NÚM đọc qua `chinhMauCuaClip` — CHÍNH phép mà con dấu ô 18 và exporter dùng. Đọc thẳng
     `clip.mau` ở đây là mở cửa cho màn hình hiện một số mà file ra không mang (một `phoiSang: 0.4`
     tới từ file sửa tay hiện «0.4» nhưng làm tròn về 0 lúc nung). `null` = chưa núm nào khác 0. */
  const mauDaGhi = chinhMauCuaClip(clip);
  const soNumBat = mauDaGhi ? Object.keys(mauDaGhi).length : 0;
  /* NHÃN TRẠNG THÁI đọc từ CHÍNH `ChinhMau` + LUT (05/09, lỗi 2.8b của Đại ca: «Exposure +31,
     Contrast −65 mà nhãn vẫn “No colour yet”»). Bản cũ chỉ hỏi `lutId`, nên chín núm có chỉnh
     tới đâu nhãn cũng nói «chưa» — một nhãn nói dối về đúng cái nó đứng cạnh. Luật: «Chưa cân
     màu» CHỈ khi cả LUT lẫn chín núm đều trống; có LUT thì tên LUT, có núm thì đếm núm, có cả
     hai thì nối bằng « · ». */
  const nhanNum = soNumBat > 0 ? t('{n} adjusted', { n: String(soNumBat) }) : null;
  const nhanTrangThai = lutId
    ? nhanNum ? `${lutLabel(lutId)} · ${nhanNum}` : lutLabel(lutId)
    : (nhanNum ?? t('No colour yet'));
  /* Khoá phụ thuộc của hiệu ứng ô mẫu: object đổi THAM CHIẾU mỗi lần render, nên đưa thẳng nó vào
     mảng dep là dựng lại ô mẫu mỗi khung. Chuỗi thì chỉ đổi khi có số đổi. */
  const mauKhoa = mauDaGhi ? JSON.stringify(mauDaGhi) : '';

  /** Ghi MỘT núm vào store, rồi để `chinhMauCuaClip` quyết object kết quả có còn núm nào không. */
  const ghiNum = (khoa: KhoaChinhMau, gia: number) => {
    /* `null` chứ không `{}` khi mọi núm về 0: `{}` và `null` băm ra cùng ô 18 rỗng, nhưng `{}` là
       rác đi vào file dự án lần lưu sau. `null` chứ không `undefined` — zustand merge coi
       `undefined` là «không đổi trường này», nên kéo núm cuối về 0 sẽ không xoá được gì. */
    const moi = chinhMauCuaClip({ mau: { ...(mauDaGhi ?? {}), [khoa]: gia } });
    updateSegment(clip.id, { mau: moi });
  };

  /* Danh sách bày ra: khi có từ tìm thì tìm trên CẢ KHO, không chỉ trong 42 màu chọn sẵn —
     một ô tìm chỉ tìm được một phần bảng là một ô tìm nói dối. Không có từ tìm thì bày 42 màu
     chọn sẵn, và nút «tất cả» mở trọn kho theo nhóm. */
  const [bayHet, datBayHet] = useState(false);
  /** «Nhãn · nhóm» cho tooltip một dòng — id luôn thuộc `LUT_GROUPS` (danh sách dựng từ đó). */
  const nhanVaNhom = (id: string) => {
    const nhom = lutGroupOf(id);
    return nhom ? `${lutLabel(id)} · ${t(nhom.title)}` : lutLabel(id);
  };
  const danhSach = useMemo(() => {
    const tu = tuTim.trim().toLowerCase();
    const moiId = LUT_GROUPS.flatMap((g) => g.files.map((f) => `${g.dir}/${f}`));
    if (tu) return moiId.filter((id) => lutLabel(id).toLowerCase().includes(tu)).slice(0, 200);
    return bayHet ? moiId : CURATED_LUTS.slice();
  }, [tuTim, bayHet]);

  /* ── Ô MẪU ──────────────────────────────────────────────────────────────────────────────
     Chạy lại khi ĐỔI CLIP, ĐỔI MÀU hay ĐỔI CƯỜNG ĐỘ (giá trị đã ghi, không phải bản nháp), và
     chỉ sau `CHO_MS` — kéo thanh trượt qua 20 nấc mà dựng 20 lượt ffmpeg là máy đứng hình.
     `huy` chặn một lượt cũ về sau ghi đè lượt mới: hai lượt ffmpeg không hứa về thứ tự. */
  const clipId = clip.id;
  const startTime = clip.startTime;
  const endTime = clip.endTime;
  const cuongDaGhi = lutCuongCuaClip(clip);
  const dangChay = useRef(0);
  useEffect(() => {
    /* CỬA MỞ CHO CẢ HAI: có LUT, HOẶC có núm chỉnh màu khác 0. Trước mũi MÀU cửa này chỉ hỏi
       `lutId`, nên chín núm sẽ không có chỗ nào xem thử — mà khung xem lớn thì không áp được
       chúng (kiến trúc, xem đầu file). Một tính năng chỉnh màu không có chỗ xem thử là một tính
       năng người dựng chỉnh mù rồi render ra mới biết. */
    if (!veDuoc || !duongNguon || (!lutId && !mauKhoa)) {
      datOGoc(null);
      datOMau(null);
      datLoiOMau(null);
      return;
    }
    const luot = ++dangChay.current;
    const hen = setTimeout(async () => {
      datDangVe(true);
      datLoiOMau(null);
      try {
        const at = startTime + Math.max(0, endTime - startTime) * VI_TRI_KHUNG;
        const goc = await engine.xemThuMau!({
          inputPath: duongNguon,
          atSec: at,
          lutId: null,
          cuongDo: 1,
          /* Vế GỐC không mang núm nào — nó là thứ để SO SÁNH, và một vế gốc đã cân màu thì cả cặp
             ô mẫu không trả lời được câu nào. */
          mau: null,
          mauNguon,
        });
        const mau = await engine.xemThuMau!({
          inputPath: duongNguon,
          atSec: at,
          lutId,
          cuongDo: cuongDaGhi,
          /* Dựng lại từ CHUỖI dep, không đọc `mauDaGhi` của closure: hai thứ luôn bằng nhau, và
             đọc từ dep là điều duy nhất `react-hooks/exhaustive-deps` chứng minh được. */
          mau: mauKhoa ? (JSON.parse(mauKhoa) as ChinhMau) : null,
          mauNguon,
        });
        if (dangChay.current !== luot) return; // một lượt mới đã chạy — bỏ kết quả cũ
        datOGoc(goc);
        datOMau(mau);
      } catch (e) {
        if (dangChay.current !== luot) return;
        datLoiOMau(e instanceof Error ? e.message : String(e));
      } finally {
        if (dangChay.current === luot) datDangVe(false);
      }
    }, CHO_MS);
    return () => clearTimeout(hen);
  }, [veDuoc, duongNguon, lutId, cuongDaGhi, mauKhoa, clipId, startTime, endTime, mauNguon]);

  /* Đổi clip là vứt bản nháp thanh trượt: nó thuộc về clip cũ. */
  useEffect(() => {
    datNhapCuong(null);
    datNhapNum(null);
  }, [clipId]);

  const chonMau = (id: string) => {
    /* Bấm lại đúng ô đang chọn là BỎ màu — cùng idiom với mọi bảng chọn có trạng thái trong app,
       và nó tiết kiệm một nút «bỏ màu» thứ hai. `null` chứ không `undefined`: zustand merge coi
       `undefined` là «không đổi trường này», nên bỏ màu sẽ không bỏ được gì. */
    if (clip.lutId === id) updateSegment(clip.id, { lutId: null, lutCuong: null });
    else updateSegment(clip.id, { lutId: id, lutCuong: clip.lutCuong ?? 1 });
  };

  /* Nhãn «Màu» + chấm «?» là `SectionLabel` của bảng thuộc tính (chuẩn hoá 04/09) — khối này
     chỉ là THÂN của section ấy, không mang nhãn riêng để khỏi in hai lần cùng một chữ. */
  return (
    <div className="flex flex-col gap-2">
        {/* HÀNG TRẠNG THÁI: màu đang chọn, và cửa mở bảng. */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={lutId ? 'secondary' : 'ghost'}
            icon={<Palette />}
            onClick={() => datDangMoBang((v) => !v)}
            data-lut-open
            className="min-w-0 flex-1 justify-start"
          >
            <span className="truncate">{nhanTrangThai}</span>
          </Button>
          {lutId && (
            <Button
              size="sm"
              variant="ghost"
              icon={<X />}
              aria-label={t('Remove colour')}
              onClick={() => updateSegment(clip.id, { lutId: null, lutCuong: null })}
            />
          )}
        </div>

        {/* Khay chìm bằng TONE STEP, không viền — LUAT-GIAO-DIEN §4: không hairline trong thẻ. */}
        {dangMoBang && (
          <div className="rounded-control bg-sunken p-2">
            <div className="mb-2 flex items-center gap-2">
              <Search className="size-3.5 shrink-0 text-ink-soft" />
              <Input
                size="sm"
                type="text"
                value={tuTim}
                onChange={(e) => datTuTim(e.target.value)}
                placeholder={t('Search {count} colours', { count: String(LUT_TOTAL) })}
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {danhSach.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => chonMau(id)}
                  data-lut-item={id}
                  /* Tên NHÓM ở tooltip — cùng khuôn hàng LUT bên Retouch (`LutPanel`: «nhãn · nhóm»), để
                     tám look «Cưới & Chân dung» đứng đầu danh sách vẫn nói được chúng thuộc bộ nào
                     mà không thêm tiêu đề nhóm chen vào khay 256 px (HM-FC-03). */
                  title={nhanVaNhom(id)}
                  className={cn(
                    'block w-full truncate rounded-control px-2 py-1 text-left text-body transition-colors hover:bg-surface',
                    id === lutId ? 'text-ink' : 'text-ink-soft',
                  )}
                >
                  {lutLabel(id)}
                </button>
              ))}
              {danhSach.length === 0 && (
                <p className="px-2 py-1 text-caption text-ink-soft">{t('No colour matches that.')}</p>
              )}
            </div>
            {!tuTim && (
              <Button size="sm" variant="ghost" className="w-full" onClick={() => datBayHet((v) => !v)}>
                {/* Hai khoá này đã sống sẵn trong từ điển từ tab LUT bên Retouch — dùng lại
                    thay vì khai hai khoá mới cùng nghĩa (từ điển là MỘT object literal, khai
                    trùng chữ tiếng Anh là `tsc` đỏ TS1117, và khai một chữ khác cùng nghĩa là
                    hai bản dịch để lệch nhau). */}
                {bayHet ? t('Show fewer') : t('Show all ({count})', { count: String(LUT_TOTAL) })}
              </Button>
            )}
          </div>
        )}

        {lutId && (
          <Slider
            label={t('Strength')}
            value={cuong}
            min={NAC_CUONG}
            max={100}
            step={NAC_CUONG}
            format={(v) => `${v}%`}
            onChange={(v) => {
              datNhapCuong(v);
              keoNum({ clipId: clip.id, nhom: 'lut', gia: v / 100 });
            }}
            onCommit={(v) => {
              datNhapCuong(null);
              nhaNum();
              updateSegment(clip.id, { lutCuong: v / 100 });
            }}
          />
        )}

        {/*
          CHÍN NÚM CHỈNH MÀU HIỆN THẲNG — không còn `Disclosure` (05/09, lỗi 2.8c: «các control
          màu bị giấu trong mục gập Colour adjust / Not adjusted»).

          Bản 04/09 gập chúng lại với lý lẽ «cột phải 700 px, chín thanh mở sẵn đẩy ô mẫu ra khỏi
          màn». Đại ca thử và kết luận ngược: một nhóm tên là «Màu» mà mở ra chỉ thấy một nút
          «Chỉnh màu · Chưa chỉnh» là một nhóm phải bấm thêm một lần mới biết nó làm được gì —
          CapCut bày chín thanh ngay, và cột thì CUỘN được. Thứ tự đọc từ trên xuống là đúng thứ
          tự file ra được dựng: màu phim (LUT) đã ở hàng đầu, chín núm ở đây, ô mẫu dưới, và
          «Đặt lại màu» ở cuối cùng để không nhầm với «×» bỏ LUT ở hàng đầu (hai quyết định).
          `data-clip-mau-num` giữ nguyên tên hook cho gate/UI khác gọi.
        */}
        <div className="flex flex-col gap-2" data-clip-mau-num>
          {NUM_MAU.map(({ khoa, nhan }) => {
            const motCuc = NUM_MOT_CUC.includes(khoa);
            return (
              <Slider
                key={khoa}
                label={t(nhan)}
                data-clip-mau={khoa}
                kind={motCuc ? 'unipolar' : 'bipolar'}
                value={nhapNum?.khoa === khoa ? nhapNum.gia : (mauDaGhi?.[khoa] ?? 0)}
                onChange={(v) => {
                  datNhapNum({ khoa, gia: v });
                  /* Khung xem lớn đổi THEO TAY: kênh `xemThuTay` báo lớp xem thử tối đa một
                     lần mỗi khung màn hình; store vẫn chỉ nhận giá trị ở `onCommit`. */
                  keoNum({ clipId: clip.id, nhom: 'mau', khoa, gia: v });
                }}
                onCommit={(v) => {
                  datNhapNum(null);
                  nhaNum();
                  ghiNum(khoa, v);
                }}
              />
            );
          })}
        </div>

        {/* Hệ quả «sẽ nén lại» là MỘT dòng trạng thái ở header bảng thuộc tính (2.7), không lặp ở đây. */}
        {(lutId || soNumBat > 0) && veDuoc && (
          <div className="space-y-1">
            <div className="grid grid-cols-2 gap-1">
              <OMau nhan={t('Original')} src={oGoc} dangVe={dangVe} />
              <OMau nhan={t('With colour')} src={oMau} dangVe={dangVe} />
            </div>
            {/* DÒNG CHỮ BẮT BUỘC. Xoá nó là biến ô mẫu thành một kiểu nói dối
                khác; gate `check:cut:lut` phép 6 canh sự có mặt của nó.
                12/09 — SỬA CHÍNH CÂU TIẾNG ANH. Từ 04/09 khung xem lớn ĐÃ CÓ xem thử màu
                (WebGL2, xấp xỉ ~2/255), nên câu «the player does NOT show this colour» đã sai
                suốt tám ngày; chỉ bản VI được sửa cho đúng. Chú thích cũ ở đây tự khai lý do
                giữ câu sai: «khoá tiếng Anh giữ nguyên (gate soi chữ ấy)» — tức một CỔNG đang
                ép một lời nói dối ở lại trên màn. Nay câu Anh nói đúng cái đang xảy ra, khoá
                đổi theo, và gate hỏi bằng `translate` chứ không soi chuỗi trong một file cụ thể.
                05/09: lớp WebGL ấy chỉ sống trong bản cài khi thẻ `<video>` xin CORS — xem chú
                thích `crossOrigin` ở VideoPlayer. */}
            <p className="text-caption text-ink-soft">
              {t('The player above previews this colour only roughly. These two swatches are the real colour of the exported file.')}
            </p>
          </div>
        )}

        {/* Bản web không dựng được ô mẫu (không có ffmpeg). Nói thẳng chứ không im lặng: chín núm
            vẫn ghi vào file dự án và vẫn nung lúc render, chỉ là ở đây không xem thử được. */}
        {(lutId || soNumBat > 0) && !veDuoc && (
          <p className="text-caption text-ink-soft">{t('This build cannot draw the colour swatch. The colour is still applied when the clip is written.')}</p>
        )}

        {loiOMau && (
          <Callout tone="error" size="sm" title={t('The colour swatch could not be made')}>
            {loiOMau}
          </Callout>
        )}

        {/* ĐẶT LẠI MÀU — cuối nhóm, cùng chỗ với «Đặt lại da» của nhóm Da ngay trên. */}
        <Button
          size="sm"
          variant="ghost"
          icon={<RotateCcw />}
          className="w-full"
          disabled={soNumBat === 0}
          data-clip-mau-reset
          /* `null`, không `{}`: xem `ghiNum`. Nút này KHÔNG đụng LUT — hai thứ đứng cạnh nhau
             nhưng là hai quyết định, và một nút «đặt lại» nuốt luôn màu vừa chọn là một nút
             người ta học cách không bấm. Bỏ LUT là nút «×» ở hàng đầu. */
          onClick={() => updateSegment(clip.id, { mau: null })}
        >
          {t('Reset colour')}
        </Button>

        {/* PRESET MÀU — mục CUỐI CÙNG của khối, đúng chỗ mà `PresetSection` đứng ở mọi tab
            Retouch. Sau «Đặt lại màu» chứ không trước: hai nút phá (× bỏ LUT ở hàng đầu, Đặt lại
            màu ở đây) vẫn cách xa nhau như quyết định 05/09 đã chốt. */}
        <KhayPreset clip={clip} />
    </div>
  );
}

/**
 * KHAY PRESET MÀU.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO NÓ LÀ MỘT KHAY GẬP, KHÔNG PHẢI MỘT DANH SÁCH MỞ SẴN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chín núm màu ngay trên CỐ Ý mở sẵn (lỗi 2.8c của Boss: «control màu bị giấu trong mục gập»).
 * Khay này thì ngược lại, và không mâu thuẫn: chín núm là thứ người dựng đến khối «Màu» để tìm,
 * còn preset là thứ họ đi tìm KHI ĐÃ CÓ một bộ để cất — mười hai hàng tên bày sẵn dưới chín
 * thanh trượt đẩy cặp ô mẫu (thứ phải nhìn để cân màu) ra khỏi màn hình. Cùng lý lẽ với khay
 * chọn LUT ở hàng đầu, và cùng một cử chỉ mở.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẤM MỘT PRESET KHI ĐANG CHỌN NHIỀU CLIP THÌ ĂN CẢ VÙNG — VÀ PHẢI NÓI RA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `applyMauPreset` theo đúng cử chỉ mà `setSegmentColor` (chuột phải đổi màu clip) đã dạy: clip
 * đang nằm trong vùng chọn nhiều thì cả vùng ăn theo, MỘT bước hoàn tác. Bên Retouch việc này
 * cần một nút chồng-ảnh RIÊNG vì ở đó «ảnh đang mở» và «vùng chọn ở dải phim» là hai thứ khác
 * nhau; ở Fast Cut bảng thuộc tính LUÔN nói về clip đang chọn, nên một nút thứ hai làm gần y
 * việc của nút thứ nhất chỉ để người dùng đoán chúng khác gì.
 * Đổi lại, dòng chữ đếm số clip là BẮT BUỘC: một cú bấm sửa ba mươi clip mà không có gì báo
 * trước là đúng loại lỗi người ta chỉ phát hiện ở lượt render.
 */
function KhayPreset({ clip }: { clip: VideoSegment }) {
  const t = useT();
  const mauPresets = useStore((s) => s.mauPresets);
  const saveMauPreset = useStore((s) => s.saveMauPreset);
  const deleteMauPreset = useStore((s) => s.deleteMauPreset);
  const applyMauPreset = useStore((s) => s.applyMauPreset);
  const selectedIds = useStore((s) => s.selectedSegmentIds);

  const [mo, datMo] = useState(false);
  const [ten, datTen] = useState('');
  /** Preset nào đang mở hộp «xoá thật không?» — `null` = không cái nào (khuôn `PresetSection`). */
  const [hoiXoa, datHoiXoa] = useState<string | null>(null);

  /* Có gì để lưu không, hỏi bằng CHÍNH phép mà store hỏi lúc lưu: hai phép kiểm khác nhau ở hai
     đầu là một nút Lưu sáng đèn rồi bấm không ra gì. */
  const truong = truongMauCuaClip(clip);
  const khongCoGi = presetRong(truong);
  const soChon = selectedIds.includes(clip.id) ? selectedIds.length : 1;
  const tong = PRESET_MAU_GOC.length + mauPresets.length;

  const luu = () => {
    saveMauPreset(clip.id, ten);
    datTen('');
  };

  return (
    <div className="flex flex-col gap-2" data-clip-preset>
      <Button
        size="sm"
        variant="ghost"
        icon={<Bookmark />}
        onClick={() => datMo((v) => !v)}
        data-preset-open
        className="min-w-0 justify-start"
      >
        <span className="truncate">{t('Colour presets')}</span>
        <span className="ml-auto text-caption tabular-nums text-ink-mute">{tong}</span>
      </Button>

      {mo && (
        /* Khay chìm bằng TONE STEP, không viền — LUAT-GIAO-DIEN §4, cùng khuôn khay chọn LUT ở trên. */
        <div className="flex flex-col gap-2 rounded-control bg-sunken p-2">
          {soChon >= 2 && (
            <p className="text-caption text-ink-soft">
              {t('Applies to all {n} selected clips.', { n: String(soChon) })}
            </p>
          )}

          <div className="max-h-56 overflow-y-auto">
            {[...PRESET_MAU_GOC, ...mauPresets].map((p) => {
              const goc = laPresetGoc(p.id);
              // Preset đóng kèm mang KHOÁ tiếng Anh (xem `core/presetMau.ts`); tên người dùng gõ
              // là chữ của họ và không bao giờ được đem đi dịch.
              const nhan = goc ? t(p.ten) : p.ten;
              return (
                <div key={p.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => applyMauPreset(p.id, clip.id)}
                    data-preset-mau={p.id}
                    title={nhan}
                    className="block min-w-0 flex-1 truncate rounded-control px-2 py-1 text-left text-body text-ink-soft transition-colors hover:bg-surface hover:text-ink"
                  >
                    {nhan}
                  </button>
                  {!goc && (
                    <PopoverAnchor
                      popover={
                        hoiXoa === p.id ? (
                          <ConfirmPopover
                            title={t('Delete preset «{name}»?', { name: p.ten })}
                            /* Cùng câu cảnh báo với Retouch và vì cùng một lẽ: preset không nằm
                               trong ngăn xếp hoàn tác của timeline (nó là thiết lập MÁY), nên ⌘Z
                               sau cú xoá này không trả lại gì. */
                            detail={t('This preset is removed from this machine. Undo does not bring it back.')}
                            confirmLabel={t('Delete')}
                            cancelLabel={t('Cancel')}
                            onCancel={() => datHoiXoa(null)}
                            onConfirm={() => {
                              datHoiXoa(null);
                              deleteMauPreset(p.id);
                            }}
                          />
                        ) : null
                      }
                      onDismiss={() => datHoiXoa(null)}
                    >
                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label={t('Delete preset «{name}»', { name: p.ten })}
                        onClick={() => datHoiXoa((cur) => (cur === p.id ? null : p.id))}
                      >
                        <Trash2 />
                      </IconButton>
                    </PopoverAnchor>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Input
              size="sm"
              type="text"
              value={ten}
              onChange={(e) => datTen(e.target.value)}
              placeholder={t('Preset name')}
              disabled={khongCoGi}
              /* Enter lưu — người vừa gõ xong một cái tên không có lý do gì phải với chuột. */
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ten.trim() && !khongCoGi) luu();
              }}
            />
            <Button size="sm" variant="secondary" disabled={khongCoGi || !ten.trim()} onClick={luu}>
              {t('Save')}
            </Button>
          </div>

          {khongCoGi && (
            <p className="text-caption text-ink-soft">
              {t('Nothing to save yet — pick a colour or move a knob first.')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Một nửa của cặp ô mẫu. Giữ đúng khung khi chưa có ảnh, không thì cả khối nhảy mỗi lượt vẽ. */
function OMau({ nhan, src, dangVe }: { nhan: string; src: string | null; dangVe: boolean }) {
  return (
    <figure className="m-0">
      <div className="flex aspect-video items-center justify-center overflow-hidden rounded-control bg-sunken">
        {src ?
          <img src={src} alt={nhan} className="h-full w-full object-cover" />
        : <span className="text-caption text-ink-soft">{dangVe ? '…' : ''}</span>}
      </div>
      <figcaption className="mt-0.5 text-caption text-ink-soft">{nhan}</figcaption>
    </figure>
  );
}
