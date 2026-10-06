/**
 * MODEL ĐÓNG KÈM BẢN CÀI — tab «Engine & model» của Config Hub Retouch (05/09, feedback vòng 3).
 *
 * =================================================================================================
 * NHÓM `ai_models` KHÔNG CẦN NÚM — NÓ CẦN MỘT TỜ KHAI
 * =================================================================================================
 * Sổ đăng ký khai bảy file model nằm TRONG `.app` (`bootstrap.MODEL_SPECS`): dò mặt, phân vùng da,
 * viền tóc, chủ thể, lông mi, LaMa, chiều sâu. Chúng KHÔNG tải được, KHÔNG xoá được, KHÔNG dời
 * được — chúng đi cùng bản cài. Nên bảy `ModelCard` với nút «Tải về» ở đây là bảy nút giả, đúng
 * thứ luật (d) cấm. Cái đúng của nhóm này là luật (c): **trạng thái thật, ở đúng mục**.
 *
 * Ba câu hỏi tờ khai này trả lời, và cả ba đều đọc từ `/registry` chứ không chép tay:
 *   · model nào ĐANG CÓ trên đĩa (`present` do engine ĐO mỗi lượt gọi, không khai cứng);
 *   · nó nặng bao nhiêu, tổng bao nhiêu — con số quyết định cỡ bản cài;
 *   · giấy phép của nó — hai file là PHI THƯƠNG MẠI, và badge ấy phải hiện công khai chứ không
 *     nằm trong một dòng chú thích Python (chốt 04/09: app không thương mại, xem `docs`).
 *
 * ĐÓNG SẴN: đây là thứ tra khi có việc, không phải thứ đọc mỗi lần mở drawer (§Q3). Dòng tóm tắt
 * mang đủ con số để không phải mở ra mới biết «có đủ không» — và khi THIẾU file thì chip đổi
 * giọng ngay trên dòng summary, vì đó là lúc duy nhất khối này khẩn cấp.
 */
import React from 'react';

import { Chip, Disclosure, ListRow } from '../ui';
import { formatBytes } from '../../lib/formatBytes';
import { useT } from '../../lib/i18n';
import type { Registry, RegistryEngine } from '../../lib/api';

export interface ModelKemTheoBlockProps {
  registry: Registry | null;
  lang: 'vi' | 'en';
  open: boolean;
  onToggle: () => void;
  bodyId: string;
}

export function ModelKemTheoBlock({ registry, lang, open, onToggle, bodyId }: ModelKemTheoBlockProps) {
  const t = useT();

  /* MỌI engine có `model_file` trong sổ, không riêng nhóm `ai_models`: một file nằm trong `.app`
     là một file nằm trong `.app` dù nhóm nào khai nó. Gom theo tên file để một model dùng ở hai
     nhóm không kê thành hai dòng. */
  const hang = React.useMemo(() => {
    if (!registry || !Array.isArray(registry.groups)) return [];
    const theoFile = new Map<string, { e: RegistryEngine; nhom: string }>();
    for (const g of registry.groups) {
      for (const e of g.engines ?? []) {
        if (!e.model_file || theoFile.has(e.model_file)) continue;
        theoFile.set(e.model_file, { e, nhom: lang === 'en' ? g.title_en : g.title_vi });
      }
    }
    return [...theoFile.values()];
  }, [registry, lang]);

  if (hang.length === 0) return null;

  const thieu = hang.filter((h) => h.e.present === false);
  const tongByte = hang.reduce((s, h) => s + (h.e.present === false ? 0 : (h.e.bytes ?? 0)), 0);

  return (
    <Disclosure
      data-hub-nhom="ai_models"
      open={open}
      onToggle={onToggle}
      summary={(
        <>
          {t('Models shipped inside the app')}{' '}
          <span className="text-mono">{hang.length}</span>{' '}
          <span className="text-mono">{formatBytes(tongByte)}</span>
        </>
      )}
    >
      <div className="mt-1 flex flex-col gap-1" id={bodyId}>
        {/* MỘT câu, và chỉ khi nó còn cần: bảy file này không có nút nào, nên người đọc phải
            biết ngay vì sao — nếu không họ đi tìm nút Tải về. */}
        <p className="px-1 text-caption text-ink-mute">
          {t('These ship inside the installer — nothing to download, delete or move.')}
        </p>
        {hang.map(({ e, nhom }) => (
          <ListRow
            key={e.model_file ?? e.name}
            title={e.name}
            /* Danh tính ĐỦ: tên file thật + nhóm nó phục vụ. Không cắt cụt tên model. */
            subtitle={`${e.model_file} · ${nhom}`}
            tooltip={e.license}
            tone={e.present === false ? 'error' : undefined}
            trailing={(
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-caption text-ink-mute">{e.license}</span>
                {e.present === false
                  ? <Chip size="micro" tone="red">{t('FILE MISSING')}</Chip>
                  : <span className="text-mono-sm text-ink-soft">{formatBytes(e.bytes ?? 0)}</span>}
              </span>
            )}
          />
        ))}
        {thieu.length > 0 ? (
          <p className="px-1 text-caption text-danger-ink">
            {t('{n} model files are missing — reinstall the app to get them back.', { n: thieu.length })}
          </p>
        ) : null}
      </div>
    </Disclosure>
  );
}
