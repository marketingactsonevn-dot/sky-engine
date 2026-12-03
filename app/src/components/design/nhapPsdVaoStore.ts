/**
 * CỬA CHUNG NHẬP PSD VÀO DỰ ÁN — dùng chung cho nút «Nhập PSD…» và kéo-thả file `.psd` (HM-RT-36).
 *
 * Một chỗ giữ luồng duy nhất: đọc byte → `chuyenPsd` (có tiến độ) → ghi lớp ảnh qua `/import`
 * (`giuAnhCuaDoc`) → `openProject(spec, doc)` → cất báo cáo cho `HopBaoCaoPsd`. Giữ tách khỏi
 * `lib/psd/nhapPsd.ts` để tầng `lib/` không import `store/`.
 */
import { giuAnhCuaDoc } from '../../lib/assetLibrary';
import type { TFunction } from '../../lib/i18n';
import { cauLoiPsd, chuyenPsd, docFilePsd, useNhapPsd, type FilePsd } from '../../lib/psd/nhapPsd';
import { useStore } from '../../store/useStore';
import { BO_VE_PSD } from './psdVe';

function laFilePsd(nguon: FilePsd | File | string): nguon is FilePsd {
  return typeof nguon === 'object' && nguon !== null && 'bytes' in nguon && 'ten' in nguon;
}

function tenNguon(nguon: FilePsd | File | string): string {
  if (typeof nguon === 'string') return nguon.split(/[\\/]/).pop() ?? nguon;
  return laFilePsd(nguon) ? nguon.ten : nguon.name;
}

/** Nhập một file `.psd` (từ hộp chọn hoặc kéo-thả) thành canvas Thiết kế mới. Trả `true` khi mở xong. */
export async function nhapPsdVaoDuAn(nguon: FilePsd | File | string, t: TFunction): Promise<boolean> {
  const st = useNhapPsd.getState();
  if (st.dangNhap) return false;
  const ten = tenNguon(nguon) || 'PSD';
  try {
    st.datDangNhap({ ten, xong: 0, tong: 0 });
    const f = laFilePsd(nguon) ? nguon : await docFilePsd(nguon);
    const kq = await chuyenPsd(f, BO_VE_PSD, (xong, tong) =>
      useNhapPsd.getState().datDangNhap({ ten: f.ten, xong, tong }),
    );
    // R03: lớp ảnh của PSD ghi qua `/import` TRƯỚC khi mở — tự-lưu phiên giữ được, mở lại app vẫn còn.
    await giuAnhCuaDoc(kq.doc, 'psd');
    useStore.getState().openProject(kq.spec, kq.doc);
    useNhapPsd.getState().datBaoCao(kq.baoCao);
    return true;
  } catch (e) {
    const { cau, ts } = cauLoiPsd(e, ten);
    useStore.getState().pushToast('error', t(cau, ts));
    return false;
  } finally {
    useNhapPsd.getState().datDangNhap(null);
  }
}
