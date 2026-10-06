/**
 * LỚP DẤU «CHỌN TỪNG ĐỐM» (SPOT-01, 18/09) — mỗi đốm bộ dò tìm thấy là một dấu bấm được trên ảnh.
 *
 * ==========================================================================================
 * BOSS THẤY GÌ
 * ==========================================================================================
 *   ○  vòng trắng mảnh      đốm SẼ BỊ XOÁ — bấm để GIỮ lại đúng đốm này;
 *   ◉  vòng xanh + chấm     đốm Boss đã GIỮ bằng tay — bấm lần nữa để xoá lại như cũ;
 *   ◇  thoi xanh lơ         nốt ruồi / tàn nhang đang được BẢO TOÀN vì LOẠI của nó tắt («Face Mole
 *                           Removal» tắt, Freckles = 0…) — không bấm được, chỉ để biết engine thấy
 *                           nó và cố ý chừa ra;
 *   ◌? vòng hổ phách đứt    lựa chọn CẦN XEM LẠI: một đốm từng được giữ mà lượt dò này không còn
 *                           thấy ứng viên nào ở đó — engine bỏ qua nó (không bao giờ rơi sang đốm
 *                           khác); bấm để dọn.
 * Rê chuột lên một dấu: nhãn loại + việc cú bấm sẽ làm, kèm Ô SOI ảnh GỐC ×3 tại đúng chỗ ấy — vì
 * ở khung «sau» đốm đã bị xoá rồi, không có ô soi thì Boss phải đoán cái dấu đang chỉ vào cái gì.
 *
 * ==========================================================================================
 * CÙNG HỘP HÌNH HỌC VỚI MỌI LỚP PHỦ, NẰM NGOÀI `scale()`
 * ==========================================================================================
 * Nhận `left/top/drawW/drawH` từ Viewer nên tự bám zoom/pan; ứng viên ở hệ khung CHƯA BIẾN ĐỔI
 * được chiếu sang khung đang hiện bằng `khungNet.raDiem` + `heSoBanKinh` — đúng phép chiếu của
 * năm cây cọ (cắt · xoay · lật · phối cảnh). Ca app không chiếu được (Bám mắt / Bám chủ thể) thì
 * lớp dấu KHÔNG vẽ bừa: nó nói ra một dòng và đứng ngoài.
 *
 * TRẠNG THÁI TÍNH TẠI CHỖ (`lib/chonDom.ts`, bị ràng vào `spotpick.py` bằng gate
 * `check:retouch:chondom`): cú bấm đổi dấu ngay trong lượt render ấy, không chờ engine.
 * MỘT CHUỖI BẤM = MỘT BƯỚC UNDO: xem `store/chonDomChot.ts`.
 */
import React from 'react';

import { blemishSpots } from '../lib/api';
import type { BlemishSpot, BlemishSpotsResult } from '../lib/api';
import { bangDom, batTatDom, goLoaiTru, type BangDom } from '../lib/chonDom';
import { useT } from '../lib/i18n';
import { heSoBanKinh, raDiem, type ChieuNet } from '../lib/khungNet';
import { toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';
import { ghiChuoiBam } from '../store/chonDomChot';
import { useChonDomStore } from '../store/useChonDomStore';
import { useStore } from '../store/useStore';

export interface ChonDomOverlayProps {
  /** Ảnh đang mở — path + params (bit neck chọn hộp cắt mặt, `blemish.*` quyết định trạng thái). */
  photo: Photo;
  box: { left: number; top: number; drawW: number; drawH: number };
  /** `previewNonce` của store — trúng đúng phiên engine của `/preview`. */
  nonce: number;
  /** Phép chiếu ảnh gốc → khung đang hiện. `null` = app KHÔNG chiếu được khung này. */
  chieu: ChieuNet | null;
  /** Ảnh GỐC cùng hình học với khung đang hiện — nguồn của ô soi. `null` = không có ô soi. */
  beforeUrl: string | null;
}

/** Đứng yên bấy nhiêu ms mới hỏi — cùng nhịp với hai lớp soi kia. */
const DEBOUNCE_MS = 250;
/** Bán kính dấu tối thiểu trên màn (px) — đốm 2 px ở mức fit vẫn phải bấm trúng được. */
const R_DAU_MIN = 5;
/** Vùng bấm tối thiểu (px). */
const R_BAM_MIN = 10;
/** Ô soi: đường kính (px) và độ phóng so với khung đang hiện. */
const O_SOI = 84;
const O_SOI_PHONG = 3;

const CACHE_MAX = 8;
const cache = new Map<string, BlemishSpotsResult>();

function cacheGet(key: string): BlemishSpotsResult | undefined {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cachePut(key: string, value: BlemishSpotsResult): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** Tên loại cho người đọc. `t('…')` LITERAL từng nhánh — gate `check:i18n` chỉ tra được chuỗi tĩnh. */
function tenLoai(t: (s: string) => string, kind: BlemishSpot['kind']): string {
  if (kind === 'acne') return t('Acne');
  if (kind === 'freckle') return t('Freckle');
  if (kind === 'mole') return t('Mole');
  return t('Dark spot');
}

type Re =
  | { loai: 'dom'; i: number }
  | { loai: 'moCoi'; j: number };

export function ChonDomOverlay({ photo, box, nonce, chieu, beforeUrl }: ChonDomOverlayProps) {
  const t = useT();
  const datKetQua = useChonDomStore((s) => s.datKetQua);
  const datDangDo = useChonDomStore((s) => s.datDangDo);
  const datLoi = useChonDomStore((s) => s.datLoi);

  /* Danh sách ứng viên CHỈ phụ thuộc ảnh + hộp cắt mặt (bit neck — `pipeline._crop_for`). Mọi
     thứ khác của recipe đổi trạng thái chứ không đổi danh sách, và trạng thái tính tại chỗ. */
  const neck = photo.params.wrinkle.neck > 0 ? 1 : 0;
  const cacheKey = `${photo.path}|${nonce}|${neck}`;

  const [shown, setShown] = React.useState<{ key: string; kq: BlemishSpotsResult } | null>(null);
  const [re, setRe] = React.useState<Re | null>(null);

  const photoRef = React.useRef(photo);
  photoRef.current = photo;

  React.useEffect(() => {
    setRe(null);
    /* NHẬN ẢNH NGAY GIÂY NÀY, trước cả 250 ms đứng yên: bản trả về của ảnh trước hết nghĩa từ
       đây, mà hàng «Spot markers» dưới panel đọc store chứ không đọc `shown` — để nguyên là nó
       ghép ứng viên ảnh cũ với loại trừ ảnh mới và báo «cần xem lại» sai (xem `ChonDom.tsx`).
       Ghi `anh` = ảnh mới cùng lượt nên `dangDo`/`loi` của lượt hỏi này được hàng ấy nhận. */
    datKetQua(photoRef.current.path, null);
    datLoi(null);
    const hit = cacheGet(cacheKey);
    if (hit) {
      setShown({ key: cacheKey, kq: hit });
      datKetQua(photoRef.current.path, hit);
      datLoi(null);
      return undefined;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const p = photoRef.current;
      datDangDo(true);
      void blemishSpots(p.path, toPlainParams(p.params), nonce, ctrl.signal)
        .then((kq) => {
          cachePut(cacheKey, kq);
          if (ctrl.signal.aborted) return;
          setShown({ key: cacheKey, kq });
          datKetQua(p.path, kq);
          datLoi(null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (!ctrl.signal.aborted) datLoi(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!ctrl.signal.aborted) datDangDo(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
      datDangDo(false);
    };
    /* `cacheKey` gói trọn mọi đầu vào của lượt hỏi (ảnh · nonce · bit neck); `nonce` đã nằm trong
       nó, ba hàm ghi của zustand thì bất biến — kê ra cho đủ luật hooks, không thêm lượt chạy nào. */
  }, [cacheKey, nonce, datKetQua, datDangDo, datLoi]);

  /* Bản trả về của ẢNH TRƯỚC không được vẽ lên ảnh này dù chỉ một khung hình. */
  const kq = shown && shown.key === cacheKey ? shown.kq : null;
  const blemish = photo.params.blemish;
  const spotsOff = blemish.spots_off;
  /* Ba lá mà `loaiDangXoa` đọc — KHÔNG kê cả `blemish`: object ấy đổi tham chiếu ở mọi cú kéo
     thanh của nhóm, mà bảng trạng thái chỉ đổi theo ba lá này và `spots_off`. */
  const { acne_weight: acne, freckle_weight: freckle, remove_moles: moles } = blemish;
  const bang = React.useMemo(
    () => (kq
      ? bangDom(kq.spots, spotsOff, { acne_weight: acne, freckle_weight: freckle, remove_moles: moles },
        kq.w, kq.h)
      : null),
    [kq, spotsOff, acne, freckle, moles],
  );

  if (chieu === null) {
    return (
      <div
        className="pointer-events-none absolute z-10"
        style={{ left: box.left + 8, top: box.top + 8, maxWidth: Math.max(160, box.drawW - 16) }}
      >
        <span className="inline-block rounded-chip bg-black/70 px-2 py-1 text-label-lc text-white">
          {t('Spot markers cannot follow this crop — turn off Horizontal Eye Alignment / Subject Locate to pick spots.')}
        </span>
      </div>
    );
  }
  if (!kq || !bang) return null;

  const canhDai = Math.max(box.drawW, box.drawH);
  const kR = heSoBanKinh(chieu);
  const dat = (x: number, y: number, r: number) => {
    const [u, v] = raDiem(chieu, x, y);
    return { cx: u * box.drawW, cy: v * box.drawH, rPx: r * kR * canhDai };
  };
  const trongKhung = (cx: number, cy: number) =>
    cx >= -R_BAM_MIN && cy >= -R_BAM_MIN && cx <= box.drawW + R_BAM_MIN && cy <= box.drawH + R_BAM_MIN;

  /* ĐỌC RECIPE SỐNG TỪ STORE LÚC BẤM, không đọc `spotsOff` của lượt render: hai cú bấm đến trước
     khi React kịp vẽ lại (bút cảm ứng, chuột bấm đúp, sự kiện dồn) mà cùng tính từ một mảng cũ
     thì cú sau GHI ĐÈ cú trước — đo 18/09 trong Chrome: ba cú bấm dồn chỉ để lại một loại trừ.
     Cùng bài `live.current.spots` của `SpotOverlay`. */
  const song = (): { flat: readonly number[]; b: BangDom } => {
    const flat = useStore.getState().photos[photo.id]?.params.blemish.spots_off ?? spotsOff;
    return flat === spotsOff
      ? { flat, b: bang }
      : { flat, b: bangDom(kq.spots, flat, { acne_weight: acne, freckle_weight: freckle, remove_moles: moles }, kq.w, kq.h) };
  };
  const bam = (i: number) => {
    const { flat, b } = song();
    const next = batTatDom(flat, b, i, kq.spots[i]);
    if (next) ghiChuoiBam(next);
  };
  const donMoCoi = (j: number) => {
    const o = bang.moCoi[j];
    const { flat, b } = song();
    /* Tìm lại ĐÚNG bộ ba ấy trong recipe sống (vị trí có thể đã dời vì một cú bấm dồn trước đó). */
    const con = b.moCoi.find((x) => x.x === o.x && x.y === o.y && x.r === o.r);
    if (con) ghiChuoiBam(goLoaiTru(flat, con.viTri));
    setRe(null);
  };

  /* ── nhãn + ô soi của dấu đang rê ── */
  let nhan: { cx: number; cy: number; dong1: string; dong2: string } | null = null;
  if (re?.loai === 'dom' && kq.spots[re.i]) {
    const c = kq.spots[re.i];
    const p = dat(c.x, c.y, c.r);
    const tt = bang.trangThai[re.i];
    nhan = {
      cx: p.cx,
      cy: p.cy,
      dong1: `${tenLoai(t, c.kind)} · ${
        tt === 'off' ? t('kept by hand') : tt === 'kept' ? t('preserved') : t('will be removed')
      }`,
      dong2:
        tt === 'off'
          ? t('Click to remove it again')
          : tt === 'kept'
            ? c.kind === 'mole'
              ? t('Face Mole Removal is off — moles stay')
              : t('This type is turned down to 0 — it stays')
            : t('Click to keep this spot'),
    };
  } else if (re?.loai === 'moCoi' && bang.moCoi[re.j]) {
    const o = bang.moCoi[re.j];
    const p = dat(o.x, o.y, o.r);
    nhan = {
      cx: p.cx,
      cy: p.cy,
      dong1: t('Needs review'),
      dong2: t('A spot you kept is no longer detected here, so nothing is excluded. Click to clear it.'),
    };
  }
  const nhanTrai = nhan && nhan.cx > box.drawW / 2;
  const nhanTren = nhan && nhan.cy > box.drawH / 2;

  return (
    <div
      className="pointer-events-none absolute z-10"
      style={{ left: box.left, top: box.top, width: box.drawW, height: box.drawH }}
    >
      <svg
        className="absolute inset-0 h-full w-full overflow-hidden"
        role="group"
        aria-label={t('Spot markers')}
      >
        {kq.spots.map((c, i) => {
          const { cx, cy, rPx } = dat(c.x, c.y, c.r);
          if (!trongKhung(cx, cy)) return null;
          const tt = bang.trangThai[i];
          const rDau = Math.max(R_DAU_MIN, rPx * 1.6);
          const dangRe = re?.loai === 'dom' && re.i === i;
          if (tt === 'kept') {
            /* BẢO TOÀN THEO LOẠI — thoi, không bấm được, nhưng rê vẫn nói vì sao nó được chừa. */
            const d = rDau * 1.15;
            const thoi = `M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z`;
            return (
              <g
                key={`k${i}`}
                style={{ pointerEvents: 'auto' }}
                onPointerEnter={() => setRe({ loai: 'dom', i })}
                onPointerLeave={() => setRe(null)}
              >
                <path d={thoi} fill="none" stroke="rgba(0,0,0,.5)" strokeWidth={2.5} />
                <path d={thoi} fill="none" stroke="#7dd3fc" strokeWidth={dangRe ? 1.75 : 1.1} />
              </g>
            );
          }
          const giu = tt === 'off';
          return (
            <g
              key={`d${i}`}
              data-chon-dom=""
              data-stops-pan=""
              data-trang-thai={tt}
              role="switch"
              aria-checked={!giu}
              aria-label={`${tenLoai(t, c.kind)} ${i + 1}`}
              tabIndex={-1}
              style={{ pointerEvents: 'auto', cursor: 'pointer' }}
              onPointerEnter={() => setRe({ loai: 'dom', i })}
              onPointerLeave={() => setRe(null)}
              onClick={(e) => {
                e.stopPropagation();
                bam(i);
              }}
            >
              <circle cx={cx} cy={cy} r={Math.max(R_BAM_MIN, rDau + 3)} fill="transparent" />
              {/* Rê lên thì vòng nới ra để lộ chính cái đốm (hay chỗ nó vừa bị xoá) bên dưới. */}
              <circle
                cx={cx} cy={cy} r={(dangRe ? rDau + 2 : rDau) + 0.75}
                fill="none" stroke="rgba(0,0,0,.5)" strokeWidth={giu ? 3 : 2.25}
              />
              <circle
                cx={cx} cy={cy} r={dangRe ? rDau + 2 : rDau}
                fill="none"
                stroke={giu ? '#34d399' : '#fff'}
                strokeWidth={giu ? 1.75 : dangRe ? 1.5 : 1}
                opacity={giu || dangRe ? 1 : 0.85}
              />
              {giu ? <circle cx={cx} cy={cy} r={1.75} fill="#34d399" stroke="rgba(0,0,0,.5)" strokeWidth={0.75} /> : null}
            </g>
          );
        })}
        {bang.moCoi.map((o, j) => {
          const { cx, cy, rPx } = dat(o.x, o.y, o.r);
          if (!trongKhung(cx, cy)) return null;
          const rDau = Math.max(R_DAU_MIN + 1, rPx * 1.6);
          return (
            <g
              key={`m${o.viTri}`}
              data-chon-dom=""
              data-stops-pan=""
              data-trang-thai="review"
              role="button"
              aria-label={t('Needs review')}
              style={{ pointerEvents: 'auto', cursor: 'pointer' }}
              onPointerEnter={() => setRe({ loai: 'moCoi', j })}
              onPointerLeave={() => setRe(null)}
              onClick={(e) => {
                e.stopPropagation();
                donMoCoi(j);
              }}
            >
              <circle cx={cx} cy={cy} r={Math.max(R_BAM_MIN, rDau + 3)} fill="transparent" />
              <circle cx={cx} cy={cy} r={rDau + 0.75} fill="none" stroke="rgba(0,0,0,.5)" strokeWidth={3} />
              <circle cx={cx} cy={cy} r={rDau} fill="none" stroke="#fbbf24" strokeWidth={1.75} strokeDasharray="3 2.5" />
              <text
                x={cx} y={cy + 3.5} textAnchor="middle" fontSize={10} fontWeight={700}
                fill="#fbbf24" stroke="rgba(0,0,0,.6)" strokeWidth={0.6} paintOrder="stroke"
              >
                ?
              </text>
            </g>
          );
        })}
      </svg>

      {nhan ? (
        <div
          className="pointer-events-none absolute flex items-center gap-2"
          style={{
            left: nhanTrai ? undefined : nhan.cx + 16,
            right: nhanTrai ? box.drawW - nhan.cx + 16 : undefined,
            top: nhanTren ? undefined : nhan.cy + 12,
            bottom: nhanTren ? box.drawH - nhan.cy + 12 : undefined,
            flexDirection: nhanTrai ? 'row-reverse' : 'row',
          }}
        >
          {beforeUrl ? (
            /* Ô SOI ẢNH GỐC — `beforeUrl` render với CÙNG nhóm crop nên toạ độ khung đang hiện
               dùng thẳng được. Nền CSS chứ không `<img>`: một phép dời nền là đủ, không decode lại. */
            <div
              aria-hidden
              className="shrink-0 rounded-full border border-white/80 shadow-raised"
              style={{
                width: O_SOI,
                height: O_SOI,
                backgroundColor: '#000',
                backgroundImage: `url("${beforeUrl}")`,
                backgroundRepeat: 'no-repeat',
                backgroundSize: `${box.drawW * O_SOI_PHONG}px ${box.drawH * O_SOI_PHONG}px`,
                backgroundPosition: `${O_SOI / 2 - nhan.cx * O_SOI_PHONG}px ${O_SOI / 2 - nhan.cy * O_SOI_PHONG}px`,
              }}
            />
          ) : null}
          <div className="max-w-[220px] rounded-chip bg-black/75 px-2 py-1 text-label-xs text-white shadow-resting">
            <div className="text-label-xs">{nhan.dong1}</div>
            <div className="text-white/75">{nhan.dong2}</div>
            {beforeUrl ? <div className="text-white/55">{t('Loupe: the original photo')}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
