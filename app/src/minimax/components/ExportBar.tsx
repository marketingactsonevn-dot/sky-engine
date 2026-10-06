/**
 * CỤM NÚT BÊN PHẢI HEADER KHI ĐANG Ở WORKSPACE MINIMAX — «ĐƯA VIDEO RA KHỎI APP».
 *
 * (Điểm 4 của đợt phản hồi Đại ca 28/08 sau khi duyệt UI.) Trước bản này ổ `actions` của MiniMax
 * chỉ cắm ba nút cách-nhìn, và mọi việc dính tới output nằm rải trong thân: Library có nút Open,
 * tab Settings có thư mục xuất. Người dùng vừa sinh xong một video phải đi tìm hai chỗ khác nhau
 * để đưa nó ra ngoài — trong khi ở CẢ BA workspace kia, hành động cuối cùng của một phiên làm
 * việc luôn nằm SÁT MÉP PHẢI header (Retouch: icon lưu + EXPORT; Cut: STOP + START_RENDER).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GENERATE Ở LẠI TRONG THÂN — ĐÂY KHÔNG PHẢI NÚT THỨ HAI CỦA NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Sinh video là việc CÓ NGỮ CẢNH (prompt, mode, ảnh mốc, preset đang chọn ngay bên trên nó),
 * nên `GenerateControls` không nhúc nhích. Thanh này chỉ làm nốt vế thứ hai: video ĐÃ có rồi
 * thì đưa nó ra ngoài. Hai việc, hai chỗ, không cái nào là bản sao của cái kia.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «XUẤT» Ở ĐÂY LÀ GÌ — VÀ VÌ SAO KHÔNG PHẢI MỘT LƯỢT CHÉP FILE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khác Retouch (engine dựng ảnh mới lúc bấm EXPORT), MiniMax GHI THẲNG file .mp4 hoàn chỉnh vào
 * thư mục xuất ngay khi lượt chạy xong — không có bước «kết xuất lại» nào để mà chạy. Việc còn
 * thiếu duy nhất là TRAO nó cho phần còn lại của máy. Đường thi hành CÓ THẬT cho việc đó là
 * `minimax_open_output_folder` (lộ file trong Finder, kéo thẳng sang app khác) — đúng một lệnh
 * đã đăng ký trong `generate_handler!`. Một nút «chép sang thư mục khác» sẽ cần một lệnh Rust
 * chưa tồn tại, nên nó KHÔNG được vẽ ở đây: một nút hứa việc không ai thi hành được còn tệ hơn
 * không có nút (§I-9 — đoán bừa là nói dối).
 *
 * ĐÍCH CỦA NÚT là bản ghi MỚI NHẤT CÒN TRÊN ĐĨA: `library` đã xếp mới-trước (dựng từ `history`
 * VÀ sổ phóng to — `libraryTuNguon` sắp theo `createdAt` giảm dần xuyên hai sổ, nên «mới nhất»
 * ở đây tính cả một bản vừa phóng to xong, đúng thứ người dùng vừa làm ra),
 * `missingOutputIds` là kết quả probe thật của historyService —
 * nên một video đã bị dời/xoá ngoài Finder không bao giờ được chọn làm đích.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG CÓ CHIP ĐẾM TRÊN NÚT NÀY — GỠ 12/09, VÀ ĐÂY LÀ MỘT QUYẾT ĐỊNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nút từng đeo một `<Chip>` in `xuatDuoc.length`, chép khuôn nút EXPORT của Retouch. Ở Retouch
 * con số ấy ĐÚNG là số ảnh sắp được xuất; ở đây nó nói dối: `onClick` chỉ đưa ra ĐÚNG MỘT file
 * (`xuatDuoc[0]`, bản mới nhất). Một con số trong ô `trailing` của một nút hành động được đọc
 * theo đúng một nghĩa — «nút này sẽ xử lý ngần ấy thứ» — nên thấy «12» thì người dùng chờ Finder
 * mở ra với 12 file được chọn sẵn để kéo sang Final Cut, và nhận đúng một.
 *
 * KHÔNG đổi chip thành nhãn chữ («mới nhất»): `title` dưới đây ĐÃ nêu đích danh tên file sẽ được
 * đưa ra, nên một nhãn nữa là chữ thừa phải trả tiền một khoá i18n. Và không làm nút tô sáng cả
 * N file: `library` KHÔNG có ranh giới dự án (trần 100+100 xuyên nhiều tuần), nên một nút tô sáng
 * 200 file của ba tháng còn dối hơn tô sáng một file — muốn xuất cả lô thì phải bắt đầu từ CHỌN
 * LÔ trong Thư viện, không phải từ một nút header không có ô chọn.
 * Sự thật «thư viện có N video» vẫn sống ĐÚNG MỘT CHỖ: chip đếm của dải đáy (`MiniMaxFooter`),
 * nơi nó là một con số trong SỔ chứ không phải lời hứa của một nút — hai vật về một, đúng luật.
 *
 * Ngoài vỏ Tauri (bản web/gate jsdom) nút MỜ kèm lý do thật — cùng lệ với Library/Settings, chứ
 * không ẩn: khung không được nhảy (§I-10).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HỘP THIẾT LẬP XUẤT — CÙNG HAI CÁI NÚT CỦA TAB SETTINGS, KHÔNG PHẢI MỘT SỰ THẬT THỨ HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nó đọc `outputDir` từ chính store và gọi đúng hai service mà `SettingsPanel` gọi
 * (`chooseOutputDir` → picker + persist bên Rust · `openOutput()` → Finder). Không có tuỳ chọn
 * nào được BỊA thêm: khổ/định dạng/tên file của MiniMax do engine H3 quyết trong lúc sinh, và
 * một ô «định dạng xuất» ở đây sẽ là một ô không nối vào đâu cả.
 *
 * Đặt cạnh nút EXPORT đúng luật cụm 3 của Retouch: icon thiết lập ĐỨNG CÁCH nút xuất, và một
 * vạch ngăn nói rằng hai nút bên phải nó là MỘT CẶP.
 *
 * HEADER HẸP (04/09): ba nút cách-nhìn tự gom vào «…» bên trong `<HeaderViewControls>`
 * khi `useHeaderHep()` bật. Nút thiết lập xuất Ở LẠI thanh vì nó mở popover — popover trong
 * popover là chỗ hỏng (cùng lý do cụm Retouch giữ nút «trang trắng» ngoài «…»). Nút EXPORT thì
 * không bao giờ được gom, và `shrink-0` trên vỏ là lời thề ấy.
 */
import React from 'react';
import type { ReactNode } from 'react';
import { FolderOpen, FolderSearch, HardDrive, Save } from 'lucide-react';
import { Button, Divider, IconButton, PopoverAnchor } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { isTauri } from '../host';
import { openOutput } from '../services/generateService';
import { chooseOutputDir } from '../services/historyService';
import { useStore } from '../store/useStore';
import { DEFAULT_OUTPUT_DIR } from './SettingsPanel';

export interface MiniMaxExportBarProps {
  /** `<HeaderViewControls/>` của host — Control Center · ngôn ngữ · sáng/tối, đứng trước vạch
      ngăn y như ở Retouch/Cut. */
  viewControls?: ReactNode;
}

export function MiniMaxExportBar({ viewControls }: MiniMaxExportBarProps) {
  const t = useT();
  /* Một selector một trường, TRẢ THẲNG tham chiếu trong store (không `.filter` trong selector —
     một mảng mới mỗi lượt là React #185). Lọc nằm trong useMemo dưới đây. */
  const library = useStore((s) => s.library);
  const missingOutputIds = useStore((s) => s.missingOutputIds);
  const outputDir = useStore((s) => s.outputDir);
  const trongVo = isTauri();

  const [moThietLap, setMoThietLap] = React.useState(false);
  const dongThietLap = React.useCallback(() => setMoThietLap(false), []);

  /* Video CÒN TRÊN ĐĨA, mới trước. Đích của nút là phần tử đầu — «cái vừa xong». */
  const xuatDuoc = React.useMemo(
    () => library.filter((v) => !missingOutputIds.includes(v.id)),
    [library, missingOutputIds],
  );
  const dich = xuatDuoc[0] ?? null;

  /* Vì sao nút tắt, theo thứ tự người dùng phải chữa. `null` = bấm được. */
  const lyDoTat =
    dich === null
      ? library.length === 0
        ? t('Nothing to export yet — generate a video first; Export then hands the finished file to Finder.')
        : t('Every finished video was moved or deleted outside SKY — there is nothing left to hand out.')
      : !trongVo
        ? t('Available in the desktop app.')
        : null;

  const duongXuat = outputDir ?? DEFAULT_OUTPUT_DIR;

  return (
    <div className="flex shrink-0 items-center gap-2">
      {viewControls}

      {/* ── CỤM «ĐƯA VIDEO RA KHỎI APP» — sát mép phải, sau một vạch ngăn ─────────────────── */}
      <Divider orientation="vertical" className="mx-1" />

      {/* `z-50` cùng lý do với bảng lịch sử của Header: thân và header là hai khối TĨNH cạnh
          nhau, một popover không z-index sẽ bị thân vẽ đè lên. */}
      <PopoverAnchor
        className="z-50"
        onDismiss={dongThietLap}
        popover={
          moThietLap ? (
            <div className="flex flex-col gap-3">
              <p className="text-body-md text-ink">{t('Video export settings')}</p>

              <div className="flex flex-col gap-2">
                <div className="text-label text-ink-soft">{t('OUTPUT FOLDER')}</div>
                {/* Cùng hình dạng ô đường dẫn của tab Settings: nền lõm, chữ mono, cắt bằng
                    ellipsis và giữ bản đầy đủ trong tooltip — hộp chỉ rộng 256px. */}
                <div className="flex h-control-md min-w-0 items-center gap-2 rounded-control bg-sunken px-3">
                  <HardDrive className="size-4 shrink-0 text-ink-soft" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-mono text-ink" title={duongXuat}>
                    {duongXuat}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<FolderSearch />}
                    disabled={!trongVo}
                    title={
                      trongVo
                        ? t('Pick a different folder for finished videos — the app remembers it across restarts.')
                        : t('Available in the desktop app.')
                    }
                    onClick={() => void chooseOutputDir()}
                  >
                    {t('Change…')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<FolderOpen />}
                    disabled={!trongVo}
                    title={
                      trongVo
                        ? t('Opens the MiniMax output folder in Finder.')
                        : t('Available in the desktop app.')
                    }
                    onClick={() => void openOutput()}
                  >
                    {t('Open folder')}
                  </Button>
                </div>
              </div>

              {/* Nói THẲNG nút EXPORT sẽ đụng file nào — nút xuất ngay, không hỏi gì. */}
              <p className="text-caption text-ink-soft">
                {dich !== null
                  ? t('Export shows the newest finished video ({file}) in Finder. The file itself stays in this folder.', {
                      file: dich.fileName,
                    })
                  : t('Finished videos are written here. Export then shows the newest one in Finder.')}
              </p>
            </div>
          ) : null
        }
      >
        <IconButton
          variant="secondary"
          aria-label={t('Video export settings')}
          title={t('Video export settings — where finished videos are written, and what Export hands out')}
          onClick={() => setMoThietLap((v) => !v)}
          className={moThietLap ? 'border-brand-line bg-brand-tint text-brand' : undefined}
        >
          <Save />
        </IconButton>
      </PopoverAnchor>

      {/* NÚT CHÍNH DUY NHẤT của thanh này — nhãn `text-label` (11px caps), KHÔNG con số nào
          trên mặt (xem khối «không có chip đếm» ở đầu file). */}
      <Button
        variant="primary"
        className="text-label"
        disabled={lyDoTat !== null}
        onClick={() => {
          if (dich !== null) void openOutput(dich.outputPath);
        }}
        title={
          lyDoTat ??
          t('Show {file} in Finder — the newest finished video, ready to drag into another app.', {
            file: dich?.fileName ?? '',
          })
        }
      >
        {t('EXPORT')}
      </Button>
    </div>
  );
}
