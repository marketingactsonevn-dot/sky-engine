/**
 * MỤC «PRESET» — mục CUỐI CÙNG của mọi tab tham số.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ LÀ CÁI GÌ, DƯỚI MẮT NGƯỜI DÙNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Kéo xong một bộ thanh trượt ở tab nào đó, bấm nút Lưu trên tiêu đề tab, gõ một cái tên. Từ đó
 * cái tên ấy nằm ở cuối chính tab đó, mở app lần sau vẫn còn, và bấm vào nó là ảnh ĐANG MỞ nhận
 * lại đúng bộ thanh trượt đã lưu.
 *
 * G4 (đợt 2): chọn ≥2 ảnh ở dải phim thì mỗi preset mọc thêm nút chồng-ảnh — một cú bấm ghi bộ
 * thanh trượt vào TẤT CẢ ảnh đã chọn, mỗi ảnh một bước Hoàn tác riêng. Dưới 2 ảnh chọn, nút này
 * không tồn tại: bấm tên preset đã là "áp cho ảnh đang mở".
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT MỤC, CHÍN TAB, KHÔNG PHẢI CHÍN BẢN SAO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Component này nhận `section` và tự lọc danh sách preset chung của store. Vỏ app gắn nó MỘT
 * lần ngay dưới `<Panel>` (xem `RetouchWorkspace.tsx`), nên tab nào cũng có mục này mà không panel nào phải
 * biết preset là gì. Chín bản chép vào chín panel là chín chỗ sẽ trôi khỏi nhau.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * XOÁ THÌ PHẢI HỎI LẠI, VÀ TIÊU ĐIỂM VÀO NÚT HUỶ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một preset là công sức chỉnh tay, xoá đi không có Undo (nó là file trên đĩa, không nằm trong
 * ngăn xếp undo của ảnh). Nên nút thùng rác mở `<ConfirmPopover>`, và hộp đó luôn đặt tiêu điểm
 * vào nút Huỷ — xem khối ghi chú đầu `components/ui/ConfirmPopover.tsx` để biết vì sao đó là
 * điều kiện bắt buộc chứ không phải một chi tiết lịch sự.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÚT ĐỒNG HỒ — CÁC BẢN ĐÃ LƯU (HM-KT-19)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lưu đè một preset cùng tên từng là cú ghi không đường lui. Nay engine giữ sổ chỉ-ghi-thêm cho
 * từng preset; nút đồng hồ mở `<LichSuCauHinh>` neo ngay dưới nó, «Quay lại» = engine lưu một bản
 * MỚI mang nội dung cũ (bản đang dùng còn trong sổ). Quay lại KHÔNG áp lên ảnh — bấm tên preset
 * mới là áp, như mọi lần.
 */
import React from 'react';
import { History, Images, RotateCcw, Trash2, X } from 'lucide-react';
import { Button, Callout, ConfirmPopover, Divider, IconButton, PopoverAnchor } from '../ui';
import { SectionHeader } from './Group';
import { useStore } from '../../store/useStore';
import { useT } from '../../lib/i18n';
import { SECTION_SCOPE } from '../../lib/types';
import { presetHistory } from '../../lib/api';
import { LichSuCauHinh } from '../LichSuCauHinh';
import type { SectionId } from '../../lib/types';

export interface PresetSectionProps {
  section: SectionId;
  /** Không có ảnh nào đang mở ⇒ không có gì để áp preset lên. */
  disabled?: boolean;
}

export function PresetSection({ section, disabled = false }: PresetSectionProps) {
  const t = useT();
  const presets = useStore((s) => s.presets);
  const deletedPresets = useStore((s) => s.deletedPresets);
  const presetsState = useStore((s) => s.presetsState);
  const presetsError = useStore((s) => s.presetsError);
  const presetsDir = useStore((s) => s.presetsDir);
  const applyTabPreset = useStore((s) => s.applyTabPreset);
  const applyTabPresetToSelected = useStore((s) => s.applyTabPresetToSelected);
  const deleteTabPreset = useStore((s) => s.deleteTabPreset);
  const restoreDeletedPreset = useStore((s) => s.restoreDeletedPreset);
  const dismissDeletedPreset = useStore((s) => s.dismissDeletedPreset);
  const revertTabPreset = useStore((s) => s.revertTabPreset);

  /* G4 — CHỌN ≥2 ẢNH Ở DẢI PHIM THÌ MỖI PRESET MỌC THÊM MỘT NÚT «áp cho cả lô».
     Ngưỡng là 2 chứ không phải 1: chọn đúng một ảnh thì bấm tên preset đã làm y việc đó,
     và hai nút làm cùng một việc đứng cạnh nhau chỉ để người dùng đoán chúng khác gì nhau. */
  const selectedCount = useStore((s) => s.selectedIds.length);
  const batch = selectedCount >= 2;

  /** Preset nào đang mở hộp «xoá thật không?». `null` = không cái nào. */
  const [confirming, setConfirming] = React.useState<string | null>(null);
  /** Preset nào đang mở hộp «các bản đã lưu». Một hộp một lúc — mở cái này thì đóng hộp xoá. */
  const [lichSu, setLichSu] = React.useState<string | null>(null);
  /* `tai` phải ỔN ĐỊNH theo id: hộp nạp lại mỗi khi hàm này đổi (xem `LichSuCauHinh`). */
  const taiLichSu = React.useCallback(() => presetHistory(lichSu ?? ''), [lichSu]);
  const quayLaiBan = React.useCallback(
    async (ban: number) => {
      if (!lichSu) return;
      if (!(await revertTabPreset(lichSu, ban))) throw new Error(t('Could not restore that version.'));
    },
    [lichSu, revertTabPreset, t],
  );

  const mine = React.useMemo(
    () => presets.filter((p) => p.section === section),
    [presets, section],
  );
  const recentlyDeleted = React.useMemo(
    () => deletedPresets.filter((p) => p.section === section),
    [deletedPresets, section],
  );

  /* Tab Design và tab AI KHÔNG có trường tham số nào (xem `SECTION_SCOPE`), nên mục này không
     có gì để lưu và không hiện ra. Hiện một mục «Preset» rỗng vĩnh viễn ở đó là hứa một chức
     năng không tồn tại. */
  if (SECTION_SCOPE[section].length === 0) return null;

  return (
    <>
      <Divider className="my-4" />
      <section>
        {/* Cùng header với mọi nhóm của Retouch (04/09) — tiêu đề tĩnh, câu thường, số đếm ở mép phải. */}
        <SectionHeader
          title={t('Presets')}
          actions={mine.length > 0 ? (
            <span className="text-caption tabular-nums text-ink-mute">{mine.length}</span>
          ) : undefined}
        />

        {presetsState === 'error' ? (
          /* Engine chưa có đường ghi preset (chưa khởi động lại sau khi cập nhật) là một trạng
             thái KHÁC HẲN "chưa lưu preset nào", và người dùng phải đọc ra được sự khác nhau đó. */
          <Callout tone="warn" size="sm" className="mt-2">
            {t('The engine has no preset folder yet — restart the engine, then reload the page.')}
            {presetsError ? ` (${presetsError})` : null}
          </Callout>
        ) : mine.length === 0 ? (
          <p className="mt-2 text-caption text-ink-soft">
            {/* MŨI TEXT2 (29/08): lời chỉ đường màn rỗng GIỮ (luật cấm bỏ) nhưng rút 85 → ~52 ký —
                cùng một đường đi, bớt nửa câu tả «theo ý bạn». */}
            {t('No presets yet — set the sliders, then press Save at the top.')}
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-1">
            {/* Nút chồng-ảnh chỉ MỌC RA khi có lô để áp — một dòng nói nó là gì, vì một icon mới
                tự nhiên xuất hiện mà không ai giới thiệu là một icon không ai dám bấm. */}
            {batch ? (
              <p className="text-caption text-ink-soft">
                {t('The photo-stack button applies a preset to all {n} selected photos.', {
                  n: selectedCount,
                })}
              </p>
            ) : null}
            {mine.map((preset) => (
              <div key={preset.id} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => applyTabPreset(preset.id)}
                  title={t('Apply «{name}» to the photo on screen', { name: preset.name })}
                  className={
                    'h-control-md min-w-0 flex-1 rounded-control border border-hairline bg-surface ' +
                    'px-2.5 text-left text-body-md text-ink hover:bg-sunken ' +
                    'disabled:cursor-not-allowed disabled:opacity-50'
                  }
                >
                  <span className="block truncate">{preset.name}</span>
                </button>

                {batch ? (
                  <IconButton
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    aria-label={t('Apply «{name}» to the {n} selected photos', {
                      name: preset.name,
                      n: selectedCount,
                    })}
                    title={t('Apply «{name}» to the {n} selected photos', {
                      name: preset.name,
                      n: selectedCount,
                    })}
                    onClick={() => applyTabPresetToSelected(preset.id)}
                  >
                    <Images />
                  </IconButton>
                ) : null}

                <PopoverAnchor
                  popover={
                    lichSu === preset.id ? (
                      <LichSuCauHinh
                        title={t('Saved versions of «{name}»', { name: preset.name })}
                        tai={taiLichSu}
                        quayLai={quayLaiBan}
                      />
                    ) : null
                  }
                  onDismiss={() => setLichSu(null)}
                >
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={t('Saved versions of «{name}»', { name: preset.name })}
                    title={t('Saved versions — go back to an earlier save')}
                    aria-expanded={lichSu === preset.id}
                    onClick={() => {
                      setConfirming(null);
                      setLichSu((cur) => (cur === preset.id ? null : preset.id));
                    }}
                  >
                    <History />
                  </IconButton>
                </PopoverAnchor>

                <PopoverAnchor
                  popover={
                    confirming === preset.id ? (
                      <ConfirmPopover
                        title={t('Delete preset «{name}»?', { name: preset.name })}
                        detail={t('The file is removed from the app preset folder. This cannot be undone.')}
                        confirmLabel={t('Delete')}
                        cancelLabel={t('Cancel')}
                        onCancel={() => setConfirming(null)}
                        onConfirm={() => {
                          setConfirming(null);
                          void deleteTabPreset(preset.id);
                        }}
                      />
                    ) : null
                  }
                  onDismiss={() => setConfirming(null)}
                >
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={t('Delete preset «{name}»', { name: preset.name })}
                    title={t('Delete this preset')}
                    onClick={() => {
                      setLichSu(null);
                      setConfirming((cur) => (cur === preset.id ? null : preset.id));
                    }}
                  >
                    <Trash2 />
                  </IconButton>
                </PopoverAnchor>
              </div>
            ))}
          </div>
        )}

        {recentlyDeleted.length > 0 ? (
          <div className="mt-2 flex flex-col gap-1" data-deleted-presets="">
            {recentlyDeleted.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-1.5 rounded-control border border-hairline bg-sunken px-2 py-1 text-caption text-ink-soft"
              >
                <span className="min-w-0 flex-1 truncate">
                  {t('Deleted «{name}»', { name: p.name })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw />}
                  onClick={() => void restoreDeletedPreset(p.id)}
                >
                  {t('Restore')}
                </Button>
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('Dismiss')}
                  onClick={() => dismissDeletedPreset(p.id)}
                >
                  <X />
                </IconButton>
              </div>
            ))}
          </div>
        ) : null}

        {/* Đường dẫn thư mục hiện ra là có lý do: chủ dự án chọn phương án "một thư mục preset của
            app" chính vì CHÉP CẢ THƯ MỤC là mang preset sang máy khác được. Không in nó ra thì
            không ai biết phải chép cái gì. */}
        {presetsDir && mine.length > 0 ? (
          <p className="mt-2 truncate text-caption text-ink-mute" title={presetsDir}>
            {presetsDir}
          </p>
        ) : null}
      </section>
    </>
  );
}
