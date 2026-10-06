/**
 * NHẬP PSD (HM-RT-36) — nút «Nhập PSD…» ở hàng công cụ chung của tab Thiết kế + HỘP BÁO CÁO
 * CHUYỂN ĐỔI hiện ngay sau khi mẫu mở ra (luật «màn hình không nói dối»: lớp nào bị đổi/bỏ đều được kể tên).
 *
 * Nút mở một file `.psd` thành CANVAS MỚI đúng khổ (cửa `openProject` của file dự án) — tài liệu đang mở không
 * bị đụng. Việc nặng (giải kênh + mã hoá PNG từng lớp) chạy tuần tự có tiến độ trên chính nút; mỗi lớp nhường
 * luồng một nhịp (`await` mã hoá) nên khung xem không đơ.
 */
import React from 'react';
import { ClipboardCopy, FileInput } from 'lucide-react';

import { giuAnhCuaDoc } from '../../lib/assetLibrary';
import { useT } from '../../lib/i18n';
import { chonFilePsd, chuyenPsd, cauLoiPsd, useNhapPsd } from '../../lib/psd/nhapPsd';
import { CAU_BAO_CAO, MA_THONG_TIN, type BaoCaoPsd, type MucBaoCao } from '../../lib/psd/psdSangDesign';
import { useStore } from '../../store/useStore';
import { BO_VE_PSD } from '../design/psdVe';
import { Button, Callout, DialogShell, Toolbar } from '../ui';

type T = ReturnType<typeof useT>;

/** Một mục báo cáo thành câu — `{ds}` ghép từ tên Photoshop (không dịch, xem `CAU_BAO_CAO`). */
export function cauMuc(t: T, m: MucBaoCao): string {
  const ts: Record<string, string | number> = { ...(m.ts ?? {}) };
  if (m.ds) ts.ds = m.ds.join(', ');
  return t(CAU_BAO_CAO[m.ma], ts);
}

/** Nhóm mục theo lớp (ghi chú cấp tài liệu đứng đầu), giữ thứ tự file. */
function nhomTheoLop(muc: readonly MucBaoCao[]): Array<{ stt: number; lop: string; muc: MucBaoCao[] }> {
  const theo = new Map<number, { stt: number; lop: string; muc: MucBaoCao[] }>();
  for (const m of muc) {
    const g = theo.get(m.stt) ?? { stt: m.stt, lop: m.lop, muc: [] };
    g.muc.push(m);
    theo.set(m.stt, g);
  }
  /* Photoshop bày lớp TRÊN ở đầu bảng — báo cáo đọc theo cùng chiều (stt lớn trước), tài liệu (−1) đầu tiên. */
  return [...theo.values()].sort((a, b) => (a.stt === -1 ? -1 : b.stt === -1 ? 1 : b.stt - a.stt));
}

/** Bản chữ thuần của báo cáo — nút «Chép báo cáo». */
export function baoCaoThanhChu(t: T, b: BaoCaoPsd): string {
  const dong = [
    `${b.tenFile} — ${b.rong}×${b.cao} px`,
    t('{n} layers · {m} folders imported · {k} skipped', { n: b.soLop, m: b.soNhom, k: b.soBo }),
    '',
  ];
  for (const g of nhomTheoLop(b.muc)) {
    dong.push(g.stt === -1 ? t('Document') : g.lop);
    for (const m of g.muc) dong.push(`  • ${cauMuc(t, m)}`);
  }
  return dong.join('\n');
}

export function NutNhapPsd(): React.ReactElement {
  const t = useT();
  const dangNhap = useNhapPsd((s) => s.dangNhap);
  const nhap = async (): Promise<void> => {
    const st = useNhapPsd.getState();
    if (st.dangNhap) return;
    let ten = '';
    try {
      // KHÔNG `await` gì trước lời gọi này — bản trình duyệt phải mở hộp chọn trong cử chỉ bấm.
      const f = await chonFilePsd();
      if (!f) return;
      ten = f.ten;
      st.datDangNhap({ ten, xong: 0, tong: 0 });
      const kq = await chuyenPsd(f, BO_VE_PSD, (xong, tong) => useNhapPsd.getState().datDangNhap({ ten, xong, tong }));
      // R03: lớp ảnh của PSD ghi qua `/import` TRƯỚC khi mở — tự-lưu phiên giữ được, mở lại app vẫn còn.
      await giuAnhCuaDoc(kq.doc, 'psd');
      useStore.getState().openProject(kq.spec, kq.doc);
      useNhapPsd.getState().datBaoCao(kq.baoCao);
    } catch (e) {
      const { cau, ts } = cauLoiPsd(e, ten || 'PSD');
      useStore.getState().pushToast('error', t(cau, ts));
    } finally {
      useNhapPsd.getState().datDangNhap(null);
    }
  };
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={dangNhap !== null}
      title={t('Open a Photoshop template (.psd, 8-bit RGB) as a new canvas — layers, folders, masks and blend modes come along, and a report lists every layer that changed')}
      onClick={() => void nhap()}
      data-design-nhap-psd=""
    >
      <FileInput className="size-4" />{' '}
      {dangNhap
        ? dangNhap.tong
          ? t('Importing {xong}/{tong}…', { xong: dangNhap.xong, tong: dangNhap.tong })
          : t('Importing…')
        : t('Import PSD…')}
    </Button>
  );
}

export function HopBaoCaoPsd(): React.ReactElement | null {
  const t = useT();
  const b = useNhapPsd((s) => s.baoCao);
  const dong = (): void => useNhapPsd.getState().datBaoCao(null);
  const [daChep, setDaChep] = React.useState(false);
  React.useEffect(() => setDaChep(false), [b]);
  if (!b) return null;
  const nhom = nhomTheoLop(b.muc);
  const soDoi = new Set(b.muc.filter((m) => !MA_THONG_TIN.has(m.ma) && m.stt >= 0).map((m) => m.stt)).size;
  const chep = (): void => {
    void navigator.clipboard?.writeText(baoCaoThanhChu(t, b)).then(
      () => setDaChep(true),
      () => undefined,
    );
  };
  return (
    <DialogShell
      title={t('Photoshop import report')}
      subtitle={`${b.tenFile} · ${b.rong}×${b.cao} px`}
      onClose={dong}
      closeLabel={t('Close')}
      width="lg"
      data-design-bao-cao-psd=""
      summary={t('{n} layers · {m} folders imported · {k} skipped', { n: b.soLop, m: b.soNhom, k: b.soBo })}
      actions={
        <Toolbar className="justify-end">
          <Button icon={<ClipboardCopy />} onClick={chep}>
            {daChep ? t('Copied') : t('Copy report')}
          </Button>
          <Button variant="primary" onClick={dong}>
            {t('Close')}
          </Button>
        </Toolbar>
      }
    >
      {soDoi === 0 ? (
        <Callout tone="info" size="sm">
          {t('Every layer came in as it was in Photoshop.')}
        </Callout>
      ) : (
        <p className="text-caption text-ink-soft">
          {t('{n} layers changed on the way in — each one is listed below, top of the Photoshop layer stack first.', { n: soDoi })}
        </p>
      )}
      {/* Lớp ảnh nhập đã ghi qua `/import` lúc mở (R03, 24/09) ⇒ tự-lưu phiên giữ chúng qua lần mở lại app.
          «Lưu file dự án» vẫn là cách mang mẫu sang máy khác (nhúng data:). Câu cũ «chỉ sống trong phiên» nay sai. */}
      <Callout tone="neutral" size="sm">
        {t('Imported layers are kept with your work and come back after a restart. «Save project file» makes one file you can take to another computer.')}
      </Callout>
      {nhom.length > 0 ? (
        <ul className="flex min-h-0 flex-col gap-2">
          {nhom.map((g) => (
            <li key={g.stt} className="flex flex-col gap-0.5 rounded-control bg-surface px-3 py-2">
              <span className="truncate text-body-md text-ink">{g.stt === -1 ? t('Document') : g.lop}</span>
              {g.muc.map((m, i) => (
                <span key={i} className={MA_THONG_TIN.has(m.ma) ? 'text-caption text-ink-mute' : 'text-caption text-ink-soft'}>
                  {cauMuc(t, m)}
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
    </DialogShell>
  );
}
