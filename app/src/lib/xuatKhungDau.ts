/**
 * CỬA XUẤT THẬT của cầu Retouch → MiniMax (HM-AI-18) — vỏ app dựng lúc bấm, `lib/moTrongMiniMax.ts`
 * điều phối. Tách khỏi file điều phối (cùng lẽ `lib/aiEraseCua.ts`): file kia không import
 * `lib/api` nên gate nạp nó bằng `tsx` với cửa giả được.
 *
 * XUẤT QUA `/jobs` — ĐƯỜNG XUẤT THẬT, không một đường vẽ thứ hai: cùng `render_file`, cùng khuôn
 * MỘT KÊNH (P2-A) mà hộp thoại Xuất dùng. Kênh ấy mang `tiLe` + `kieuVua: 'cat'` ⇒ engine cắt BÁM
 * MẶT (`_ep_ti_le` + `_bong_mat`: hộp mọi khuôn mặt nới 0,35 IPD, «không cắt cụt đầu»), rồi
 * `_fit_export` thu về đúng khổ F2V. `design: false` — logo/chữ của lớp design KHÔNG vào khung đầu
 * (h3 sẽ làm chúng trôi/méo theo chuyển động). PNG, EXIF `strip`: ảnh khách chỉ mang pixel sang.
 *
 * FILE RA ở sân tạm `$TMPDIR/sky-h3-khungdau/` — cùng lệ `sky-h3-khungcuoi` (HM-AI-01): không phải
 * sản phẩm giao khách, không lẫn vào thư mục xuất; engine đặt tên nguyên tử (O_EXCL, « (2)»).
 */
import { createJob, renderSize, syncJob, type JobSettings } from './api';
import type { CuaXuatKhungDau, KeHoachXuatKhungDau } from './moTrongMiniMax';

/** Tên sân tạm dưới `$TMPDIR`. */
export const SAN_KHUNG_DAU = 'sky-h3-khungdau';

/** Nhịp hỏi trạng thái job và trần chờ — một ảnh «Nhanh» là 2–4 s, khổ gốc 44,8 MP vài chục giây. */
const NHIP_HOI_MS = 250;
const TRAN_CHO_MS = 300_000;

/** Settings của job xuất khung đầu — thuần, gate soi. */
export function caiDatXuatKhungDau(ke: KeHoachXuatKhungDau, thuMuc: string): JobSettings {
  return {
    outputDir: thuMuc,
    design: false,
    ...(ke.canhChay !== null ? { maxLongEdge: ke.canhChay, fastResize: true } : {}),
    kenh: [{
      id: 'f2v',
      thuMucCon: '',
      maxLongEdge: ke.canhDai,
      tiLe: ke.tiLe,
      kieuVua: 'cat',
      mauVien: null,
      format: 'png',
      quality: 95,
      jpegChroma: null,
      exifOut: 'strip',
    }],
  };
}

/** Tên file ra: `<tên ảnh>-F2V` — MiniMax hiện đúng tên này ở ô «Khung đầu» và trong lịch sử. */
export function tenKhungDau(tenAnh: string): string {
  const stem = tenAnh.replace(/\.[^./\\]+$/, '').trim() || 'anh';
  return `${stem}-F2V`;
}

async function sanTam(): Promise<string> {
  const { tempDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
  return join(await tempDir(), SAN_KHUNG_DAU);
}

const ngu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Cửa thật cho MỘT ảnh — `params` phải là bản chụp lúc bấm (người gọi sao sâu), để Boss kéo tiếp
 * một thanh trong lúc engine xuất không đổi khung đầu đang đi.
 */
export function cuaXuatKhungDauThat(anh: {
  path: string;
  params: Record<string, unknown>;
  ten: string;
}): CuaXuatKhungDau {
  return {
    async khung() {
      const r = await renderSize(anh.path, anh.params, null);
      if (!(r.width > 0 && r.height > 0)) throw new Error('The engine did not return a frame size.');
      return { w: r.width, h: r.height };
    },
    async xuat(ke) {
      const job = await createJob(
        [{ path: anh.path, params: anh.params, outName: tenKhungDau(anh.ten) }],
        caiDatXuatKhungDau(ke, await sanTam()),
      );
      const t0 = Date.now();
      for (;;) {
        const j = await syncJob(job.id, true);
        if (j === null) throw new Error('The engine restarted before the frame was written.');
        if (j.state === 'done') {
          const ra = j.outputs.find((o) => o.kenh === 'f2v') ?? j.outputs[0];
          if (!ra?.output) throw new Error(j.skipped?.[0]?.error ?? 'The engine wrote no frame.');
          return ra.output;
        }
        if (j.state === 'failed' || j.state === 'cancelled') {
          throw new Error(j.error ?? `Export ${j.state}.`);
        }
        if (Date.now() - t0 > TRAN_CHO_MS) throw new Error('The engine took too long to write the frame.');
        await ngu(NHIP_HOI_MS);
      }
    },
  };
}
