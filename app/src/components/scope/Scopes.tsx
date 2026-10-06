/**
 * BẢNG SCOPE (HM-RT-02) — vectorscope có vạch da, dạng sóng luma, parade RGB, và bảng số của
 * tối đa bốn điểm đo màu khoá trên khung xem. DỤNG CỤ ĐỌC SỐ: không một đường nào từ đây chảy vào
 * công thức hay bản xuất. Phép tính thuần ở `lib/scope.ts`; dấu điểm đo trên ảnh ở `LopDiemDoMau.tsx`.
 *
 * ==========================================================================================
 * COMPONENT CHUNG — vì sao nằm ở `components/scope/`, không ở `panels/`
 * ==========================================================================================
 * Nó chỉ cần một URL ảnh (`src`) và ba màu kênh — không đọc store Retouch, không biết «ảnh» là gì.
 * Retouch gắn nó dưới `Histogram` (nút bật trên ô biểu đồ); Fast Cut đưa URL khung đang dừng vào đúng
 * prop ấy (`cut/components/ScopeKhungXem.tsx`, SCOPE-FC — quyết định 28: viết chung, gắn Retouch
 * trước). Ba prop tuỳ chọn cho người gọi thứ hai — `diemDo` · `nhanGiu` · `ghiChu` — VẮNG là đúng hành vi
 * của Retouch từng phần tử (gate `check:retouch:scope` chạy không đổi một dòng).
 *
 * ==========================================================================================
 * TẮT LÀ KHÔNG CÓ GÌ · MỞ THÌ MỖI KHUNG MỘT LƯỢT ĐỌC
 * ==========================================================================================
 * `Histogram` chỉ mount file này khi bảng MỞ ⇒ bảng đóng = 0 `Image()`, 0 `getImageData`, 0 effect.
 * Mở: MỖI `src` một lần giải mã + một `getImageData` bản 320 px (CÙNG khổ với `Histogram`) + một
 * `getImageData` nhỏ cho mỗi điểm đo (ô ~19 px đọc ở khổ tự nhiên của tấm xem thử, không phải bản
 * thu nhỏ — trung bình trên bản 320 px là trộn cả má lẫn tóc). Đổi cách xem / theme / cỡ panel ⇒
 * đếm hoặc tô lại từ pixel đã giữ, KHÔNG giải mã lại. Không rAF, không đồng hồ (`docs/BAY-CHUNG.md` §A-13).
 *
 * ==========================================================================================
 * ĐỨNG YÊN KHI ĐANG KÉO MÀU — không đọc pixel của canvas WebGL
 * ==========================================================================================
 * Lúc kéo một nhóm màu, khung đang hiện do `LopLutKeo` vẽ bằng shader và `afterUrl` KHÔNG đổi — nên
 * scope tự đứng yên ở khung cũ. Nó nói ra điều đó (mờ đi + «Cập nhật khi buông tay») thay vì giả vờ
 * đang sống; buông tay ⇒ khung nét về ⇒ `src` mới ⇒ đo lại. Đọc pixel canvas WebGL để «sống» theo
 * tay là một lượt `readPixels` đồng bộ mỗi bước kéo, đúng thứ làm chậm xem thử — cố ý không làm.
 *
 * ==========================================================================================
 * MÀU CỦA VẾT LÀ DỮ LIỆU — cùng ngoại lệ với `Histogram`
 * ==========================================================================================
 * Vết vectorscope tô bằng màu của chính vị trí ấy, parade tô bằng ba màu kênh; đó là dữ liệu, không
 * đi qua token. Mọi thứ KHÔNG phải dữ liệu (lưới, vạch da, nhãn) vẽ bằng `currentColor` của token
 * `ink-mute` / `ink` nên tự lật theo chủ đề sáng/tối. Vết luma đọc mực `ink` từ CSS lúc tô, và tô
 * lại khi `data-theme` đổi.
 */
import React from 'react';
import { Crosshair, X } from 'lucide-react';

import { cn } from '../ui/cn';
import { IconButton, InfoDot, LOP_DOAN_CHON, SegmentedControl } from '../ui';
import { useT } from '../../lib/i18n';
import { docLutKeo, theoDoiLutKeo } from '../../lib/lutKeo';
import {
  GOC_DA_HS,
  GOC_DA_LAB,
  KIEU_SCOPE,
  MAU_GOC,
  SCOPE_SAMPLE_WIDTH,
  TOI_DA_DIEM,
  demScope,
  gocVachDa,
  oDiemDo,
  soDoTuPixel,
  toScope,
  toaDoVector,
  type BinScope,
  type KieuScope,
  type SoDo,
} from '../../lib/scope';
import { useScopeStore } from '../../store/useScopeStore';

export interface ScopesProps {
  /** Ảnh đang hiện — Retouch: `photo.afterUrl ?? photo.beforeUrl` (cùng nguồn với `Histogram`). */
  src: string | null;
  /** Ba màu kênh R · G · B của parade, dạng `rgb(r,g,b)` — người gọi đưa bộ của chính biểu đồ mình. */
  mauKenh: readonly string[];
  className?: string;
  /**
   * Có điểm đo màu không — mặc định CÓ (Retouch). `false`: không nút ⌖, không bảng số, không đọc `diem`,
   * không đếm vào `soNguoiDo` — cho khung xem không có lớp dấu `LopDiemDoMau` (Fast Cut). Để nút ⌖ ở đó là
   * một nút đặt điểm lên một tấm ảnh mà người dùng không nhìn thấy dấu.
   */
  diemDo?: boolean;
  /**
   * Người gọi đang GIỮ khung (Fast Cut: đang phát, đang kéo thanh màu) — bảng mờ đi như lúc kéo màu ở
   * Retouch và nói câu này ở chỗ «Cập nhật khi buông tay». Chưa có khung nào (`src` rỗng) thì câu này đứng
   * giữa ô thay «Đang đọc điểm ảnh…» — không có gì đang được đọc. Vắng ⇒ hành vi cũ.
   */
  nhanGiu?: string | null;
  /** Thay đoạn giải thích trong chấm «?» — mỗi workspace đo trên một thứ khác. Vắng ⇒ câu của Retouch. */
  ghiChu?: string;
}

type TrangThai = 'loading' | 'ready' | 'blocked';

interface MauAnh {
  url: string;
  anh: HTMLImageElement;
  rong: number;
  cao: number;
  data: Uint8ClampedArray;
}

const NHAN_KIEU: Record<KieuScope, { nhan: string; moTa: string }> = {
  hs: {
    nhan: 'Vector',
    moTa: 'Vectorscope — hue around the circle, saturation outward. The dashed line is the skin tone line.',
  },
  lab: {
    nhan: 'Lab',
    moTa: 'Lab a*b* vectorscope — +a to the right, +b up, the rim is chroma 60. The dashed line is the skin tone line.',
  },
  wave: {
    nhan: 'Luma',
    moTa: 'Waveform — each column of the photo, brightness from 0 at the bottom to 255 at the top.',
  },
  parade: {
    nhan: 'RGB',
    moTa: 'RGB parade — the waveform of the red, green and blue channels side by side.',
  },
};

function docMau(image: HTMLImageElement): Omit<MauAnh, 'url' | 'anh'> | null {
  const tuNhienW = image.naturalWidth || SCOPE_SAMPLE_WIDTH;
  const tuNhienH = image.naturalHeight || SCOPE_SAMPLE_WIDTH;
  const scale = Math.min(1, SCOPE_SAMPLE_WIDTH / tuNhienW);
  const rong = Math.max(1, Math.round(tuNhienW * scale));
  const cao = Math.max(1, Math.round(tuNhienH * scale));
  const tam = document.createElement('canvas');
  tam.width = rong;
  tam.height = cao;
  const ctx = tam.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(image, 0, 0, rong, cao);
    return { rong, cao, data: ctx.getImageData(0, 0, rong, cao).data };
  } catch {
    /* Canvas nhiễm bẩn — cùng ghi chú với `Histogram.measure`. */
    return null;
  }
}

/** `rgb(r,g,b)` / `rgb(r g b)` → bộ ba số; hỏng thì xám giữa (vẫn thấy, không ném). */
function docRgb(css: string | null | undefined): [number, number, number] {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(css ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [128, 128, 128];
}

/** Đọc số đo của mọi điểm từ tấm đã giải mã, ở khổ TỰ NHIÊN. */
function docCacDiem(anh: HTMLImageElement, diem: ReadonlyArray<{ id: number; x: number; y: number }>): Array<{ id: number; so: SoDo }> | null {
  const W = anh.naturalWidth;
  const H = anh.naturalHeight;
  if (!W || !H || diem.length === 0) return [];
  const tam = document.createElement('canvas');
  const ctx = tam.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const out: Array<{ id: number; so: SoDo }> = [];
  try {
    for (const d of diem) {
      const o = oDiemDo(d.x, d.y, W, H);
      if (tam.width !== o.w || tam.height !== o.h) {
        tam.width = o.w;
        tam.height = o.h;
      }
      ctx.drawImage(anh, o.x0, o.y0, o.w, o.h, 0, 0, o.w, o.h);
      out.push({ id: d.id, so: soDoTuPixel(ctx.getImageData(0, 0, o.w, o.h).data) });
    }
  } catch {
    return null;
  } finally {
    tam.width = 0;
    tam.height = 0;
  }
  return out;
}

/** Chữ ký số đo làm tròn — «một câu trả lời không đổi thì không được ghi» (`docs/BAY-CHUNG.md` §A-13). */
function kySoDo(ds: Array<{ id: number; so: SoDo }> | null): string {
  if (!ds) return 'hong';
  return ds
    .map(({ id, so }) => `${id}:${so.rgb.map(Math.round).join(',')}:${so.lab.map((v) => Math.round(v)).join(',')}:${so.hue === null ? '-' : Math.round(so.hue)}`)
    .join('|');
}

export function Scopes({ src, mauKenh, className, diemDo, nhanGiu, ghiChu }: ScopesProps): React.ReactElement {
  const t = useT();
  const kieu = useScopeStore((s) => s.kieu);
  const datKieu = useScopeStore((s) => s.datKieu);
  const diem = useScopeStore((s) => s.diem);
  const dangThem = useScopeStore((s) => s.dangThem);
  const datDangThem = useScopeStore((s) => s.datDangThem);
  const xoaDiem = useScopeStore((s) => s.xoaDiem);
  const vao = useScopeStore((s) => s.vao);
  const ra = useScopeStore((s) => s.ra);

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const mauRef = React.useRef<MauAnh | null>(null);
  const binRef = React.useRef<BinScope | null>(null);
  /* Đổi mỗi lần pixel mới về — dep của hai effect đếm/đọc điểm; pixel nằm trong ref, không trong state. */
  const [theHe, setTheHe] = React.useState(0);
  const [trangThai, setTrangThai] = React.useState<TrangThai>('loading');
  const [soDo, setSoDo] = React.useState<Array<{ id: number; so: SoDo }>>([]);
  const kySoDoRef = React.useRef('');

  const lut = React.useSyncExternalStore(theoDoiLutKeo, docLutKeo, docLutKeo);
  const dangKeoMau = !!lut && !!src && lut.nenAfterUrl === src;
  const coDiemDo = diemDo !== false;
  /* Câu «đang giữ khung»: kéo màu của Retouch thắng (nó chỉ xảy ra ở Retouch), rồi tới câu người gọi đưa. */
  const nhanCho = dangKeoMau ? t('Updates on release') : nhanGiu || null;

  /* Có người đo ⇒ lớp dấu trên khung xem được hiện. Đếm, không cờ — xem `useScopeStore`. Bảng không có
     điểm đo thì không phải «người đo»: không bật lớp dấu của workspace khác. */
  React.useEffect(() => {
    if (!coDiemDo) return undefined;
    vao();
    return () => ra();
  }, [vao, ra, coDiemDo]);

  const mauKenhSo = React.useMemo(() => mauKenh.slice(0, 3).map(docRgb), [mauKenh]);

  const ve = React.useCallback(() => {
    const canvas = canvasRef.current;
    const bin = binRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 1;
    const cssH = canvas.clientHeight || 1;
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxW, pxH);
    if (!bin) return;
    const rgba = toScope(bin, docRgb(getComputedStyle(canvas).color), mauKenhSo);
    const off = document.createElement('canvas');
    off.width = bin.rong;
    off.height = bin.cao;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    offCtx.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, bin.rong, bin.cao), 0, 0);
    ctx.imageSmoothingEnabled = true;
    if (bin.kieu === 'hs' || bin.kieu === 'lab') {
      const canh = Math.min(pxW, pxH);
      ctx.drawImage(off, (pxW - canh) / 2, (pxH - canh) / 2, canh, canh);
    } else {
      ctx.drawImage(off, 0, 0, pxW, pxH);
    }
    off.width = 0;
    off.height = 0;
  }, [mauKenhSo]);
  /* Effect nạp pixel gọi `ve` qua ô này: nó không được mang `ve` vào dep — đổi hàm tô không phải lý do giải mã lại. */
  const veRef = React.useRef(ve);
  veRef.current = ve;

  /* ── NẠP PIXEL: một lần mỗi `src`. Giữ khung cũ tới khi khung mới đo xong (luật của `Histogram`). */
  React.useEffect(() => {
    if (!src) {
      mauRef.current = null;
      binRef.current = null;
      setTrangThai('loading');
      return undefined;
    }
    if (!mauRef.current) setTrangThai('loading');
    let huy = false;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (huy) return;
      const t0 = performance.now();
      const p = docMau(image);
      if (!p) {
        mauRef.current = null;
        binRef.current = null;
        setTrangThai('blocked');
        veRef.current();
        return;
      }
      mauRef.current = { url: src, anh: image, ...p };
      const canvas = canvasRef.current;
      if (canvas) canvas.dataset.msDocPixel = (performance.now() - t0).toFixed(2);
      setTheHe((n) => n + 1);
      setTrangThai('ready');
    };
    image.onerror = () => {
      if (huy) return;
      mauRef.current = null;
      binRef.current = null;
      setTrangThai('blocked');
      veRef.current();
    };
    image.src = src;
    return () => {
      huy = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [src]);

  /* ── ĐẾM + TÔ: khi pixel mới về hoặc đổi cách xem. Không giải mã lại. */
  React.useEffect(() => {
    const m = mauRef.current;
    if (!m) return;
    const t0 = performance.now();
    binRef.current = demScope(kieu, m.data, m.rong, m.cao);
    const t1 = performance.now();
    ve();
    const canvas = canvasRef.current;
    if (canvas) {
      /* Móc cho gate và cho bàn đo Chrome thật — công đếm, công tô, số lượt. */
      canvas.dataset.msDem = (t1 - t0).toFixed(2);
      canvas.dataset.msTo = (performance.now() - t1).toFixed(2);
      canvas.dataset.soLanDem = String(Number(canvas.dataset.soLanDem ?? 0) + 1);
      canvas.dataset.kieu = kieu;
    }
  }, [theHe, kieu, ve]);

  /* ── ĐIỂM ĐO: đọc lại khi pixel mới về hoặc điểm dời. Không đổi số ⇒ không `setState`. */
  React.useEffect(() => {
    const m = mauRef.current;
    if (!m || !coDiemDo) return;
    const t0 = performance.now();
    const ds = docCacDiem(m.anh, diem);
    const canvas = canvasRef.current;
    if (canvas) canvas.dataset.msDiem = (performance.now() - t0).toFixed(2);
    const ky = kySoDo(ds);
    if (ky === kySoDoRef.current) return;
    kySoDoRef.current = ky;
    setSoDo(ds ?? []);
  }, [theHe, diem, coDiemDo]);

  /* ── Cỡ panel đổi ⇒ tô lại (bitmap không được giãn). Theme đổi ⇒ tô lại vết luma bằng mực mới. */
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const tat: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => ve());
      ro.observe(canvas);
      tat.push(() => ro.disconnect());
    }
    if (typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(() => ve());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      tat.push(() => mo.disconnect());
    }
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (mq?.addEventListener) {
      mq.addEventListener('change', ve);
      tat.push(() => mq.removeEventListener('change', ve));
    }
    return () => tat.forEach((f) => f());
  }, [ve]);

  /* Tháo ⇒ nhả pixel đang giữ (bản 320 px + tấm đã giải mã) và bitmap canvas. */
  React.useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      mauRef.current = null;
      binRef.current = null;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  const laVector = kieu === 'hs' || kieu === 'lab';
  const soTheoId = new Map(soDo.map((d) => [d.id, d.so]));

  return (
    <div className={cn('w-full', className)} data-scope="" data-scope-trang-thai={trangThai}>
      <div className="mb-2 flex items-center gap-2">
        <SegmentedControl<KieuScope>
          size="sm"
          fullWidth
          className="min-w-0 shrink text-label uppercase"
          aria-label={t('Scope view')}
          options={KIEU_SCOPE.map((k) => ({ value: k, label: t(NHAN_KIEU[k].nhan), title: t(NHAN_KIEU[k].moTa) }))}
          value={kieu}
          onChange={datKieu}
        />
        {coDiemDo ? (
          <IconButton
            variant="ghost"
            size="sm"
            data-scope-them=""
            aria-pressed={dangThem}
            aria-label={t('Add a colour sampler')}
            title={t('Add a colour sampler, then click on the photo — up to {n}. Drag a sampler to move it.', { n: TOI_DA_DIEM })}
            disabled={diem.length >= TOI_DA_DIEM || trangThai !== 'ready'}
            className={dangThem ? LOP_DOAN_CHON : undefined}
            onClick={() => datDangThem(!dangThem)}
          >
            <Crosshair />
          </IconButton>
        ) : null}
      </div>

      <div className="relative h-36 overflow-hidden rounded-chip bg-sunken">
        <canvas
          ref={canvasRef}
          data-scope-canvas=""
          aria-label={t(NHAN_KIEU[kieu].moTa)}
          className={cn('block h-full w-full text-ink transition-opacity', nhanCho ? 'opacity-40' : null)}
        />
        {trangThai === 'ready' ? (
          laVector ? (
            <LuoiVector kieu={kieu as 'hs' | 'lab'} soDo={soDo} />
          ) : (
            <LuoiSong parade={kieu === 'parade'} />
          )
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-caption text-ink-soft">
            {trangThai === 'loading' ? (!src && nhanGiu ? nhanGiu : t('Reading pixels…')) : t('Cannot read this image')}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex h-4 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 text-label-xs-lc text-ink-mute">
          {t('Measured on the preview')}
          <InfoDot label={t('About the scopes')}>
            {ghiChu ??
              t(
                'Scopes and samplers read the preview on screen — an 8-bit JPEG up to 1600 px — not the full-resolution file, so the export can differ by a unit or two. They are read-only: nothing here changes the photo or the export. While a colour slider is being dragged the scopes hold the last frame and update when you let go.',
              )}
          </InfoDot>
        </span>
        {nhanCho ? (
          <span data-scope-cho="" className="shrink-0 text-label-xs-lc text-ink-soft">
            {nhanCho}
          </span>
        ) : null}
      </div>

      {coDiemDo && diem.length ? (
        <div className="mt-2 flex flex-col gap-0.5" data-scope-bang="">
          {/* Nhãn cột GIỮ chữ thường: «a», «b», «h» của Lab là ký hiệu, viết hoa là đọc sai (A/B là tên khác). */}
          <div className="grid grid-cols-[16px_1fr_1fr_40px_20px] items-center gap-2 text-label-xs-lc text-ink-mute">
            <span>#</span>
            <span>R G B</span>
            <span>L a b</span>
            <span title={t('Hue angle in Lab — the skin tone line sits at {deg}°', { deg: GOC_DA_LAB.toFixed(0) })}>h°</span>
            <span />
          </div>
          {diem.map((d) => {
            const so = soTheoId.get(d.id);
            return (
              <div
                key={d.id}
                data-scope-diem={d.id}
                className={cn(
                  'grid grid-cols-[16px_1fr_1fr_40px_20px] items-center gap-2 text-mono-sm text-ink-soft',
                  nhanCho ? 'opacity-40' : null,
                )}
              >
                <span className="text-ink">{d.id}</span>
                <span>{so ? so.rgb.map((v) => Math.round(v)).join(' ') : '—'}</span>
                <span>{so ? so.lab.map((v) => Math.round(v)).join(' ') : '—'}</span>
                <span>{so && so.hue !== null ? `${Math.round(so.hue)}°` : '—'}</span>
                {/* Nút 20 px dựng tại chỗ, không `IconButton sm` (28 px): bốn hàng 28 px là thêm 32 px
                    cho một khối DÍNH đỉnh panel — mỗi pixel ở đây là một pixel thanh trượt bị che. */}
                <button
                  type="button"
                  data-scope-xoa={d.id}
                  aria-label={t('Remove sampler {n}', { n: d.id })}
                  title={t('Remove sampler {n}', { n: d.id })}
                  onClick={() => xoaDiem(d.id)}
                  className="flex size-5 items-center justify-center rounded-tick text-ink-mute transition-colors hover:text-ink"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LƯỚI — SVG `currentColor`, tự lật theo chủ đề
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Vectorscope: bốn vòng 25/50/75/100 %, vạch da, sáu màu gốc, và vị trí các điểm đo. */
function LuoiVector({ kieu, soDo }: { kieu: 'hs' | 'lab'; soDo: Array<{ id: number; so: SoDo }> }) {
  const goc = (gocVachDa(kieu) * Math.PI) / 180;
  const dat = (x: number, y: number) => ({ cx: x, cy: -y });
  return (
    <svg
      data-scope-luoi={kieu}
      viewBox="-1.08 -1.08 2.16 2.16"
      className="pointer-events-none absolute inset-y-0 left-1/2 aspect-square h-full -translate-x-1/2 text-ink-mute"
      aria-hidden="true"
    >
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <circle
          key={r}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          opacity={r === 1 ? 0.9 : 0.5}
        />
      ))}
      <line x1={-1} x2={1} y1={0} y2={0} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.35} />
      <line x1={0} x2={0} y1={-1} y2={1} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.35} />
      {/* VẠCH DA — nét đứt từ tâm ra rìa. */}
      <line
        data-scope-vach-da={(kieu === 'hs' ? GOC_DA_HS : GOC_DA_LAB).toFixed(2)}
        x1={0}
        y1={0}
        x2={Math.cos(goc)}
        y2={-Math.sin(goc)}
        stroke="currentColor"
        className="text-ink-soft"
        strokeWidth={1.5}
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />
      {MAU_GOC.map(({ ten, rgb }) => {
        const [x, y] = toaDoVector(kieu, rgb[0], rgb[1], rgb[2]);
        const { cx, cy } = dat(x * 0.9, y * 0.9);
        return (
          <text key={ten} x={cx} y={cy} fontSize={0.15} fontWeight={500} textAnchor="middle" dominantBaseline="central" fill="currentColor">
            {ten}
          </text>
        );
      })}
      {soDo.map(({ id, so }) => {
        const [x, y] = toaDoVector(kieu, so.rgb[0], so.rgb[1], so.rgb[2]);
        const { cx, cy } = dat(x, y);
        return (
          <g key={id} data-scope-diem-vector={id} className="text-ink">
            <circle cx={cx} cy={cy} r={0.045} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            <text x={cx + 0.08} y={cy - 0.08} fontSize={0.15} fontWeight={600} fill="currentColor" dominantBaseline="central">
              {id}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Dạng sóng / parade: vạch 25/50/75 %, nhãn 255 · 128 · 0 (cùng thang nhóm Levels), vách giữa ba kênh. */
function LuoiSong({ parade }: { parade: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 text-ink-mute" aria-hidden="true" data-scope-luoi={parade ? 'parade' : 'wave'}>
      <svg className="absolute inset-0 h-full w-full">
        {[25, 50, 75].map((p) => (
          <line key={p} x1="0" x2="100%" y1={`${p}%`} y2={`${p}%`} stroke="currentColor" strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
        ))}
        {parade
          ? [1, 2].map((k) => (
              <line key={k} x1={`${(k * 100) / 3}%`} x2={`${(k * 100) / 3}%`} y1="0" y2="100%" stroke="currentColor" strokeWidth={1} opacity={0.8} />
            ))
          : null}
      </svg>
      <span className="absolute top-0.5 left-1 text-label-xs">255</span>
      <span className="absolute top-1/2 left-1 -translate-y-1/2 text-label-xs">128</span>
      <span className="absolute bottom-0.5 left-1 text-label-xs">0</span>
      {parade
        ? ['R', 'G', 'B'].map((k, i) => (
            <span key={k} className="absolute top-0.5 text-label-xs" style={{ left: `calc(${((i + 1) * 100) / 3}% - 12px)` }}>
              {k}
            </span>
          ))
        : null}
    </div>
  );
}
