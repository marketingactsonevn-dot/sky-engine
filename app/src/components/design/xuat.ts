/**
 * ĐƯỜNG XUẤT — dựng lớp design thành PNG bằng CHÍNH các đối tượng đang vẽ trên màn hình.
 *
 * ==============================================================================================
 * MỘT BỘ VẼ — nay là hệ quả của kiến trúc, không phải lời hứa phải canh
 * ==============================================================================================
 * `docs/BAY-RETOUCH.md` §C-19 đo: đổi bộ vẽ đắt hơn đổi khổ gấp năm (IoU 0,949 vs 0,986). Bản
 * cũ mount DOM rồi trích sang canvas — vẫn là hai bộ vẽ ở chỗ chữ/mặt nạ. Nay khung xem là canvas
 * Fabric; ở đây dựng LẠI đúng bảy lớp ấy vào một `StaticCanvas` và chỉ đổi CTM.
 *
 * SCENE SIZE = EDIT-FRAME SIZE, SCALED BY k THROUGH THE CTM (measured): text is laid out at the
 * screen fontSize and then multiplied by `viewportTransform`, giving EXACTLY the screen layout
 * (including SF Pro's `trak` table, which spaces text differently at different sizes — so the old
 * `trak`/baseline correction functions have no reason to exist). Every effect px (shadow, border,
 * pill), declared in edit-frame px, is also multiplied by the CTM exactly once ⇒ fxK = 1.
 * No edit frame (an export channel building a doc that was never shown — D8) ⇒ scene = w×h,
 * k = 1, as before. Edit-frame aspect ≠ file aspect (applied to a photo of another size) ⇒ scene
 * height = h/k, and the normalised anchors come out right on their own.
 *
 * TRẦN CANVAS: `w > ceiling` là hết đường (chỉ chia được chiều cao); `h > ceiling` chia 2/4/8 dải:
 * mỗi dải `setDimensions(w × bandH)` + `viewportTransform` dịch −top, `renderAll` rồi dán vào tấm
 * đích (probe pixel, OffscreenCanvas dự phòng — cùng bài bản cũ). Cache đối tượng TẮT (vẽ thẳng ở
 * độ phân giải file), riêng hai họ BUỘC có cache riêng — layer bị cắt (Fabric ép vì `clipPath`)
 * và layer mờ có sơn chồng (`needsItsOwnCache`/`sonChong` bên `doiTuong.ts`, vá 08/09) — nên trần
 * cache được nâng theo ĐÚNG nhu cầu đo được của từng đối tượng rồi trả lại (`noiTranCacheTheoNhuCau`).
 * Và khi chia dải thì `skipOffscreen` phải TẮT, nếu không bóng/quầng thò qua đường ghép bị cull
 * theo hộp bao — cả hai đều có số đo ở chú thích tại chỗ.
 */
import type { DesignDoc } from '../../lib/design';
import type { DesignLayerPng } from '../../lib/designRender';
import { getLang, translate } from '../../lib/i18n';
import { useDesignStore } from '../../store/useDesignStore';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai, type TrangThaiDongBo } from './dongBo';
import { taoHoLop } from './doiTuong';
import type { FabricMod } from './napFabric';

const BAND_COUNTS = [2, 4, 8] as const;

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — `designRender` (câu lỗi xuất) và `lopRieng`
 *  (toast bảng Layer) đưa `message` ra màn hình.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

interface Target {
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  toBlob(): Promise<Blob>;
  release(): void;
}

function probePixel(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(w - 1, h - 1, 1, 1);
    const px = ctx.getImageData(w - 1, h - 1, 1, 1).data;
    ctx.clearRect(w - 1, h - 1, 1, 1);
    return px[0] === 255 && px[3] === 255;
  } catch {
    return false;
  }
}

/** Canvas đích: canvas DOM probe được thì dùng, không thì OffscreenCanvas, không nữa thì null. */
function acquireTarget(w: number, h: number): Target | null {
  {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const real = c.getContext('2d');
    if (real && probePixel(real, w, h)) {
      return {
        ctx: real,
        toBlob: async () => {
          const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
          if (!blob) throw new Error(tr('PNG encoding of the design layer failed.'));
          return blob;
        },
        release: () => {
          c.width = 1;
          c.height = 1;
        },
      };
    }
    c.width = 1;
    c.height = 1;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const c = new OffscreenCanvas(w, h);
      const real = c.getContext('2d');
      if (real && probePixel(real, w, h)) {
        return {
          ctx: real,
          toBlob: () => c.convertToBlob({ type: 'image/png' }),
          release: () => {
            c.width = 1;
            c.height = 1;
          },
        };
      }
      c.width = 1;
      c.height = 1;
    } catch {
      /* rơi xuống null — người gọi báo lỗi có lời */
    }
  }
  return null;
}

/**
 * ══ TRẦN CACHE ĐỦ CHO ĐÚNG THỨ LƯỢT XUẤT NÀY CẦN — CHỨ KHÔNG ĐỂ FABRIC CO ẢNH LẠI ═════════════
 *
 * Vài lớp BUỘC phải có cache riêng ngay trên đường xuất: layer bị cắt (Fabric ép vì `clipPath`)
 * và layer mờ có sơn chồng (`needsItsOwnCache` trong `doiTuong.ts` — xem khối `sonChong` ở đó).
 * Cache ấy to bằng đối tượng Ở KHỔ FILE. Vượt `config.perfLimitSizeTotal` thì Fabric KHÔNG ném:
 * `_limitCacheSize` lặng lẽ CO tấm cache rồi phóng nó lên ⇒ layer đó MỜ trong file giao khách,
 * và không ai được báo.
 *
 * ĐO ĐƯỢC (bàn đo D2.8, Chrome thật): một layer phủ trọn khung, có viền, mờ 0,5, xuất 5000×5000
 * (k = 5) cần tấm cache 5 104² ≈ 26,05 MP trong khi trần cũ chỉ cấp `w·h + 4096` ≈ 25,00 MP —
 * thiếu 4 %, đủ để Fabric co: **39 600 px lệch, maxDelta 27** so với chính nó khi trần vô hạn.
 *
 * Nên hỏi thẳng từng đối tượng nó cần bao nhiêu (`_getCacheCanvasDimensions`, đã gồm lề bóng/
 * quầng/bóng nước của lớp Sky) rồi nới trần vừa đúng nhu cầu. `viewportTransform` phải đặt
 * TRƯỚC khi hỏi, vì `getTotalObjectScaling` nhân zoom canvas — hỏi lúc vpt còn là đơn vị thì
 * mọi con số nhỏ đi đúng k lần và trần vẫn thiếu.
 *
 * CHẶN TRÊN LÀ `ceiling`, KHÔNG PHẢI VÔ HẠN: `ceiling` là cạnh mà `probeCanvasCeiling` đã DỰNG
 * THẬT một canvas vuông rồi đọc lại được một pixel ở góc — tức con số duy nhất trên máy này có
 * bằng chứng. Xin hơn thế là đổi một vết mờ lấy một tấm canvas rỗng, tệ hơn hẳn.
 */
function noiTranCacheTheoNhuCau(F: FabricMod, tt: TrangThaiDongBo, ceiling: number): void {
  let canW = 0;
  let canH = 0;
  for (const o of [...tt.ho.values(), ...tt.matNa.values()]) {
    const d = (o as unknown as { _getCacheCanvasDimensions(): { width: number; height: number } })._getCacheCanvasDimensions();
    canW = Math.max(canW, d.width);
    canH = Math.max(canH, d.height);
  }
  const W = Math.min(ceiling, canW);
  const H = Math.min(ceiling, canH);
  F.config.maxCacheSideLimit = Math.max(F.config.maxCacheSideLimit, W, H);
  F.config.perfLimitSizeTotal = Math.max(F.config.perfLimitSizeTotal, W * H + 4096);
}

export async function xuatLopDesign(F: FabricMod, doc: DesignDoc, w: number, h: number, ceiling: number): Promise<DesignLayerPng> {
  const t0 = performance.now();
  if (w > ceiling) {
    throw new Error(
      tr(
        'This webview can only build a canvas up to {ceiling} px on the long edge, and the design layer needs {w} px of width. Pick a smaller size in the “Image size” box.',
        { ceiling, w },
      ),
    );
  }
  let bandCount = 1;
  if (h > ceiling) {
    const usable = BAND_COUNTS.find((n) => Math.ceil(h / n) <= ceiling);
    if (!usable) {
      throw new Error(
        tr(
          'This webview can only build a canvas up to {ceiling} px on the long edge; the design layer is {h} px tall, so even 8 bands are still {band} px each. Pick a smaller size in the “Image size” box.',
          { ceiling, h, band: Math.ceil(h / 8) },
        ),
      );
    }
    bandCount = usable;
  }

  const frame = useDesignStore.getState().frame;
  const sceneW = frame && frame.w > 0 ? frame.w : w;
  const k = w / sceneW;
  const sceneH = h / k;
  const khung = { w: sceneW, h: sceneH };

  const cfg = { perf: F.config.perfLimitSizeTotal, max: F.config.maxCacheSideLimit };
  F.config.perfLimitSizeTotal = Math.max(cfg.perf, w * h + 4096);
  F.config.maxCacheSideLimit = Math.max(cfg.max, Math.max(w, h) + 64);

  const sc = new F.StaticCanvas(undefined, { enableRetinaScaling: false, renderOnAddRemove: false, width: w, height: Math.ceil(h / bandCount) });
  /* ══ KHÔNG CULL THEO HỘP BAO KHI CHIA DẢI (đo 08/09) ═══════════════════════════════
     Fabric bỏ qua đối tượng nằm ngoài khung nhìn (`FabricObject.render` → `skipOffscreen` +
     `isOnScreen()`, fabric 7.4 `dist/index.mjs:5853`), và phép «ngoài khung» ấy hỏi HỘP BAO.
     Hộp bao KHÔNG chứa bóng · quầng · bóng nước — những thứ `hieuUng.ts` vẽ thò ra ngoài hộp.
     Nên một layer nằm trọn trong dải trên, có quầng thò xuống dải dưới, thì ở lượt dựng dải
     dưới nó bị cull SẠCH và phần quầng ấy biến mất: ảnh ra có một VẾT CẮT NGANG đúng đường ghép.

     ĐO ĐƯỢC (`src/tukiem/gioiHanDesign.ts`, phép D1, Chrome thật, 600×1200, quầng blur 40 thò
     22 px qua đường ghép y = 600), so kênh ĐÃ NHÂN ALPHA:
       · bỏ bản sửa (`skipOffscreen = true`) ... 336 px lệch, maxDelta 5, gọn ở y = 600…603;
         hồ sơ alpha trung bình hàng 598→616 là `1,1,1,1,1,1,1,1,0…` (một dải) so với
         `1,1,0,0,0,0,0,0,0…` (hai dải) — quầng bị CẮT ĐỨT ngay dưới đường ghép;
       · có bản sửa .......................... 0 px;
       · đối chứng âm (bỏ quầng) ............. 0 px · đối chứng dương (dời hình 30 px) 29 652 px.
     Biên độ ở ca này nhỏ (đuôi quầng vốn mờ), nhưng nó tỉ lệ với cái gì thò qua mép: một bóng
     đặc `dy` lớn nằm trọn dưới đường ghép thì mất NGUYÊN cái bóng, không phải mất cái đuôi.

     Tắt cull là cách duy nhất đúng: Fabric không cho khai lề bù cho khung nhìn, và tự nới
     `vptCoords` là sửa vào ruột thư viện. Giá phải trả là mỗi đối tượng dựng lại một lần cho
     mỗi dải, ĐO ĐƯỢC ở hàng D1.3: 7 lớp có bóng+quầng, 400×3200 — `encodeMs` một dải 13–18 ms
     so với tám dải 16–21 ms (ba lượt chạy). Ảnh một dải không mất gì: không có gì «ngoài khung».

     CA NẶNG (hàng D1.2n), để biết mức nghiêm trọng thật: hộp đáy y = 598, bóng đặc `dy` 45 px
     blur 25 đục 0,9 ⇒ cả cái bóng nằm dưới đường ghép. Bỏ bản sửa: **11 102 px lệch, maxΔ 230,
     y = 600…668** — mất nguyên vệt bóng. Có bản sửa: 0 px. */
  sc.skipOffscreen = false;
  const tt = taoTrangThai();
  try {
    dongBoDoc(taoHoLop(F), sc, doc, khung, 1, tt, { editable: false });
    for (const o of tt.ho.values()) o.set({ objectCaching: false });
    /* Đặt thang FILE trước khi hỏi nhu cầu cache — xem khối `noiTranCacheTheoNhuCau`. Vòng lặp
       dải bên dưới đặt lại `viewportTransform` cho từng dải nên dòng này không dính vào bản vẽ. */
    sc.setViewportTransform([k, 0, 0, k, 0, 0]);
    noiTranCacheTheoNhuCau(F, tt, ceiling);
    await document.fonts.ready;
    /* `nghiemNgat = true` — ASTRA-AUD-011: một nguồn ảnh/logo/watermark hỏng phải DỪNG lượt xuất
       ở đây, chứ không đi tiếp để `toBlob` dưới kia giao một file thiếu nội dung mà không ai
       được báo. Caller (`designRender.buildDesignLayers` / `buildKenhDesignLayers`) đã có sẵn
       đường bắt lỗi gọi đúng tên ảnh/kênh; trước 06/09 nó không nhận được gì để bắt. */
    await chuanBiTatCa(tt, k, ceiling, true);
    const buildMs = performance.now() - t0;

    const t1 = performance.now();
    const target = acquireTarget(w, h);
    if (!target) {
      throw new Error(
        tr(
          'The webview could not allocate a {w}×{h} compositing canvas for the design layer (OffscreenCanvas included). Pick a smaller size in the “Image size” box.',
          { w, h },
        ),
      );
    }
    try {
      for (let b = 0; b < bandCount; b += 1) {
        const top = Math.floor((b * h) / bandCount);
        const bottom = Math.floor(((b + 1) * h) / bandCount);
        const bandH = bottom - top;
        if (bandH <= 0) continue;
        sc.setDimensions({ width: w, height: bandH });
        sc.setViewportTransform([k, 0, 0, k, 0, -top]);
        sc.renderAll();
        target.ctx.drawImage(sc.lowerCanvasEl, 0, top);
      }
      const blob = await target.toBlob();
      return { blob, width: w, height: h, buildMs, encodeMs: performance.now() - t1, bands: bandCount };
    } finally {
      target.release();
    }
  } finally {
    F.config.perfLimitSizeTotal = cfg.perf;
    F.config.maxCacheSideLimit = cfg.max;
    xoaTrangThai(tt);
    void sc.dispose().catch(() => undefined);
  }
}
