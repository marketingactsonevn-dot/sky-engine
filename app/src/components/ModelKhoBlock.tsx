/**
 * THẺ KHO TRỌNG SỐ CỦA CONFIG HUB RETOUCH — MỘT COMPONENT CHO SÁU HỌ MODEL, CHẠY THEO BẢNG MÔ TẢ.
 *
 * Sáu họ (Real-ESRGAN · YOLOX · Grounding DINO · SAM 2.1 · Depth Anything · RestoreFormer) cùng
 * một vòng đời: hỏi kho lúc mở thẻ và sau mỗi việc, tải (đăng ký vào sổ toàn app `modelRegistry`,
 * vì Promise chạy tiếp dù thẻ đã đóng), huỷ, xoá, đổi/dời kho, và câu lỗi theo ĐÚNG mã Rust trả về
 * (`lib/model/loiTaiCopy.ts`, gate `check:model:loitai`). Trước 23/09 đó là sáu file ~240 dòng khác
 * nhau đúng ~50 dòng — một sự thật, sáu vật mang. Nay phần CHUNG sống ở `ModelKhoBlock`, phần RIÊNG
 * của từng họ là một dòng `MoTaKho` trong `MO_TA_KHO` bên dưới. Kho sinh ảnh (sd.cpp) giữ thẻ riêng
 * `SdcppKhoBlock` vì nó mang thêm bảng cài đặt sinh ảnh.
 *
 * VÌ SAO Ở ĐÂY VÀ CHỈ Ở ĐÂY: **chỉ Trung tâm cấu hình được tải/xoá/dời model**;
 * chỗ dùng (hộp thoại Xuất, lối Xoá vật thể của tab AI, hai thanh Ánh sáng 3D / Phục hồi chi tiết)
 * chỉ chỉ đường về đây.
 *
 * MỘT CỬA: mọi `invoke` của một họ sống ở `lib/<họ>/cua*.ts`, tên lệnh GÕ THẲNG tại chỗ gọi (phép 5
 * của `check-drop.mjs` đối chiếu chúng với `generate_handler!`). Bảng mô tả chỉ trỏ tới module cửa.
 *
 * MỘT KHO = MỘT KHỐI (05/09 vòng 3): tên khả năng là vai chính, một chip duy nhất, số liệu riêng xuống
 * khối chi tiết gập ở chân thẻ (`ChiTietKho`, 05/09 vòng 4 CH-01) — đường dẫn chỉ in MỘT lần, trong
 * `ModelRootRow wrap`, nơi nó xuống dòng nên bôi đen chép được cả đuôi.
 */
import { Maximize2, MousePointerClick, ScanSearch, Sparkles, Sun, TextSearch } from 'lucide-react';
import React from 'react';

import { ModelCard, type ModelCardState } from './model/ModelCard';
import { ModelRootRow } from './model/ModelRootRow';
import { ChiTietKho } from './model/ChiTietKho';
import { ConfirmDownloadDialog } from './model/ConfirmDownloadDialog';
import { formatBytes } from '../lib/formatBytes';
import { useT, type TFunction } from '../lib/i18n';
import { loiTaiCopy } from '../lib/model/loiTaiCopy';
import { useModelRegistry, type HoModel } from '../lib/modelRegistry';
import * as cuaDepth from '../lib/depth/cuaAnhSang';
import * as modelDepth from '../lib/depth/model';
import * as cuaEsrgan from '../lib/esrgan/cuaNangAnh';
import * as modelEsrgan from '../lib/esrgan/model';
import * as cuaFaceRestore from '../lib/facerestore/cuaPhucHoi';
import * as modelFaceRestore from '../lib/facerestore/model';
import * as cuaGdino from '../lib/gdino/cuaTimTheoMoTa';
import * as modelGdino from '../lib/gdino/model';
import * as cuaSam from '../lib/sam/cuaChonVung';
import * as modelSam from '../lib/sam/model';
import * as cuaYolox from '../lib/yolox/cuaDoVatThe';
import * as modelYolox from '../lib/yolox/model';

/** Phần chung mọi họ trả về từ `*_kho_san_sang` — hình dạng trùng struct `Kho*` bên Rust. */
export interface KhoCoBan {
  readonly sanSang: boolean;
  readonly thieu: readonly string[];
  readonly kho: string;
  readonly tongByte: number;
}

/** Cửa của một họ — đúng tám hàm mà mỗi `lib/<họ>/cua*.ts` xuất. */
interface CuaKho<K extends KhoCoBan> {
  khoSanSang(): Promise<K>;
  chonKho(): Promise<string | null>;
  datKho(kho: string): Promise<K>;
  moKho(): Promise<void>;
  taiTrongSo(id: string, veTienDo: (tt: { trangThai: string; file: string; daTai: number }) => void): Promise<K>;
  huyTaiTrongSo(id: string): Promise<void>;
  xoaTrongSo(ten: string): Promise<K>;
  doiKho(kho: string, chuyenFile: boolean, veTienDo: (tt: { phanTram: number }) => void): Promise<K>;
}

/** Một dòng số liệu của khối chi tiết (`ChiTietKho`). */
interface SoLieu { nhan: string; gia: string; mono?: boolean }

/** PHẦN RIÊNG của một họ. Mọi chuỗi hiện ra đi qua `t('…')` NGAY TRONG hàm — `check:i18n` đọc chúng. */
export interface MoTaKho<K extends KhoCoBan = KhoCoBan> {
  ho: HoModel;
  /** Mã artifact — hiện trong hộp xác nhận tải và gửi vào sổ toàn app. */
  id: string;
  cua: CuaKho<K>;
  danhSach: readonly { readonly ten: string }[];
  khoChung: string;
  tongByte(): number;
  giayPhep: string;
  name: string;
  icon: React.ReactNode;
  capability(t: TFunction): string;
  unlocks(t: TFunction): string;
  noAlternativeNote?(t: TFunction): string;
  /** Khối chi tiết: kiến trúc + số file/lớp/tỉ lệ. */
  soLieu(t: TFunction, kho: K | null): SoLieu[];
  info(t: TFunction): string;
  /** Có câu «thiếu n/m» trên mặt thẻ khi chưa đủ file — chỉ họ NHIỀU file mà thiếu một phần là chặn. */
  demThieu: boolean;
  /** «Đã cài» nghĩa là gì — mặc định `sanSang` (đủ mọi file). */
  daCai?(kho: K): boolean;
  /** Dòng cảnh báo bán phần — chỉ họ dùng được khi mới có một phần. */
  canhBao?(t: TFunction, kho: K | null): string | null;
}

/** Kiểm từng dòng theo ĐÚNG kiểu kho của họ ấy (`KhoEsrgan` có `tyLe`…), rồi xếp chung vào bảng. */
const moTa = <K extends KhoCoBan>(m: MoTaKho<K>): MoTaKho => m;

/**
 * SÁU HỌ, THỨ TỰ ĐỌC CỦA TAB (xem `KHO_MODEL` bên `ControlCenter`). Mỗi dòng mang lý do riêng của
 * họ ấy — đặc biệt là TÊN, vì tên ở đây là lời khai giấy phép nhìn thấy được.
 */
export const MO_TA_KHO = {
  /* PHÓNG TO (Real-ESRGAN, hộp thoại Xuất). DÙNG ĐƯỢC KHI MỚI CÓ MỘT FILE: thiếu `x2` thì ×4 vẫn
     chạy — thẻ chỉ `missing` khi KHÔNG có file nào, thiếu một file là `installed` kèm dòng cảnh báo
     nói rõ tỉ lệ nào chưa bấm được. Trạng thái khớp với thứ Boss bấm được, không khớp chữ «đủ bộ». */
  esrgan: moTa<cuaEsrgan.KhoEsrgan>({
    ho: 'esrgan', id: 'real-esrgan-x2-x4', cua: cuaEsrgan,
    danhSach: modelEsrgan.DANH_SACH_TRANG, khoChung: modelEsrgan.KHO_CHUNG, tongByte: modelEsrgan.tongByte,
    giayPhep: 'BSD-3-Clause',
    name: 'Real-ESRGAN', icon: <Maximize2 />,
    capability: (t) => t('AI upscaling'),
    // Nhãn mặt thẻ giữ NGẮN (< 25 ký — trần `check:chu` của hub); model video hiện ở hàng số liệu.
    unlocks: (t) => t('Enlarge ×2/×4 on export'),
    soLieu: (t, kho) => [
      { nhan: t('Architecture'), gia: 'RRDBNet ONNX', mono: true },
      { nhan: t('Scales'), gia: kho && kho.tyLe.length > 0 ? kho.tyLe.map((s) => `×${s}`).join(' · ') : '—', mono: true },
      /* HM-AI-30: model VIDEO riêng (SRVGGNet compact) cho tab Phóng to của MiniMax — cùng kho, cùng thẻ. */
      { nhan: t('Video (MiniMax)'), gia: kho?.video ? 'SRVGGNet compact ×4' : '—', mono: true },
    ],
    info: (t) => t('Two photo ONNX files (~64 MB each) and one video ONNX file (~5 MB) live outside the app, next to the image-generation weights, so an app update never re-downloads them.'),
    demThieu: false,
    daCai: (kho) => kho.tyLe.length > 0 || kho.video,
    /* Thiếu ĐÚNG model video mà ảnh đủ ⇒ câu riêng: «Only ×2, ×4 works» là sai (cả hai tỉ lệ ảnh đều
       chạy), cái thiếu là lựa chọn AI của MiniMax. Thiếu file ảnh ⇒ câu cũ, chỉ kể file ảnh. */
    canhBao: (t, kho) => {
      if (!kho || kho.thieu.length === 0) return null;
      const thieuAnh = kho.thieu.filter((f) => f !== modelEsrgan.TEN_MODEL_VIDEO);
      if (thieuAnh.length > 0 && kho.tyLe.length > 0) {
        return t('Only ×{list} works — still missing: {files}', { list: kho.tyLe.join(', ×'), files: thieuAnh.join(', ') });
      }
      if (thieuAnh.length === 0 && !kho.video) {
        return t('Photo ×2/×4 ready — MiniMax AI video upscaling still needs {file}', { file: modelEsrgan.TEN_MODEL_VIDEO });
      }
      return null;
    },
  }),
  /* DÒ VẬT THỂ. ⚠️ NHÃN LÀ «YOLOX», KHÔNG PHẢI «YOLO»: YOLOv8/v11 của Ultralytics là AGPL-3.0 (cấm
     cửa với app bán ra), YOLOX của Megvii là Apache-2.0. MỘT file ⇒ trạng thái nhị phân. */
  yolox: moTa<cuaYolox.KhoYolox>({
    ho: 'yolox', id: 'yolox-s-coco80', cua: cuaYolox,
    danhSach: modelYolox.DANH_SACH_TRANG, khoChung: modelYolox.KHO_CHUNG, tongByte: modelYolox.tongByte,
    giayPhep: modelYolox.GIAY_PHEP,
    name: 'YOLOX-s', icon: <ScanSearch />,
    capability: (t) => t('Object finding'),
    unlocks: (t) => t('Fills the erase mask'),
    noAlternativeNote: (t) => t('Text-prompted detection is the card right below.'),
    soLieu: (t) => [
      { nhan: t('Architecture'), gia: 'COCO-80 ONNX · 640²', mono: true },
      { nhan: t('Classes'), gia: '80', mono: true },
    ],
    info: (t) => t('One ONNX file lives outside the app, next to the other weights, so an app update never re-downloads it.'),
    demThieu: false,
  }),
  /* DÒ THEO MÔ TẢ — NỬA CÒN THIẾU của thẻ YOLOX (80 lớp cố định ⇄ dò theo câu chữ), nên đứng ngay
     dưới nó. HAI file: có ca «thiếu một nửa» thật (model 719 MB về đủ, `vocab.txt` chưa) ⇒ «thiếu n/2». */
  gdino: moTa<cuaGdino.KhoGdino>({
    ho: 'gdino', id: 'grounding-dino-tiny-onnx', cua: cuaGdino,
    danhSach: modelGdino.DANH_SACH_TRANG, khoChung: modelGdino.KHO_CHUNG, tongByte: modelGdino.tongByte,
    giayPhep: modelGdino.GIAY_PHEP,
    name: 'Grounding DINO tiny', icon: <TextSearch />,
    capability: (t) => t('Find by description'),
    unlocks: (t) => t('Type what to erase'),
    noAlternativeNote: (t) => t('Finds things the 80-class detector cannot name — glasses, a microphone, a hand.'),
    soLieu: (t) => [
      { nhan: t('Architecture'), gia: 'Swin-T+BERT ONNX · 800²', mono: true },
      { nhan: t('Files'), gia: String(modelGdino.DANH_SACH_TRANG.length), mono: true },
    ],
    info: (t) => t('One ONNX file plus the BERT vocabulary live outside the app, next to the other weights, so an app update never re-downloads them.'),
    demThieu: true,
  }),
  /* CHỌN VÙNG — bước kế của YOLOX: gọt hộp chữ nhật xuống thành hình của chính vật. ⚠️ NHÃN LÀ
     «SAM 2.1 tiny»: bản `tiny` là một lựa chọn đã đo (`engine/retouch/segment_anything.py`). BỐN
     file ⇒ tải đứt giữa chừng để lại encoder đủ và decoder cụt ⇒ mặt thẻ nói «thiếu n/4». */
  sam: moTa<cuaSam.KhoSam>({
    ho: 'sam', id: 'sam21-hiera-tiny-onnx', cua: cuaSam,
    danhSach: modelSam.DANH_SACH_TRANG, khoChung: modelSam.KHO_CHUNG, tongByte: modelSam.tongByte,
    giayPhep: modelSam.GIAY_PHEP,
    name: 'SAM 2.1 tiny', icon: <MousePointerClick />,
    capability: (t) => t('Region picking'),
    unlocks: (t) => t('Click-tight erase masks'),
    noAlternativeNote: (t) => t('The brush still works without it — this only fills the mask for you.'),
    soLieu: (t) => [
      { nhan: t('Architecture'), gia: 'Hiera-T ONNX · 1024²', mono: true },
      { nhan: t('Files'), gia: String(modelSam.DANH_SACH_TRANG.length), mono: true },
    ],
    info: (t) => t('Four ONNX files live outside the app, next to the other weights, so an app update never re-downloads them.'),
    demThieu: true,
  }),
  /* ÁNH SÁNG 3D. ⚠️ NHÃN GHI «Small» VÀ KHÔNG ĐƯỢC RÚT: Depth Anything V2 **Small** là Apache-2.0,
     Base/Large cùng nhà là CC-BY-NC — cấm thương mại (tầng Rust có `#[test]` canh). Một file. */
  depth: moTa<cuaDepth.KhoDepth>({
    ho: 'depth', id: 'depth-anything-v2-small', cua: cuaDepth,
    danhSach: modelDepth.DANH_SACH_TRANG, khoChung: modelDepth.KHO_CHUNG, tongByte: modelDepth.tongByte,
    giayPhep: modelDepth.GIAY_PHEP,
    name: 'Depth Anything V2 Small', icon: <Sun />,
    capability: (t) => t('3D lighting'),
    unlocks: (t) => t('Light + shadow knobs'),
    soLieu: (t) => [{ nhan: t('Architecture'), gia: 'ViT-S ONNX · 518²', mono: true }],
    info: (t) => t('One ONNX file lives outside the app, next to the other weights, so an app update never re-downloads it.'),
    demThieu: false,
  }),
  /* PHỤC HỒI CHI TIẾT. ⚠️ «RestoreFormer» KHÔNG PHẢI lựa chọn về chất lượng: CodeFormer (S-Lab
     License 1.0) và GFPGAN (bộ giải mã StyleGAN2, giấy phép NVIDIA phi thương mại) đều không dùng
     thương mại được — lý do đầy đủ ở khối GIẤY TỜ đầu `src-tauri/src/facerestore.rs`. Một file. */
  facerestore: moTa<cuaFaceRestore.KhoFaceRestore>({
    ho: 'facerestore', id: 'restoreformer', cua: cuaFaceRestore,
    danhSach: modelFaceRestore.DANH_SACH_TRANG, khoChung: modelFaceRestore.KHO_CHUNG, tongByte: modelFaceRestore.tongByte,
    giayPhep: modelFaceRestore.GIAY_PHEP,
    name: 'RestoreFormer', icon: <Sparkles />,
    capability: (t) => t('Detail restoration'),
    unlocks: (t) => t('Face + skin detail knobs'),
    soLieu: (t) => [{ nhan: t('Architecture'), gia: 'VQ-VAE ONNX · 512²', mono: true }],
    info: (t) => t('One ONNX file lives outside the app, next to the other weights, so an app update never re-downloads it.'),
    demThieu: false,
  }),
} as const;

/** Soi `__TAURI_INTERNALS__`, không try/catch quanh import — chú thích `api.ts`. */
function trongVo(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const cauCua = (e: unknown): string => (typeof e === 'string' ? e : (e as Error)?.message ?? 'khac');

export function ModelKhoBlock({ moTa: m }: { moTa: MoTaKho }) {
  const t = useT();
  const [kho, setKho] = React.useState<KhoCoBan | null>(null);
  const [loi, setLoi] = React.useState<string | null>(null);
  const [dangDoi, setDangDoi] = React.useState(false);
  const [hoiTai, setHoiTai] = React.useState(false);
  const trong = trongVo();

  /* Sổ tải toàn app — selector trả nguyên thuỷ (check:selectors). */
  const regHo = useModelRegistry((s) => s.ho);
  const regTrangThai = useModelRegistry((s) => s.trangThai);
  const regPhanTram = useModelRegistry((s) => s.phanTram);
  const regDaTai = useModelRegistry((s) => s.daTai);
  const regTong = useModelRegistry((s) => s.tong);
  const regTocDo = useModelRegistry((s) => s.tocDoBps);
  const regEta = useModelRegistry((s) => s.etaSec);
  const regFileXong = useModelRegistry((s) => s.fileXong);
  const regFileTong = useModelRegistry((s) => s.fileTong);
  const regLoi = useModelRegistry((s) => s.loi);
  const regTaskId = useModelRegistry((s) => s.taskId);
  const nhipKetThuc = useModelRegistry((s) => s.nhipKetThuc);
  const laViecNay = regHo === m.ho;
  const dangBan = regHo !== null;

  /* Hỏi lúc mount và sau mỗi lần một việc kết thúc — thẻ đóng thì không mount, nên lượt hỏi nằm im
     tới khi Boss thật sự mở thẻ. */
  React.useEffect(() => {
    if (!trong) return;
    let song = true;
    void m.cua.khoSanSang().then((k) => { if (song) setKho(k); }).catch(() => { if (song) setKho(null); });
    return () => { song = false; };
  }, [trong, nhipKetThuc, m]);

  const doi = React.useCallback(() => {
    setLoi(null);
    setDangDoi(true);
    void m.cua.chonKho()
      // Huỷ trong hộp thoại ⇒ `null` ⇒ KHÔNG ĐỘNG GÌ — một cú Huỷ mà vẫn ghi là cú Huỷ nói dối.
      .then((chon) => (chon === null ? null : m.cua.datKho(chon)))
      .then((moi) => { if (moi) setKho(moi); })
      .catch((e: unknown) => { setLoi(cauCua(e)); })
      .finally(() => { setDangDoi(false); });
  }, [m]);

  /* Tải: đăng ký vào sổ toàn app rồi gọi Rust. Promise chạy tiếp dù thẻ đã unmount — đó là lý do
     sổ ở store chứ không ở đây (xem đầu `modelRegistry.ts`). */
  const tai = React.useCallback(() => {
    setHoiTai(false);
    const id = `${m.ho}-tai-${Date.now()}`;
    useModelRegistry.getState().batDau({ ho: m.ho, artifactId: m.id, viec: 'tai', taskId: id, tong: m.tongByte() });
    void m.cua.taiTrongSo(id, (tt) => {
      useModelRegistry.getState().tienDo({
        daTai: tt.daTai,
        fileXong: m.danhSach.findIndex((f) => f.ten === tt.file) + (tt.trangThai === 'xong-file' ? 1 : 0),
        fileTong: m.danhSach.length,
        trangThai: tt.trangThai === 'dang-kiem' ? 'verifying' : 'downloading',
      });
    })
      .then((k) => { setKho(k); useModelRegistry.getState().ketThuc('xong'); })
      .catch((e: unknown) => {
        const cau = typeof e === 'string' ? e : (e as Error)?.message ?? String(e);
        // Huỷ tay không phải lỗi: `.dangtai` còn đó, lần sau nối tiếp.
        if (/huy|cancel/i.test(cau)) useModelRegistry.getState().ketThuc('huy');
        else useModelRegistry.getState().loiViec(cau);
      });
  }, [m]);

  const huy = React.useCallback(() => {
    if (regTaskId) void m.cua.huyTaiTrongSo(regTaskId).catch(() => undefined);
  }, [regTaskId, m]);

  /* Xoá mọi file của họ — ModelCard đã hỏi xác nhận; Rust từ chối khi kho còn `.dangtai`. */
  const xoa = React.useCallback(() => {
    setLoi(null);
    void (async () => {
      let k: KhoCoBan | null = null;
      for (const f of m.danhSach) k = await m.cua.xoaTrongSo(f.ten);
      if (k) setKho(k);
    })().catch((e: unknown) => { setLoi(cauCua(e)); });
  }, [m]);

  /* Dời kho: picker → Rust chép→kiểm→xoá nguồn. Tiến độ vào sổ toàn app (`moving`). */
  const doiVaChuyen = React.useCallback(() => {
    setLoi(null);
    setDangDoi(true);
    void m.cua.chonKho()
      .then(async (chon) => {
        if (chon === null) return null;
        useModelRegistry.getState().batDau({
          ho: m.ho, artifactId: m.id, viec: 'doi-kho', taskId: `${m.ho}-doi-${Date.now()}`, tong: m.tongByte(),
        });
        try {
          const k = await m.cua.doiKho(chon, true, (tt) => {
            useModelRegistry.getState().tienDo({ phanTram: tt.phanTram, trangThai: 'moving' });
          });
          useModelRegistry.getState().ketThuc('xong');
          return k;
        } catch (e) {
          useModelRegistry.getState().loiViec(typeof e === 'string' ? e : String((e as Error)?.message ?? e));
          throw e;
        }
      })
      .then((moi) => { if (moi) setKho(moi); })
      .catch((e: unknown) => { setLoi(cauCua(e)); })
      .finally(() => { setDangDoi(false); });
  }, [m]);

  const duong = kho?.kho ?? m.khoChung;
  const daCai = kho !== null && (m.daCai ? m.daCai(kho) : kho.sanSang);

  /* CÂU LỖI THEO ĐÚNG MÃ RUST TRẢ VỀ (12/09, C41): mỗi mã một câu — đĩa đầy thì chưa tải byte nào,
     sai băm thì Rust vừa xoá bản tải dở nên cú bấm sau tải LẠI TỪ ĐẦU. Mã máy vẫn nằm nguyên trong
     `errorCode` để rê chuột đọc được. */
  const cauLoi = laViecNay && regTrangThai === 'failed' ? loiTaiCopy(regLoi, m.tongByte()) : null;

  const trangThaiThe: ModelCardState = laViecNay
    ? (regTrangThai === 'failed' ? 'error'
      : regTrangThai === 'verifying' ? 'verifying'
        : regTrangThai === 'moving' ? 'moving' : 'downloading')
    : kho === null
      ? (trong ? 'checking' : 'missing')
      : daCai ? 'installed' : 'missing';

  const busyReason = dangBan ? t('A download is running — wait for it to finish first.') : undefined;
  const sizeLabel = formatBytes(m.tongByte());

  return (
    <>
      <ModelCard
        capability={m.capability(t)}
        capabilityIcon={m.icon}
        /* Mặt chính chỉ giữ thứ đang CHẶN: số file/lớp/tỉ lệ nằm ở khối chi tiết, câu «thiếu n/m» (họ
           nhiều file) thì ở lại đây. */
        meta={[
          kho === null
            ? <span>{trong ? t('checking…') : t('installed app only')}</span>
            : daCai || !m.demThieu
              ? null
              : <span>{t('{n} of {m} missing', { n: kho.thieu.length, m: m.danhSach.length })}</span>,
        ]}
        name={m.name}
        state={trangThaiThe}
        sizeLabel={sizeLabel}
        unlocks={m.unlocks(t)}
        folder={duong}
        progress={laViecNay ? {
          percent: regPhanTram, downloaded: regDaTai, total: regTong, speedBps: regTocDo, etaSec: regEta,
          filesDone: regFileXong, filesTotal: regFileTong,
        } : null}
        errorText={cauLoi ? t(cauLoi.caption, cauLoi.captionVars) : null}
        errorCode={regLoi}
        warning={m.canhBao ? m.canhBao(t, kho) : null}
        busyReason={busyReason}
        noAlternativeNote={m.noAlternativeNote?.(t)}
        onDownload={trong ? () => setHoiTai(true) : undefined}
        onCancel={laViecNay ? huy : undefined}
        onRetry={laViecNay ? () => { useModelRegistry.getState().ketThuc(); setHoiTai(true); } : undefined}
        onDelete={trong && daCai ? xoa : undefined}
        footer={(
          <ChiTietKho
            soLieu={m.soLieu(t, kho)}
            thuMuc={(
              <ModelRootRow
                path={duong}
                wrap
                info={m.info(t)}
                onChange={doi}
                onMove={trong ? doiVaChuyen : undefined}
                onOpen={() => void m.cua.moKho()}
                busyReason={!trong ? t('Available in the desktop app.') : dangBan || dangDoi ? busyReason : undefined}
                error={loi !== null ? t('That folder cannot be used — pick one on a writable drive.') : null}
                errorCode={loi}
              />
            )}
          />
        )}
      />
      <ConfirmDownloadDialog
        open={hoiTai}
        name={m.name}
        code={m.id}
        sizeLabel={sizeLabel}
        folder={duong}
        license={m.giayPhep}
        onConfirm={tai}
        onClose={() => setHoiTai(false)}
      />
    </>
  );
}
