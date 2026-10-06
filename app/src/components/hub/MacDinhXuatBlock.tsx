/**
 * MẶC ĐỊNH XUẤT ẢNH — tab «Mặc định» của Config Hub Retouch (05/09, feedback vòng 3 mục 2).
 *
 * =================================================================================================
 * VÌ SAO KHỐI NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG ĐẺ RA MỘT STATE NÀO
 * =================================================================================================
 * Nhóm `export` của sổ đăng ký khai bốn tham số (`export_dir` · `export_suffix` · `export_format` ·
 * `export_quality`) với `source="literal:…"` — nghĩa là engine CHƯA có chỗ lưu chúng, và vì thế
 * nhóm ấy có 0 núm và rơi vào câu «chưa kê: 9 nhóm» của Hub. Nhưng ba trong bốn thứ đó ĐÃ CÓ chỗ
 * lưu THẬT ở phía app từ 22/08: `retouch.exportPrefs.v1` (`lib/exportPrefs.ts`), nơi hộp thoại
 * Xuất và ⌘E cùng đọc. Luật (a) của Đại ca nói thẳng phải làm gì với ca này: **bày ra ở đúng mục
 * của Hub, DÙNG CHUNG một nguồn sự thật, không nhân đôi trạng thái**.
 *
 * Nên ở đây không có `useState` nào cho giá trị: mọi thứ đọc từ `useStore` và ghi bằng
 * `setOutputDir` / `setExportSettings` — đúng hai hàm mà hộp thoại Xuất gọi, và chính chúng gọi
 * `persistExportPrefs`. Hệ quả kiểm được: đổi ở đây rồi mở hộp Xuất là thấy ngay, không phải
 * «áp dụng»; và ⌘E (xuất thẳng, không hộp thoại) đi theo luôn.
 *
 * BA THỨ CỐ Ý KHÔNG CÓ Ở ĐÂY:
 *   · «đuôi tên file» — nó thuộc `lib/exportName.ts` (khuôn tên có `{stem}/{customer}/{at}`), một
 *     khuôn chuỗi chứ không phải một hậu tố; bày một ô «hậu tố» ở đây là dựng nguồn sự thật thứ hai
 *     cho cùng một cái tên file. Hộp thoại Xuất là nơi nó sống.
 *   · khổ ảnh / «Nhanh» / «kèm design» — chúng là lựa chọn của TỪNG LÔ, và hộp thoại Xuất đã nhớ
 *     chúng qua cùng khoá ấy. Hub giữ những thứ người ta đặt MỘT LẦN cho cả studio.
 *   · TIFF chỉ hiện khi engine công bố cờ `tiff16` — một lựa chọn bấm vào rồi bị âm thầm hạ về JPG
 *     là một lựa chọn nói dối (cùng luật với hộp thoại Xuất).
 */
import React from 'react';

import { Callout, Field, PathField, SegmentedControl, Slider } from '../ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../../store/useStore';
import { pickExportFolder } from '../../lib/api';
import { isDesktop } from '../../lib/pick';
import type { ExportFormat } from '../../lib/types';

export function MacDinhXuatBlock() {
  const t = useT();
  /* Selector trả NGUYÊN THUỶ (check:selectors): mỗi khoá một lời gọi, không gom thành object. */
  const outputDir = useStore((s) => s.outputDir);
  const setOutputDir = useStore((s) => s.setOutputDir);
  const format = useStore((s) => s.exportSettings.format);
  const quality = useStore((s) => s.exportSettings.quality);
  const setExportSettings = useStore((s) => s.setExportSettings);
  const pushToast = useStore((s) => s.pushToast);
  const coTiff = useStore((s) => (s.health?.features ?? []).includes('tiff16'));

  /* Kéo thanh = xem thử theo tay; ghi store ở `onCommit`. Ở đây «xem thử» chỉ là con số trên
     nhãn, nên bản nháp giữ tại chỗ và thả tay mới ghi — cùng luật với chín núm màu (§Q6). */
  const [keo, setKeo] = React.useState<number | null>(null);

  /* Hai đường chọn thư mục, y nguyên `GalleryDialog.chonThuMuc`: bản cài đi plugin-dialog, bản
     web nhờ engine bày hộp thoại vì webview cố tình giấu đường dẫn tuyệt đối. */
  const chonThuMuc = React.useCallback(() => {
    void (async () => {
      if (isDesktop()) {
        const { open: openDialog } = await import('@tauri-apps/plugin-dialog');
        const dir = await openDialog({ directory: true, multiple: false });
        if (typeof dir === 'string') setOutputDir(dir);
        return;
      }
      try {
        const r = await pickExportFolder();
        if (r.path) setOutputDir(r.path);
      } catch {
        pushToast('error', t('This engine build cannot open a folder picker — type the path instead.'));
      }
    })();
  }, [setOutputDir, pushToast, t]);

  const dsDinhDang: { value: ExportFormat; label: string; title: string }[] = [
    { value: 'jpg', label: 'JPEG', title: t('Smallest files — the studio default') },
    { value: 'png', label: 'PNG', title: t('Lossless, keeps transparency — much larger files') },
    ...(coTiff
      ? [{ value: 'tiff' as ExportFormat, label: 'TIFF', title: t('16-bit, for print and further editing') }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <PathField
        label={t('Output folder')}
        path={outputDir ?? ''}
        /* Ô rỗng nói NGẮN cái engine sẽ làm, không giảng: `pipeline._thu_muc_mac_dinh()` ghi ra
           Desktop khi lô không kèm `outputDir`. */
        placeholder={t('Desktop')}
        info={t('Where every batch lands unless the Export dialog says otherwise. The same setting ⌘E uses, so it is worth setting once.')}
        onChange={chonThuMuc}
        changeLabel={t('Change…')}
      />
      <Field label={t('File format')}>
        <SegmentedControl
          fullWidth
          size="sm"
          className="text-label"
          aria-label={t('File format')}
          value={format}
          onChange={(v) => setExportSettings({ format: v as ExportFormat })}
          options={dsDinhDang}
        />
      </Field>
      {/* Chất lượng CHỈ có nghĩa với JPEG — PNG/TIFF không nén mất dữ liệu. Một thanh trượt vẫn
          nằm đó mà không đổi được gì là đúng loại control giả mà đợt này sinh ra để dọn. */}
      {format === 'jpg' ? (
        <>
          <Slider
            label={t('JPEG quality')}
            min={1}
            max={100}
            step={1}
            value={keo ?? quality}
            onChange={(v) => setKeo(v)}
            onCommit={(v) => { setKeo(null); setExportSettings({ quality: v }); }}
          />
          {/* Cảnh báo THEO GIÁ TRỊ, không thường trực — cùng ngưỡng 85 mà sổ đăng ký khai cho
              `export_quality` (`_W("lt", "warn", …, 85)`). Một câu chỉ hiện khi nó đúng là một
              câu người ta đọc; một câu luôn ở đó là một câu người ta thôi nhìn (Q7). */}
          {(keo ?? quality) < 85 ? (
            <Callout tone="warn" size="sm">
              {t('Below 85 the 8×8 block artefacts show at hair edges and eyelids on a large portrait.')}
            </Callout>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
