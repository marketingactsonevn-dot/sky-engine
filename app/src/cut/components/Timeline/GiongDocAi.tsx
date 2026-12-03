/**
 * GIỌNG ĐỌC AI (HM-AI-21) — mục «Giọng đọc AI…» trong menu «+» của lane Audio và hộp thoại gõ lời.
 *
 * VỊ TRÍ: menu «+» của lane Audio — cùng khuôn nút «+» của lane Lớp phủ (mở menu: Chữ · Ảnh · B-roll ·
 * Hiệu chỉnh). Không thêm nút thứ tư lên hàng nhãn: đo 24/09 trên Chrome thật, cột nhãn 160 px với ba
 * nút 28 px hiện đã ép chữ «Âm thanh» về 0 px (nhóm trái còn 43 px cho icon + số đếm); một nút nữa là
 * mất nốt icon.
 *
 * Hộp thoại chỉ làm ĐỀ BÀI (lời · giọng · tốc độ) rồi gọi `giong_doc_tao`; file ra được đặt lên lane
 * bằng `onXong` — chính đường `datFileAmThanhVaoLane` của nút «Tệp âm thanh…», không dựng dải thứ hai.
 * Phần thuần: `core/giongDoc.ts`. Bộ chạy + giấy phép: `src-tauri/src/giong_doc.rs`.
 */
import React from 'react';
import { Speech } from 'lucide-react';

import { useT } from '../../../lib/i18n';
import { Button, Callout, DialogShell, Field, Select, Slider, Toolbar } from '../ui';
import { ContextMenuItem } from '../../../components/ui/ContextMenu';
import { useStore } from '../../store/useStore';
import { newId } from '../../core/id';
import { cancelNativeTask } from '../../engine';
import type { MediaRef } from '../../engine/types';
import { hoiGiongMay, taoGiongDoc, trongVoTauri } from '../../engine/giongDoc';
import {
  CAU_LY_DO_GIONG_DOC,
  TRAN_KY_TU_LOI,
  cauLoiGiongDoc,
  chuanHoaLoi,
  demKyTu,
  duongGiongDoc,
  kiemLoi,
  lyDoGiongDoc,
  phanNhanGiong,
  tenFileGiongDoc,
  thuMucGiongDoc,
  tomTatLoi,
  xepGiong,
  type DanhSachGiong,
  type LyDoGiongDoc,
  type NhanGiong,
} from '../../core/giongDoc';

/** Thư mục dự án hiện tại — hai selector nguyên thuỷ, `thuMucGiongDoc` tính khi render. */
function useThuMucGiongDoc(): string | null {
  const sourcePath = useStore((s) => s.sourceRef?.path ?? null);
  const outputDir = useStore((s) => s.cutSettings.outputDir || s.outputDir || null);
  return thuMucGiongDoc({ sourcePath, outputDir });
}

/** Hỏi giọng của máy khi mount (một lần mỗi phiên — `hoiGiongMay` nhớ). */
function useGiongMay(hoiLai: boolean): DanhSachGiong | null {
  const vo = trongVoTauri();
  const [ds, setDs] = React.useState<DanhSachGiong | null>(null);
  React.useEffect(() => {
    if (!vo) return undefined;
    let song = true;
    void hoiGiongMay(hoiLai).then((x) => {
      if (song) setDs(x);
    });
    return () => {
      song = false;
    };
  }, [vo, hoiLai]);
  return ds;
}

export function useLyDoGiongDoc(hoiLai = false): { ds: DanhSachGiong | null; thuMuc: string | null; lyDo: LyDoGiongDoc | null } {
  const ds = useGiongMay(hoiLai);
  const thuMuc = useThuMucGiongDoc();
  return { ds, thuMuc, lyDo: lyDoGiongDoc(ds, trongVoTauri(), thuMuc) };
}

/**
 * Mục menu. Chưa bấm được thì MỜ + `title` nói lý do thật (luật «không nút giả»); `data-giong-doc-ly-do`
 * để gate soi.
 */
export function MucGiongDoc({ onChon }: { onChon: () => void }): React.ReactElement {
  const t = useT();
  const { lyDo } = useLyDoGiongDoc();
  return (
    <ContextMenuItem
      onSelect={onChon}
      disabled={lyDo !== null}
      className="disabled:cursor-not-allowed disabled:opacity-50"
      title={lyDo ? t(CAU_LY_DO_GIONG_DOC[lyDo]) : t('Type a script and this Mac reads it in Vietnamese: a new WAV file in the project folder, placed on the Audio lane at the playhead.')}
      data-giong-doc-ly-do={lyDo ?? ''}
    >
      <Speech className="size-4 shrink-0 text-brand" />
      {t('AI voice-over…')}
    </ContextMenuItem>
  );
}

function nhanGiong(t: ReturnType<typeof useT>, n: NhanGiong): string {
  return [n.ten, t(n.bac), n.vung ? t(n.vung) : null, n.bienThe ? t(n.bienThe) : null].filter(Boolean).join(' · ');
}

/**
 * Hộp thoại gõ lời. `onXong(media, giây)` đặt file lên lane — người gọi là `Timeline`.
 * Độ dài lấy CHÍNH XÁC từ số khung Rust trả về (khung ÷ tần số), không đo lại bằng thẻ `<audio>`.
 */
export function HopGiongDoc({
  onDong,
  onXong,
}: {
  onDong: () => void;
  onXong: (media: MediaRef, giay: number) => void;
}): React.ReactElement {
  const t = useT();
  // Hộp mở = hỏi lại danh sách: Boss có thể vừa thêm giọng trong Cài đặt hệ thống.
  const { ds, thuMuc, lyDo } = useLyDoGiongDoc(true);
  const giongXep = React.useMemo(() => xepGiong(ds?.giong ?? []), [ds]);
  const nhan = React.useMemo(() => phanNhanGiong(giongXep), [giongXep]);
  const [loiTho, setLoiTho] = React.useState('');
  const [giongId, setGiongId] = React.useState<string>('');
  const [tocDoPt, setTocDoPt] = React.useState(100);
  const [dangTao, setDangTao] = React.useState<string | null>(null);
  const [loi, setLoi] = React.useState<{ khoa: string; chiTiet?: string } | null>(null);

  const giong = giongXep.find((g) => g.id === giongId) ?? giongXep[0] ?? null;
  const loiSach = chuanHoaLoi(loiTho);
  const soKyTu = demKyTu(loiSach);
  const loiKhongDoc = kiemLoi(loiSach);
  const chan = lyDo ?? (giong === null ? 'khong-co-giong' : null);

  const tao = async () => {
    if (chan || loiKhongDoc || !giong || !thuMuc || dangTao) return;
    const taskId = newId('giong');
    const tocDo = tocDoPt / 100;
    const dich = duongGiongDoc(thuMuc, tenFileGiongDoc({ loi: loiSach, giongId: giong.id, tocDo }));
    setLoi(null);
    setDangTao(taskId);
    try {
      const kq = await taoGiongDoc({ taskId, loi: loiSach, giong: giong.id, tocDo, dich });
      const media: MediaRef = { path: kq.duong, url: kq.url, sizeBytes: 0, name: `${t('Voice-over')} · ${tomTatLoi(loiSach)}` };
      onXong(media, kq.khung / kq.tanSo);
      onDong();
    } catch (e) {
      const ma = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
      // Dừng là quyết định của Boss, không phải lỗi — hộp ở lại với lời vừa gõ, không khung đỏ.
      setLoi(ma === 'Cancelled' ? null : cauLoiGiongDoc(ma));
    } finally {
      setDangTao(null);
    }
  };

  const huy = () => {
    if (dangTao) {
      void cancelNativeTask(dangTao);
      return;
    }
    onDong();
  };

  const tomTat = chan
    ? t(CAU_LY_DO_GIONG_DOC[chan])
    : dangTao
      ? t('Reading the script aloud…')
      : t('{n}/{max} characters', { n: soKyTu, max: TRAN_KY_TU_LOI });

  return (
    <DialogShell
      width="md"
      title={t('AI voice-over')}
      subtitle={t('A new WAV file in the project folder, on the Audio lane at the playhead.')}
      onClose={huy}
      closeLabel={t('Close')}
      closeDisabled={dangTao !== null}
      data-giong-doc-hop=""
      summary={<span className={chan || loiKhongDoc === 'qua-dai' ? 'text-warn-ink' : undefined}>{tomTat}</span>}
      actions={
        <Toolbar className="shrink-0">
          <Button variant="secondary" onClick={huy}>
            {dangTao ? t('Stop') : t('Cancel')}
          </Button>
          <Button
            variant="primary"
            icon={<Speech />}
            disabled={chan !== null || loiKhongDoc !== null || dangTao !== null}
            onClick={() => void tao()}
            data-giong-doc-tao=""
          >
            {t('Make voice-over')}
          </Button>
        </Toolbar>
      }
    >
      {loi && (
        <Callout tone="error" size="xs" title={t(loi.khoa)}>
          {loi.chiTiet}
        </Callout>
      )}
      <Field label={t('Voice-over text')} htmlFor="giong-doc-loi">
        <textarea
          id="giong-doc-loi"
          rows={6}
          value={loiTho}
          disabled={dangTao !== null}
          onChange={(e) => setLoiTho(e.target.value)}
          placeholder={t('e.g. A day in Da Lat, just the two of you - book your pre-wedding shoot this month.')}
          className="w-full min-w-0 resize-y rounded-control border border-hairline bg-surface p-3 text-body text-ink outline-none transition-colors placeholder:text-ink-soft focus-visible:border-brand"
        />
      </Field>
      <Field
        label={t('Voice')}
        htmlFor="giong-doc-giong"
        info={t('Vietnamese voices of this Mac. Add better ones in System Settings › Accessibility › Spoken Content › System Voice › Manage Voices. Apple licenses these voices for personal, non-commercial content (macOS licence, section «Voices»).')}
      >
        <Select
          id="giong-doc-giong"
          size="sm"
          value={giong?.id ?? ''}
          disabled={dangTao !== null || giongXep.length === 0}
          onChange={(e) => setGiongId(e.target.value)}
        >
          {giongXep.map((g) => (
            <option key={g.id} value={g.id}>
              {nhanGiong(t, nhan.get(g.id)!)}
            </option>
          ))}
        </Select>
      </Field>
      <Slider
        label={t('Reading speed')}
        value={tocDoPt}
        min={50}
        max={150}
        step={5}
        disabled={dangTao !== null}
        format={(v) => `${v}%`}
        onChange={setTocDoPt}
      />
      {thuMuc && (
        <p className="truncate text-caption text-ink-soft" title={thuMuc}>
          {t('Save to')}: <span className="text-mono-sm">{thuMuc}</span>
        </p>
      )}
    </DialogShell>
  );
}
