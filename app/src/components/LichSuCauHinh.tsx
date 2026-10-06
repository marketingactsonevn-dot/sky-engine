/**
 * HỘP «CÁC BẢN ĐÃ LƯU» — lịch sử chỉ-ghi-thêm của MỘT preset hoặc của bảng núm (HM-KT-19).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT COMPONENT, HAI CHỖ GẮN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `PresetSection` (mỗi preset một nút đồng hồ) và cụm nút bảng núm ở tab Nâng cao của Trung tâm
 * cấu hình cùng vẽ bằng file này — hai sổ cùng một khuôn dòng (`engine/server/lich_su_cau_hinh.py`),
 * nên hai bản vẽ riêng là hai chỗ sẽ lệch nhau về cách đọc «bản gốc», «quay lại từ bản k», «đang
 * dùng». Người gọi chỉ đưa hai hàm: tải danh sách, và quay lại một bản.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * QUAY LẠI KHÔNG HỎI LẠI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khác nút xoá (`ConfirmPopover`, tiêu điểm vào Huỷ): quay lại KHÔNG phá gì — engine lưu một bản
 * MỚI mang nội dung cũ, bản đang dùng vẫn nằm ngay trong danh sách này và bấm lại được. Một hộp
 * «chắc chưa?» cho một việc lùi lại được chỉ là một cú bấm thừa. Nút của bản ĐANG DÙNG (nội dung
 * trùng đĩa — engine so, `hienTai`) thì tắt: engine không ghi dòng khi không khoá nào đổi, nên
 * bấm nó không để lại gì — một nút bấm vào mà màn không đổi là một nút hỏng dưới mắt người dùng.
 *
 * Danh sách tải lại MỖI LẦN hộp mở và sau mỗi lần quay lại: sổ là của engine, không có bản sao
 * nào trong store để trôi khỏi đĩa.
 */
import React from 'react';
import { Button, Callout, Chip } from './ui';
import { useT } from '../lib/i18n';
import type { BanLichSu, LichSuResponse } from '../lib/api';

export interface LichSuCauHinhProps {
  /** Tiêu đề hộp — «Các bản của «Da sáng»» / «Các bản của bảng núm». */
  title: string;
  /** Tải danh sách (mới → cũ). Gọi lúc mở và sau mỗi lần quay lại. */
  tai: () => Promise<LichSuResponse>;
  /** Quay lại bản `ban`. Ném = thất bại (hộp in lỗi, không đóng). */
  quayLai: (ban: number) => Promise<unknown>;
  /** Khoá → nhãn đọc được (tuning: nhãn núm). Vắng ⇒ in khoá thô. */
  nhanKhoa?: (khoa: string) => string;
  /** Quay lại xong — người gọi đóng hộp nếu muốn. */
  onDaQuayLai?: (ban: number) => void;
}

/** `2026-09-24T10:12:03` → `24/09 10:12`. Giờ máy của engine = giờ máy của app (cùng một Mac). */
function gioNgan(luc: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(luc ?? '');
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : '—';
}

export function LichSuCauHinh({ title, tai, quayLai, nhanKhoa, onDaQuayLai }: LichSuCauHinhProps) {
  const t = useT();
  const [ds, setDs] = React.useState<BanLichSu[] | null>(null);
  const [tran, setTran] = React.useState<number | null>(null);
  const [loi, setLoi] = React.useState<string | null>(null);
  /** Bản đang được quay lại — mọi nút khoá trong lúc chờ, để hai cú bấm không chen nhau. */
  const [dangQuay, setDangQuay] = React.useState<number | null>(null);
  const song = React.useRef(true);
  React.useEffect(() => () => { song.current = false; }, []);

  const napLai = React.useCallback(async () => {
    try {
      const kq = await tai();
      if (!song.current) return;
      setDs(kq.ban);
      setTran(kq.tran);
      setLoi(null);
    } catch (error) {
      if (!song.current) return;
      setLoi(error instanceof Error ? error.message : String(error));
    }
  }, [tai]);

  React.useEffect(() => {
    void napLai();
  }, [napLai]);

  const bam = async (ban: number) => {
    setDangQuay(ban);
    setLoi(null);
    try {
      await quayLai(ban);
      if (!song.current) return;
      await napLai();
      onDaQuayLai?.(ban);
    } catch (error) {
      if (song.current) setLoi(error instanceof Error ? error.message : String(error));
    } finally {
      if (song.current) setDangQuay(null);
    }
  };

  /** Dòng phụ: nguồn của bản + số khoá đổi. Mỗi nguồn MỘT câu — người đọc cần biết bản này từ đâu ra. */
  const moTa = (b: BanLichSu): string => {
    switch (b.nguon) {
      case 'goc':
        return t('Before history started');
      case 'quay-lai':
        return t('Back to version {n}', { n: b.tuBan ?? '?' });
      case 'xoa':
        return t('Deleted');
      case 'dat-lai':
        return t('Defaults restored');
      default:
        return b.khoaDoi.length === 1
          ? t('Saved · 1 change')
          : t('Saved · {n} changes', { n: b.khoaDoi.length });
    }
  };

  return (
    <div className="flex flex-col gap-2.5" data-lich-su>
      <p className="text-body-md text-ink">{title}</p>
      <p className="text-caption text-ink-soft">
        {t('Going back saves a new version — the one in use stays in this list.')}
      </p>

      {loi ? (
        <Callout tone="warn" size="sm">
          {loi}
        </Callout>
      ) : null}

      {ds === null && !loi ? (
        <p className="text-caption text-ink-soft">{t('Loading…')}</p>
      ) : ds !== null && ds.length === 0 ? (
        <p className="text-caption text-ink-soft">{t('No saved versions yet — the next save starts the history.')}</p>
      ) : ds !== null ? (
        <ul className="-mx-1 flex max-h-popover flex-col gap-0.5 overflow-y-auto px-1">
          {ds.map((b) => {
            const khoa = b.khoaDoi.slice(0, 12).map((k) => (nhanKhoa ? nhanKhoa(k) : k));
            const conLai = b.khoaDoi.length - khoa.length;
            const goiY = khoa.length > 0
              ? khoa.join(' · ') + (conLai > 0 ? ` · +${conLai}` : '')
              : undefined;
            return (
              <li
                key={b.ban}
                data-ban={b.ban}
                className="flex items-center gap-2 rounded-control px-1 py-1 hover:bg-sunken"
                title={goiY}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-body-md tabular-nums text-ink">{t('Saved version {n}', { n: b.ban })}</span>
                    {b.hienTai ? <Chip size="micro">{t('In use')}</Chip> : null}
                  </div>
                  <p className="truncate text-caption text-ink-soft">
                    <span className="tabular-nums">{gioNgan(b.luc)}</span> · {moTa(b)}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!b.quayLaiDuoc || b.hienTai || dangQuay !== null}
                  onClick={() => void bam(b.ban)}
                >
                  {dangQuay === b.ban ? t('Restoring…') : t('Restore')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {tran !== null && ds !== null && ds.length > 0 ? (
        <p className="text-caption text-ink-mute">{t('Keeps up to the latest {n} versions.', { n: tran })}</p>
      ) : null}
    </div>
  );
}
