/**
 * P11 — BẢN CHROME của bàn B-T1 (`gopBen.ts`), chạy trong bàn cân LAYER-PRO (`check:design:layerpro:that`).
 *
 * VAI: chứng minh LOGIC của trang đo bản cài trước khi bản cài chạy nó — mọi hàng xanh trên mã hiện tại, và
 * những hàng canh lỗi phải ĐỎ trên mã hỏng (đối chứng ghi ở commit/biên nhận). KHÔNG phải bằng chứng bản cài:
 *   · engine là engine GIẢ của P10 (`dungSanGia`: `/import` ghi vào một Map, `asset://` đọc lại từ Map);
 *   · «tắt app rồi mở lại» là PHỎNG theo đúng hai bước khôi phục của `designSessionPersist.restoreDesignSession`
 *     (canvas trước qua `restoreDesignSession`, rồi doc qua `restoreDocs` + `rehydrateDoc`) sau khi gỡ tài liệu
 *     khỏi RAM bằng `removePhoto` — bản cài thì đi effect mount thật của `<App>` trong một TIẾN TRÌNH MỚI;
 *   · «xuất» = `renderDesignLayer` (đường dựng nghiêm ngặt của lượt xuất, ASTRA-AUD-011) phủ nền trắng, không
 *     có `/jobs`; «tách nền» = mặt nạ elip tổng hợp đi qua đúng `giuAnhSinh(…, 'cutout')`.
 * Người đọc bảng: hàng P11 xanh ⇒ trang đo nói đúng câu; chỉ `check:design:gopben:app` nói về bản cài.
 */
import { _donSachKho } from '../components/design/nguonAnh';
import { giuAnhSinh } from '../lib/assetLibrary';
import { buildDesignSessionDoc, parseDesignSessionDoc, rehydrateDoc } from '../lib/designSession';
import { renderDesignLayer } from '../lib/designRender';
import type { DesignDoc } from '../lib/design';
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import { gopBenPha1, gopBenPha2, type KetQuaXuat, type MoiTruongGopBen } from './gopBen';
import { taoPsdGopBen } from './gopBenPsd';
import { dungSanGia } from './layerProGop';
import type { Hang } from './layerProVanTay';

const THU = '/private/tmp/p11-gopben';
const convertFileSrc = (p: string): string => `asset://localhost/${encodeURIComponent(p)}`;

async function thanhPng(cv: HTMLCanvasElement): Promise<Blob> {
  const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
  if (!b) throw new Error('toBlob');
  return b;
}

/** «Tách nền» tổng hợp: ảnh gốc · mặt nạ elip đặc ở giữa, ngoài elip trong suốt. */
async function tachNenGia(src: string): Promise<string> {
  const bm = await createImageBitmap(await (await fetch(src)).blob());
  const cv = document.createElement('canvas');
  cv.width = bm.width;
  cv.height = bm.height;
  const c = cv.getContext('2d');
  if (!c) throw new Error('canvas 2D');
  c.drawImage(bm, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  c.beginPath();
  c.ellipse(bm.width / 2, bm.height / 2, bm.width * 0.28, bm.height * 0.4, 0, 0, Math.PI * 2);
  c.fill();
  const png = await thanhPng(cv);
  const aspect = bm.width / bm.height;
  bm.close();
  cv.width = 1;
  cv.height = 1;
  return giuAnhSinh(png, 'cutout', aspect);
}

export async function p11(): Promise<Hang[]> {
  const san = dungSanGia();
  const tepDuAn = new Map<string, string>();
  const main = useStore.getState;
  const st = useDesignStore.getState;
  let soXuat = 0;
  const moi: MoiTruongGopBen = {
    ten: 'ban-can-chrome',
    hoSoMoi: false,
    duongKhongCo: `${THU}-khong-co-file-nay.png`, // khoá đĩa giả KHÔNG có mục nào
    convertFileSrc,
    docPhien: async () => JSON.stringify(buildDesignSessionDoc({ ...main(), docs: st().docs })),
    docTep: async (p) => {
      const b = san.dia.get(p);
      if (!b) throw new Error(`không có ${p}`);
      return new Uint8Array(await b.arrayBuffer());
    },
    moTepDuAn: async (p) => {
      const t = tepDuAn.get(p);
      return t === undefined ? null : new File([t], p.split('/').pop() ?? 'x.retouchdesign', { type: 'application/json' });
    },
    engineVang: (vang) => {
      san.hongImport = vang;
    },
    soImport: () => san.soImport,
    tachNen: tachNenGia,
    xuat: async (ids): Promise<KetQuaXuat> => {
      const outputs: KetQuaXuat['outputs'] = [];
      try {
        for (const id of ids) {
          const spec = main().photos[id]?.canvas;
          const doc: DesignDoc | undefined = st().docs[id];
          if (!spec || !doc) throw new Error(`không có tài liệu ${id}`);
          st().setFrame(spec.w, spec.h);
          const png = await renderDesignLayer(doc, spec.w, spec.h);
          const bm = await createImageBitmap(png.blob);
          const cv = document.createElement('canvas');
          cv.width = spec.w;
          cv.height = spec.h;
          const c = cv.getContext('2d');
          if (!c) throw new Error('canvas 2D');
          c.fillStyle = '#ffffff';
          c.fillRect(0, 0, spec.w, spec.h);
          c.drawImage(bm, 0, 0);
          bm.close();
          const path = `${THU}/xuat/${(soXuat += 1)}.png`;
          san.dia.set(path, await thanhPng(cv));
          outputs.push({ output: path, width: spec.w, height: spec.h });
        }
        return { trangThai: 'done', loi: null, outputs };
      } catch (e) {
        /* Cả lô một job như đường thật: một tài liệu hỏng ⇒ không file nào (xoá phần đã «ghi»). */
        for (const o of outputs) san.dia.delete(o.output);
        return { trangThai: 'failed', loi: e instanceof Error ? e.message : String(e), outputs: [] };
      }
    },
  };

  try {
    const psd = `${THU}/gopben-mau.psd`;
    san.dia.set(psd, new Blob([await taoPsdGopBen()]));
    const { bang: b1, moc } = await gopBenPha1(moi, { psd });

    /* ── «TẮT APP» — đĩa giữ nguyên phiên; người lái làm hỏng file của lớp «sẽ hỏng», ghi hai file dự án ── */
    const phien = await moi.docPhien();
    if (moc.duongDan.hong) san.dia.set(moc.duongDan.hong, new Blob(['khong phai anh — B-T1 P11']));
    tepDuAn.set(`${THU}/gopben.retouchdesign`, moc.duAnText ?? '');
    tepDuAn.set(`${THU}/gopben-hong.retouchdesign`, moc.duAnHongText ?? '');
    const cuaTa = new Set(Object.values(moc.ids).filter(Boolean));
    for (const id of cuaTa) main().removePhoto(id);
    /* Tiến trình mới không có kho ảnh đã giải nén: không dọn thì `asset://` cùng chuỗi của lớp «sẽ hỏng» ăn ảnh
       CŨ trong RAM và lượt xuất «thành công» — đúng thứ bản cài không bao giờ có. */
    _donSachKho();
    const conSot = [...cuaTa].filter((id) => main().photos[id] || st().docs[id]);

    /* ── «MỞ LẠI» — đúng hai bước khôi phục của `designSessionPersist` ──────────────────────────────── */
    const p = parseDesignSessionDoc(phien ?? '{}');
    main().restoreDesignSession(p.canvases.filter((c) => cuaTa.has(c.id)), null);
    const docs: Record<string, DesignDoc> = {};
    for (const [id, d] of Object.entries(p.docs)) if (cuaTa.has(id)) docs[id] = rehydrateDoc(d, convertFileSrc);
    st().restoreDocs(docs);

    const b2 = await gopBenPha2(moi, {
      moc: JSON.parse(JSON.stringify(moc)) as typeof moc,
      duAn: `${THU}/gopben.retouchdesign`,
      duAnHong: `${THU}/gopben-hong.retouchdesign`,
    });
    return [
      ...b1.map((h) => ({ ...h, phep: `P11 L1 · ${h.phep}` })),
      { phep: 'P11 · «tắt app»: gỡ tài liệu khỏi RAM trước khi khôi phục (phép phỏng có nghĩa)', conSot: conSot.length, ...(conSot.length ? { loi: `${conSot.length} tài liệu còn trong RAM` } : {}) },
      ...b2.map((h) => ({ ...h, phep: `P11 L2 · ${h.phep}` })),
    ];
  } finally {
    san.tra();
  }
}
