/**
 * ĐỒNG BỘ TÀI LIỆU → CANVAS FABRIC — một chiều, diff theo tham chiếu layer.
 *
 * Store là nguồn sự thật (schema `DesignDoc`/`DesignLayer` GIỮ NGUYÊN — hợp đồng KIEM-KE A6). Mỗi
 * lượt store đổi, hàm này duyệt `doc.layers` theo đúng TRẬT TỰ VẼ của bản cũ:
 *   · nhóm clipping theo z-order (dưới → trên): layer thường mở nhóm làm NỀN, `clipped` liền kề
 *     nhập nhóm; chuỗi clipped liên tiếp cùng cắt theo MỘT nền (Photoshop); clipped nằm đáy giữ
 *     cờ nhưng vẽ thường; nền ẨN thì cả chuỗi ẩn; nền là layer VẼ thì không cắt (nói ra, không
 *     giả vờ — panel làm mờ nút clip);
 *   · logo LUÔN trên cùng, ngoài z-order thường (feedback vòng 1).
 * Đối tượng đã có + `obj.layer === layer` + khung không đổi ⇒ không đụng. Khác ⇒ `capNhat`. Loại
 * đổi (chữ thẳng ↔ cong, logo ↔ watermark) ⇒ dựng lại. Id biến mất ⇒ gỡ + `dispose`.
 *
 * MẶT NẠ: layer bị cắt nhận `clipPath` = bản thứ hai của layer nền (`laMatNa`, `absolutePositioned`,
 * không cache). Cùng lớp, cùng `capNhat`, nên nền xoay/lật/bo góc/đổi chữ là mặt nạ theo ngay.
 * `perPixelTargetFind` bật cho layer bị cắt: bấm ngoài glyph nền là bấm XUYÊN — điều `mask-image`
 * cũ không làm được (vế «không cắt hit-area»).
 */
import type { StaticCanvas } from 'fabric';

import type { DesignDoc, DesignLayer } from '../../lib/design';
import { hienThat, khoaCung, khoaTatCa } from '../../lib/designCay';
import type { DoiTuongSkyFabric, HoLop, Khung } from './doiTuong';
import { napAnh } from './nguonAnh';

export interface TrangThaiDongBo {
  ho: Map<string, DoiTuongSkyFabric>;
  /** Mặt nạ theo id LAYER BỊ CẮT (mỗi member một bản, dù cùng nền — Fabric không chia sẻ clipPath). */
  matNa: Map<string, DoiTuongSkyFabric>;
  khung: Khung;
  fxK: number;
}

export function taoTrangThai(): TrangThaiDongBo {
  return { ho: new Map(), matNa: new Map(), khung: { w: 0, h: 0 }, fxK: 1 };
}

export interface TuyChonDongBo {
  /** Tab Thiết kế đang mở — object mới nhận chuột; ngoài tab thì chỉ là hình. */
  editable: boolean;
  /** Layer chữ đang SỬA TẠI CHỖ — ẩn bản canvas, ô contentEditable DOM đè lên đúng chỗ. */
  anId?: string | null;
}

interface MucVe {
  layer: DesignLayer;
  base: DesignLayer | null;
  anTheoNen: boolean;
}

/** Trật tự vẽ + nền cắt của từng layer — chép nguyên luật dựng nhóm của DesignOverlay cũ. */
export function thuTuVe(doc: DesignDoc): MucVe[] {
  const normal = doc.layers.filter((l) => l.kind !== 'logo');
  const logos = doc.layers.filter((l) => l.kind === 'logo');
  const groups: Array<{ base: DesignLayer | null; members: DesignLayer[] }> = [];
  for (const l of normal) {
    const last = groups[groups.length - 1];
    if (l.clipped && last && last.base) last.members.push(l);
    else if (l.clipped) groups.push({ base: null, members: [l] });
    else groups.push({ base: l, members: [] });
  }
  const out: MucVe[] = [];
  for (const g of groups) {
    if (!g.base) {
      for (const m of g.members) out.push({ layer: m, base: null, anTheoNen: false });
      continue;
    }
    out.push({ layer: g.base, base: null, anTheoNen: false });
    const nen = g.base.kind === 'paint' ? null : g.base;
    /* `hienThat` (LAYER-PRO): nền nằm trong thư mục đang tắt mắt cũng là nền ẩn ⇒ cả chuỗi ẩn. */
    for (const m of g.members) out.push({ layer: m, base: nen, anTheoNen: !hienThat(doc, g.base) });
  }
  for (const l of logos) out.push({ layer: l, base: null, anTheoNen: false });
  return out;
}

export function dongBoDoc(
  lop: HoLop,
  canvas: StaticCanvas,
  doc: DesignDoc,
  khung: Khung,
  fxK: number,
  tt: TrangThaiDongBo,
  tc: TuyChonDongBo,
): DoiTuongSkyFabric[] {
  const thuTu = thuTuVe(doc);
  const conLai = new Set(tt.ho.keys());
  const matNaConLai = new Set(tt.matNa.keys());
  const khungDoi = tt.khung.w !== khung.w || tt.khung.h !== khung.h || tt.fxK !== fxK;
  const ra: DoiTuongSkyFabric[] = [];

  for (const muc of thuTu) {
    const { layer, base, anTheoNen } = muc;
    let obj = tt.ho.get(layer.id);
    if (obj && !lop.laCungLoai(obj, layer)) {
      canvas.remove(obj);
      obj.dispose();
      tt.ho.delete(layer.id);
      obj = undefined;
    }
    if (!obj) {
      obj = lop.tao(layer, khung, fxK, false);
      tt.ho.set(layer.id, obj);
      canvas.add(obj);
    } else if (obj.layer !== layer || khungDoi) {
      obj.capNhat(layer, khung, fxK);
    }
    conLai.delete(layer.id);

    const wm = layer.kind === 'logo' && layer.watermark;
    const ghim = wm || layer.kind === 'paint';
    /* LAYER-PRO: khoá tất cả tính cả thư mục tổ tiên khoá; khoá VỊ TRÍ thì vẫn bấm chọn được
       (như Photoshop) nhưng không kéo, không tay nắm cỡ/xoay. */
    const tuongTac = tc.editable && !khoaTatCa(doc, layer) && layer.kind !== 'paint';
    const dungYen = ghim || khoaCung(doc, layer);
    obj.set({
      /* MẮT THẬT (LAYER-PRO): mắt của layer VÀ mắt mọi thư mục tổ tiên — cùng một câu hỏi cho
         khung xem và đường xuất vì cả hai đi qua đúng hàm này. */
      visible: hienThat(doc, layer) && !anTheoNen && tc.anId !== layer.id,
      /* Khoá = «đừng cầm tôi»: không nhận chuột (bấm xuyên xuống layer dưới — bản cũ cũng vậy),
         nhưng chọn từ Layer Manager vẫn hiện khung (hasBorders), không tay nắm. */
      evented: tuongTac,
      selectable: tuongTac,
      hasControls: tuongTac && !dungYen,
      hasBorders: !ghim,
      lockMovementX: dungYen,
      lockMovementY: dungYen,
      lockRotation: dungYen,
      hoverCursor: dungYen ? 'default' : 'move',
      // Bấm ngoài phần hiện của layer bị cắt là bấm xuyên — đúng cảm giác «phần đó không tồn tại».
      perPixelTargetFind: base !== null,
    });

    if (base) {
      let m = tt.matNa.get(layer.id);
      if (m && !lop.laCungLoai(m, base)) {
        m.dispose();
        tt.matNa.delete(layer.id);
        m = undefined;
      }
      if (!m) {
        m = lop.tao(base, khung, fxK, true);
        m.set({ absolutePositioned: true, objectCaching: false, evented: false, selectable: false });
        tt.matNa.set(layer.id, m);
        obj.set({ clipPath: m });
        obj.dirty = true;
      } else {
        if (m.layer !== base || khungDoi) {
          m.capNhat(base, khung, fxK);
          obj.dirty = true;
        }
        if ((obj as { clipPath?: unknown }).clipPath !== m) {
          obj.set({ clipPath: m });
          obj.dirty = true;
        }
      }
      matNaConLai.delete(layer.id);
    } else if ((obj as { clipPath?: unknown }).clipPath) {
      obj.set({ clipPath: undefined });
      obj.dirty = true;
    }
    ra.push(obj);
  }

  for (const id of conLai) {
    const obj = tt.ho.get(id);
    if (obj) {
      canvas.remove(obj);
      obj.dispose();
    }
    tt.ho.delete(id);
  }
  for (const id of matNaConLai) {
    tt.matNa.get(id)?.dispose();
    tt.matNa.delete(id);
  }

  // Z-order: dời từng object về đúng chỉ số — `moveObjectTo` không làm gì khi đã đúng chỗ.
  ra.forEach((obj, i) => {
    if (canvas.item(i) !== obj) canvas.moveObjectTo(obj, i);
  });

  tt.khung = khung;
  tt.fxK = fxK;
  return ra;
}

/**
 * Chờ mọi thứ bất đồng bộ (ảnh nguồn, bitmap cọ) — đường xuất await trước `renderAll`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `nghiemNgat` — HAI KHÁCH, HAI CÂU TRẢ LỜI ĐÚNG (ASTRA-AUD-011, 06/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHUNG XEM gọi hàm này để vẽ lại khi ảnh về. Một logo 404 ở đó không được làm trắng cả trang:
 * người dùng còn phải nhìn thấy phần còn lại thì mới biết chỗ nào thiếu. ⇒ `nghiemNgat` tắt.
 *
 * ĐƯỜNG XUẤT gọi hàm này ngay TRƯỚC `renderAll` + `toBlob`. Ở đó «bỏ qua rồi vẽ tiếp» nghĩa là
 * giao cho người ngoài một file THIẾU ảnh/logo/watermark mà không ai được báo — lỗi duy nhất
 * nằm trong `console.warn` của tab devtool. Đó chính là ASTRA-AUD-011. ⇒ `nghiemNgat` bật, và
 * lượt xuất DỪNG với câu lỗi gọi đúng tên lớp cùng nguồn hỏng.
 *
 * Chỉ tính lớp ĐANG HIỆN: layer tắt mắt và mặt nạ (`tt.matNa`, chỉ vẽ hình học, không nạp ảnh)
 * không có gì để thiếu trong file ra, nên chúng không được phép chặn một lượt xuất hợp lệ.
 */
export function chuanBiTatCa(tt: TrangThaiDongBo, s?: number, ceiling?: number, nghiemNgat = false): Promise<void> {
  const viec: Array<Promise<void>> = [];
  for (const o of tt.ho.values()) viec.push(o.chuanBi(s, ceiling));
  for (const o of tt.matNa.values()) viec.push(o.chuanBi(s, ceiling));
  /* Nền raster của MẶT NẠ LỚP (HM-RT-29, `mask.anh`) — giải nén trước lượt vẽ để đường xuất không bao giờ
     vẽ thiếu mặt nạ. Hỏng thì bỏ qua: mặt nạ vẫn còn nền + nét, lớp không biến mất vì một PNG mặt nạ. */
  for (const o of [...tt.ho.values(), ...tt.matNa.values()]) {
    const anh = o.layer.mask?.anh;
    if (anh) viec.push(napAnh(anh).then(() => { o.dirty = true; }, () => undefined));
  }
  return Promise.all(viec).then(() => {
    if (!nghiemNgat) return;
    const hong = [...tt.ho.values()].filter((o) => o.visible && o.loiNguon);
    if (hong.length === 0) return;
    const ten = (o: (typeof hong)[number]): string => {
      const l = o.layer as { name?: string; kind: string; src?: string };
      const nhan = l.name?.trim() || TEN_LOAI[l.kind] || l.kind;
      return l.src ? `${nhan} (${l.src.slice(0, 120)})` : nhan;
    };
    throw new Error(
      `Không xuất được: ${hong.length} lớp có nguồn ảnh không nạp được — ${hong.map(ten).join('; ')}. ` +
        'Chọn lại nguồn cho các lớp đó (hoặc tắt mắt chúng) rồi xuất lại.',
    );
  });
}

/** Nhãn tiếng Việt của loại lớp, dùng khi layer chưa được đặt tên. */
const TEN_LOAI: Record<string, string> = {
  image: 'Ảnh',
  logo: 'Logo',
  watermark: 'Watermark',
};

/** Dọn trọn trạng thái — lúc gỡ canvas. */
export function xoaTrangThai(tt: TrangThaiDongBo): void {
  for (const o of tt.ho.values()) o.dispose();
  for (const o of tt.matNa.values()) o.dispose();
  tt.ho.clear();
  tt.matNa.clear();
}
