/**
 * MỘT TRANG ALBUM trên màn hình — tờ giấy + ô ảnh + hai đường hướng dẫn.
 *
 * ================================================================================================
 * BA ĐƯỜNG, VÀ NHẦM CHÚNG LÀ IN HỎNG CẢ QUYỂN
 * ================================================================================================
 *   · mép TỜ GIẤY      — mép của chính component này. Đây là vùng có TRÀN LỀ, ảnh phải phủ kín.
 *   · đường THÀNH PHẨM — thụt vào `tranLeMm`. **Dao xén đi ở đây.** Mọi thứ ngoài đường này sẽ
 *                        biến mất khỏi quyển album; đó là mục đích của tràn lề, không phải lỗi.
 *   · LỀ AN TOÀN       — thụt thêm `leAnToanMm`. Mặt người và chữ phải nằm TRONG đường này: dao
 *                        xén công nghiệp lệch tới vài mm, và một khuôn mặt sát đường thành phẩm
 *                        có thể bị cắt mất trán ở quyển thứ hai trong khi quyển đầu vẫn đẹp.
 *
 * Hai đường sau CHỈ VẼ TRÊN MÀN HÌNH. Chúng không đi vào một pixel nào của file xuất — `albumPx`
 * không biết chúng tồn tại, và `POST /jobs` cũng vậy. Vẽ chúng vào ảnh là in ra có nét mực.
 *
 * ================================================================================================
 * HỆ TOẠ ĐỘ HIỂN THỊ
 * ================================================================================================
 * Trang được thu về `dispW×dispH` px màn hình, còn `cells` là chuẩn hoá 0..1 — nên hộp ô lấy
 * bằng CHÍNH `cellRect()` của `lib/collage.ts` trên khổ hiển thị. Không có phép tính hình học
 * thứ hai ở đây, và đó là điều kiện để «cái tôi thấy» bằng «cái engine dán».
 */
import React from 'react';

import { backgroundCss, cellRect, tilePhoto } from '../../lib/collage';
import { vienPhanTram, type AlbumDoc } from '../../lib/album';
import type { Photo } from '../../lib/types';
import type { ViTriO } from '../../lib/album';
import { AlbumCell, type CuChiAnhO } from './AlbumCell';

export interface AlbumPageProps {
  album: AlbumDoc;
  trangIdx: number;
  /** Khổ HIỂN THỊ của tờ giấy, px CSS. */
  dispW: number;
  dispH: number;
  photos: Readonly<Record<string, Photo | undefined>>;
  /** Khổ file gốc theo `photoId` — người gọi gộp từ `khoAnh` của store và `photo.meta`. */
  khoAnh: Readonly<Record<string, { w: number; h: number } | undefined>>;
  oDangChon: ViTriO | null;
  oDangReQua: ViTriO | null;
  hienDuongDan: boolean;
  onChonO: (v: ViTriO) => void;
  /* Hai cử chỉ CHỈNH ẢNH TRONG Ô — trang chỉ chuyển tiếp, mọi luật nằm ở `AlbumCell` (khi nào
     được chỉnh) và `lib/album.ts` (kẹp biên). Trang không được tự tính gì thêm: nó là nơi DUY
     NHẤT biết hộp ô, và một phép nhân chia thứ hai ở đây là hai hệ toạ độ cho cùng một ô. */
  onKeoAnh?: (c: CuChiAnhO, dxPx: number, dyPx: number, batDau: boolean) => void;
  onPhongAnh?: (c: CuChiAnhO, buoc: number) => void;
}

export const AlbumPage = React.memo(function AlbumPage({
  album,
  trangIdx,
  dispW,
  dispH,
  photos,
  khoAnh,
  oDangChon,
  oDangReQua,
  hienDuongDan,
  onChonO,
  onKeoAnh,
  onPhongAnh,
}: AlbumPageProps): React.ReactElement | null {
  const trang = album.trang[trangIdx];
  if (!trang) return null;
  const doc = trang.doc;

  const tranLe = vienPhanTram(album.kho, album.traiHaiTrang, album.tranLeMm);
  const anToan = vienPhanTram(album.kho, album.traiHaiTrang, album.tranLeMm + album.leAnToanMm);

  return (
    <div
      className="relative shrink-0 overflow-hidden shadow-raised"
      style={{
        width: dispW,
        height: dispH,
        // Nền tờ giấy = nền canvas của chính tài liệu (mặc định trắng) — cùng `backgroundCss` mà
        // collage dùng, nên gradient/màu tự chọn hiện đúng ở đây và ở file xuất.
        background: backgroundCss(doc.background) ?? '#ffffff',
      }}
    >
      {doc.cells.map((cell, i) => {
        const tile = doc.tiles[i];
        if (!tile) return null;
        const photo = tilePhoto(tile, photos) ?? null;
        const kho = tile.photoId ? khoAnh[tile.photoId] : undefined;
        return (
          <AlbumCell
            key={`${trang.id}-${i}`}
            trangIdx={trangIdx}
            oIdx={i}
            cell={cell}
            tile={tile}
            box={cellRect(cell, dispW, dispH, doc.gutter)}
            gutterPct={doc.gutter}
            radiusPct={doc.radius}
            photo={photo}
            srcW={kho?.w ?? null}
            srcH={kho?.h ?? null}
            dangChon={oDangChon?.trangIdx === trangIdx && oDangChon.oIdx === i}
            dangReQua={oDangReQua?.trangIdx === trangIdx && oDangReQua.oIdx === i}
            onChon={() => onChonO({ trangIdx, oIdx: i })}
            onKeoAnh={onKeoAnh}
            onPhongAnh={onPhongAnh}
          />
        );
      })}

      {hienDuongDan ? (
        <div className="pointer-events-none absolute inset-0">
          {/* THÀNH PHẨM — nét liền, đây là đường dao. `outline` chứ không `border`: border chiếm
              chỗ và đẩy hộp con lệch đi một pixel; outline vẽ đè, không tham gia bố cục. */}
          <div
            className="absolute"
            style={{
              left: `${tranLe.x * 100}%`,
              top: `${tranLe.y * 100}%`,
              right: `${tranLe.x * 100}%`,
              bottom: `${tranLe.y * 100}%`,
              outline: '1px solid rgba(240, 68, 56, 0.55)',
            }}
          />
          {/* LỀ AN TOÀN — nét đứt, mềm hơn: nó là lời khuyên, không phải một ranh giới vật lý. */}
          <div
            className="absolute"
            style={{
              left: `${anToan.x * 100}%`,
              top: `${anToan.y * 100}%`,
              right: `${anToan.x * 100}%`,
              bottom: `${anToan.y * 100}%`,
              outline: '1px dashed rgba(21, 112, 239, 0.45)',
            }}
          />
        </div>
      ) : null}
    </div>
  );
});
