/**
 * DẢI BÁO SỰ CỐ — «Có sự cố, gửi báo cáo cho người viết app?» (mục 15, 23/08).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * HỎI TRƯỚC KHI GỬI, LUÔN LUÔN — đây là toàn bộ lý do component này tồn tại
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * App tự GOM báo cáo khi có sự cố; app KHÔNG tự gửi. Ba nút, ba việc rạch ròi:
 *   · **Xem báo cáo** — hiện đúng nội dung sẽ đi, cộng bản khai «trường này là gì». Không phải
 *     một dòng «chúng tôi thu thập dữ liệu ẩn danh»: người dùng đọc được TỪNG chữ.
 *   · **Gửi** — không có endpoint (`ENDPOINT_BAO_CAO === null`) nên nó ghi một `.zip` lên Desktop
 *     và hiện trong Finder, y hệt nút «Gửi log» hôm nay, kèm một dòng chỉ cách gửi Zalo. Không
 *     một byte nào ra mạng.
 *   · **Bỏ qua** — quên sự cố này thôi, không hứa gì cho lần sau.
 * Cộng một nút thứ tư nhỏ hơn: **Đừng hỏi nữa**, sống qua các lần mở app.
 *
 * VÌ SAO MƯỢN KHUÔN `UpdateBanner`: cùng loại tin (một việc của VỎ APP, không khẩn, đọc lúc nào
 * cũng được), cùng chỗ đứng (con thứ hai của cột flex mà `Header` trả về, nên có mặt ở cả ba
 * workspace), và cùng lý do KHÔNG-PHẢI-MODAL đã ghi ở đầu `UpdateBanner.tsx`: một hộp thoại chặn
 * đường dạy người ta bấm «Đóng» theo phản xạ. Khác một điều: dải này tone `warn`, vì có chuyện
 * vừa hỏng thật.
 *
 * VÌ SAO KHÔNG SELECTOR ZUSTAND CHO ĐƯỜNG DẪN ẢNH: danh sách ảnh chỉ cần đúng lúc BẤM, không cần
 * lúc render — nên đọc bằng `useStore.getState()` trong handler, không đăng ký một subscription
 * nào. Cái này còn quan trọng hơn về nghiệp vụ: loại sự cố nặng nhất là ngoại lệ ở front, và
 * subscribe vào một store vừa suýt chết để vẽ đúng cái dải báo tin nó chết là mời lỗi lần hai.
 */
import React from 'react';

import { AlertTriangle, X } from 'lucide-react';

import { Button, Callout, IconButton } from './ui';
import { useT } from '../lib/i18n';
import { gomBaoCao, xuatGoiBaoCao, type GoiBaoCao } from '../lib/telemetryGom';
import { boQuaSuCo, datTatHoi, laySuCo, theoDoiSuCo } from '../lib/telemetryRunState';
import { moTaTruong } from '../lib/telemetry';
import { useStore } from '../store/useStore';

/** Trạng thái của nút Gửi — một dòng chữ dưới dải, không phải một hộp thoại nữa phải bấm tắt. */
type TrangThai = 'idle' | 'dang-gom' | { ok: string } | { loi: string };

export function SuCoBanner() {
  const t = useT();
  /* Sổ sự cố là external store cấp module (xem `telemetryRunState.ts`) — bốn chỗ rất khác nhau
     trong app cùng ghi vào nó, và ErrorBoundary thì nằm NGOÀI cây `<App>`. */
  const suCo = React.useSyncExternalStore(theoDoiSuCo, laySuCo);

  const [goi, setGoi] = React.useState<GoiBaoCao | null>(null);
  const [moXem, setMoXem] = React.useState(false);
  const [trangThai, setTrangThai] = React.useState<TrangThai>('idle');

  /* Sự cố mới ⇒ vứt gói cũ. Không có dòng này thì cú sự cố thứ hai trong một phiên hiện dải báo
     mới mà «Xem báo cáo» lại mở nội dung của cú thứ nhất. */
  React.useEffect(() => {
    setGoi(null);
    setMoXem(false);
    setTrangThai('idle');
  }, [suCo]);

  /** Gom (một lần) rồi trả gói. Đường dẫn ảnh đọc TẠI ĐÂY — xem ghi chú đầu file. */
  const layGoi = React.useCallback(async (): Promise<GoiBaoCao | null> => {
    if (suCo === null) return null;
    if (goi !== null) return goi;
    setTrangThai('dang-gom');
    const s = useStore.getState();
    const duongAnh = s.photoIds
      .map((id) => s.photos[id]?.path ?? '')
      .filter((p) => p.length > 0);
    try {
      const g = await gomBaoCao(suCo, duongAnh);
      setGoi(g);
      setTrangThai('idle');
      return g;
    } catch (e) {
      setTrangThai({ loi: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }, [goi, suCo]);

  const doXem = React.useCallback(() => {
    if (moXem) {
      setMoXem(false);
      return;
    }
    void layGoi().then((g) => {
      if (g !== null) setMoXem(true);
    });
  }, [layGoi, moXem]);

  const doGui = React.useCallback(() => {
    void layGoi().then(async (g) => {
      if (g === null) return;
      try {
        const duong = await xuatGoiBaoCao(g);
        setTrangThai({ ok: duong });
      } catch (e) {
        setTrangThai({ loi: e instanceof Error ? e.message : String(e) });
      }
    });
  }, [layGoi]);

  if (suCo === null) return null;

  const dangGom = trangThai === 'dang-gom';

  return (
    /* `shrink-0` + `px-6`: cùng lệ với `UpdateBanner` — dải là con của một cột flex có
       `overflow-hidden`, thiếu `shrink-0` là chữ bị ép cụt dần. */
    <div className="shrink-0 px-6 pb-1.5">
      <Callout
        tone="warn"
        size="xs"
        icon={<AlertTriangle />}
        actions={
          <>
            <Button size="sm" variant="secondary" disabled={dangGom} onClick={doXem}>
              {t('View report')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={dangGom}
              title={t('The report is written as a .zip on your Desktop. The app sends nothing by itself.')}
              onClick={doGui}
            >
              {t('Send')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => boQuaSuCo()}>
              {t('Ignore')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title={t('Never offer to report a crash again. Turn it back on in the Control Center.')}
              onClick={() => {
                datTatHoi(true);
                boQuaSuCo();
              }}
            >
              {t('Do not ask again')}
            </Button>
            <IconButton size="sm" variant="ghost" aria-label={t('Close')} onClick={() => boQuaSuCo()}>
              <X />
            </IconButton>
          </>
        }
      >
        {t('A problem was recorded. Review the report for support.')}
      </Callout>

      {/* NỘI DUNG BÁO CÁO — hiện thẳng ra màn hình, không phải một link «chính sách riêng tư».
          Người dùng phải đọc được ĐÚNG chuỗi sẽ nằm trong .zip trước khi quyết định bấm Gửi. */}
      {moXem && goi !== null ? (
        <div className="mt-2 flex flex-col gap-2 rounded-card bg-sunken p-3">
          <p className="text-caption text-ink-soft">
            {t('Nothing leaves this machine: the report is a .zip on your Desktop, and you decide whether to send it.')}
          </p>
          <p className="text-caption text-ink-soft">
            {t('Files in the report')}: {goi.cacTep.map((f) => f.ten).join(' · ')}
          </p>
          <pre className="max-h-64 overflow-auto rounded-control bg-surface p-3 text-mono-sm text-ink-soft">
            {JSON.stringify(goi.baoCao, null, 2)}
          </pre>
          <details>
            <summary className="cursor-pointer text-caption text-ink-soft">
              {t('What each field means')}
            </summary>
            <pre className="mt-2 overflow-auto text-mono-sm text-ink-soft">{moTaTruong()}</pre>
          </details>
        </div>
      ) : null}

      {/* Một dòng trạng thái, cùng lệ với chân drawer Control Center. */}
      {dangGom ? (
        <p className="mt-1 text-caption text-ink-soft">{t('Preparing the report…')}</p>
      ) : typeof trangThai === 'object' && 'ok' in trangThai ? (
        <p className="mt-1 text-caption text-ink-soft" title={trangThai.ok}>
          {t('Report saved to {path} — send that .zip to the developer over Zalo.', { path: trangThai.ok })}
        </p>
      ) : typeof trangThai === 'object' && 'loi' in trangThai ? (
        <p className="mt-1 text-caption text-danger">
          {t('Could not write the report — {e}', { e: trangThai.loi })}
        </p>
      ) : null}
    </div>
  );
}
