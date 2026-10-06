/**
 * CHIP VIỆC NỀN CHO SỔ TẢI MODEL (HM-AI-02 + HM-KT-26) — một GƯƠNG của `modelRegistry`.
 *
 * Sổ tải toàn app (`lib/modelRegistry.ts`) đã là nguồn sự thật DUY NHẤT của «app đang tải/dời
 * model nào, tới đâu» — nó sống ngoài mọi thẻ để lượt tải 7 GB không mất số khi Config Hub đóng.
 * Nhưng Config Hub đóng thì cũng không còn pixel nào nói lượt tải đang chạy: Boss bấm tải
 * FLUX.2 rồi quay về dải phim, mười phút sau không biết nó xong chưa. File này chỉ PHẢN CHIẾU
 * sổ ấy sang chip header (`lib/tienTrinhNen.ts`) — không đo gì, không tính lại phần trăm, không
 * hỏi Rust. Cắm MỘT lần ở `main.tsx` (tải model bắt đầu được từ Config Hub của ba workspace).
 *
 * Kết cục: `failed` của sổ ⇒ chip đỏ. Sổ rút việc (`ketThuc`) mang theo `ketCuoi` — `xong` ⇒
 * «Đã tải model», `huy` ⇒ «Đã dừng tải»; chỗ gọi không nói (dọn sổ trước lượt Thử lại) ⇒ chip
 * biến mất không kèm câu nào, vì không ai biết câu nào là thật.
 */
import { useModelRegistry, type HoModel, type ModelRegistryState } from './modelRegistry';
import { noiCau, taoNguoiGhiNen, type CauGuong, type WorkspaceNen } from './tienTrinhNen';
import { getLang, translate } from './i18n';
import { useStore } from '../store/useStore';

type Dich = (k: string, v?: Record<string, string | number>) => string;
const dich: Dich = (k, v) => translate(getLang(), k, v);

/** Họ model → workspace có Config Hub mang thẻ của nó (whisper ở hub Fast Cut, bảy kho AI ở hub Retouch). */
export function workspaceCuaHo(ho: HoModel): WorkspaceNen {
  if (ho === 'whisper') return 'cut';
  if (ho === 'minimax') return 'minimax';
  return 'retouch';
}

type TrichSo = Pick<ModelRegistryState, 'ho' | 'viec' | 'trangThai' | 'phanTram' | 'artifactId' | 'loi' | 'ketCuoi'>;

/**
 * Trạng thái sổ (và bản TRƯỚC — `ketThuc` xoá `viec`, nên câu kết đọc việc từ bản trước) →
 * câu cho người ghi. `moHub` là hành động của chip: mở Config Hub đúng workspace.
 */
export function cauChoModel(s: TrichSo, truoc: TrichSo | null, t: Dich, moHub: () => void): CauGuong {
  if (s.ho !== null) {
    if (s.trangThai === 'failed') {
      return { xong: { nhan: t('Model download failed'), chiTiet: s.loi ?? undefined, ketCuc: 'loi' } };
    }
    const doi = s.viec === 'doi-kho';
    const nhan = doi ? t('Moving models')
      : s.trangThai === 'paused' ? t('Download paused')
        : s.trangThai === 'verifying' ? t('Verifying…')
          : t('Model download');
    return {
      chay: {
        nhan,
        chiTiet: t('{name} — click to open the Config Hub.', { name: s.artifactId ?? '' }),
        // Kiểm file không có tỉ lệ đo được: spinner, không bịa một con số.
        phanTram: s.trangThai === 'verifying' ? null : s.phanTram,
        workspace: workspaceCuaHo(s.ho),
        moLai: moHub,
      },
    };
  }
  if (truoc === null || truoc.ho === null) return null;
  if (s.ketCuoi === 'xong') {
    return { xong: { nhan: truoc.viec === 'doi-kho' ? t('Models moved') : t('Model downloaded'), ketCuc: 'ok' } };
  }
  if (s.ketCuoi === 'huy') return { xong: { nhan: t('Download stopped'), ketCuc: 'dung' } };
  return { bo: true };
}

let daNoi = false;

/** Cắm gương một lần cho cả đời app (idempotent). */
export function initChipNenModel(): void {
  if (daNoi) return;
  daNoi = true;
  const ghi = taoNguoiGhiNen('model', 'model-kho');
  const moHub = () => useStore.getState().setControlCenterOpen(true);
  useModelRegistry.subscribe((s, truoc) => noiCau(ghi, cauChoModel(s, truoc, dich, moHub)));
}
