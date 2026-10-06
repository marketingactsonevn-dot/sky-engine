/**
 * BỘ SỬA ĐƯỜNG TỐC ĐỘ (HM-FC-08 lát 2 — W03, 24/09) — đồ thị nhỏ của bảng clip, KÉO ĐƯỢC.
 *
 * Trục ngang = vị trí trong phần footage (0…1), trục dọc = log₂ tốc độ (0,25× đáy … 4× đỉnh), vạch đứt = 1×.
 * Kéo một chấm: dọc đổi tốc độ, ngang dời vị trí (hai chấm đầu/cuối chỉ đổi tốc độ). Nhấp đúp lên đồ thị thêm
 * một chấm ngay trên đường; nhấp đúp một chấm giữa (hay Delete khi đang chọn nó) bỏ nó. Phím mũi tên: lên/xuống
 * 1/12 quãng tám, trái/phải 1 %.
 *
 * Một nguồn sự thật: lúc rê chỉ vẽ bản NHÁP tại chỗ; nhả chuột mới ghi MỘT lần qua `onDoi` (⇒ `setSegmentTocDo`,
 * luật `toc-do`, một bước undo). Phím mũi tên ghi mỗi lần bấm nhưng mang `tag` ⇒ gộp một bước undo. Store từ
 * chối (Nam châm tắt mà đường làm clip lấn sang clip kế) ⇒ nháp bỏ, đồ thị về đường cũ.
 * Toán ở `core/tocDo.ts` (`suaDiemDuong` · `themDiemDuong` · `boDiemDuong`). Mực `ink`/`ink-soft`, không màu
 * thương hiệu — cùng luật dải tô xám của thanh trượt.
 */
import { useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import { useT } from '../../lib/i18n';
import { TOC_DO_MAX, TOC_DO_MIN, boDiemDuong, suaDiemDuong, themDiemDuong, type DiemTocDo } from '../core/tocDo';

const W = 240;
const H = 64;
const LE = 5;
const yCua = (v: number) => LE + (1 - (Math.log2(v) + 2) / 4) * (H - 2 * LE);
const vCua = (y: number) => 2 ** ((1 - (y - LE) / (H - 2 * LE)) * 4 - 2);
const xCua = (x: number) => LE + x * (W - 2 * LE);
const phanCua = (px: number) => (px - LE) / (W - 2 * LE);
const BUOC_PHIM_V = 2 ** (1 / 12);

export function SuaDuongTocDo({ duong, onDoi }: {
  duong: readonly DiemTocDo[];
  onDoi: (duong: DiemTocDo[], tag?: string) => void;
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const keo = useRef<number | null>(null);
  const [nhap, datNhap] = useState<DiemTocDo[] | null>(null);
  const hien = nhap ?? duong;

  /* Toạ độ màn hình → toạ độ viewBox qua ma trận THẬT của SVG (khung giữ tỉ lệ, có thể chừa lề hai bên). */
  const toaDo = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: phanCua(p.x), v: vCua(p.y) };
  };
  const batDauKeo = (i: number, e: ReactPointerEvent<SVGCircleElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    keo.current = i;
    datNhap(duong.map((p) => ({ x: p.x, v: p.v })));
  };
  const re = (e: ReactPointerEvent<SVGSVGElement>) => {
    const i = keo.current;
    if (i === null) return;
    const td = toaDo(e);
    if (td) datNhap((cu) => suaDiemDuong(cu ?? duong, i, td));
  };
  const nha = () => {
    if (keo.current === null) return;
    keo.current = null;
    if (nhap && nhap.some((p, k) => p.x !== duong[k]?.x || p.v !== duong[k]?.v)) onDoi(nhap);
    datNhap(null);
  };
  const phim = (i: number, e: ReactKeyboardEvent<SVGCircleElement>) => {
    const p = duong[i];
    let moi: DiemTocDo[] | null = null;
    if (e.key === 'ArrowUp') moi = suaDiemDuong(duong, i, { v: p.v * BUOC_PHIM_V });
    else if (e.key === 'ArrowDown') moi = suaDiemDuong(duong, i, { v: p.v / BUOC_PHIM_V });
    else if (e.key === 'ArrowRight') moi = suaDiemDuong(duong, i, { x: p.x + 0.01 });
    else if (e.key === 'ArrowLeft') moi = suaDiemDuong(duong, i, { x: p.x - 0.01 });
    else if (e.key === 'Delete' || e.key === 'Backspace') moi = boDiemDuong(duong, i);
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (moi) onDoi(moi, 'duong-toc-do-phim');
  };
  const d = hien.map((p, i) => `${i === 0 ? 'M' : 'L'}${xCua(p.x).toFixed(1)},${yCua(p.v).toFixed(1)}`).join(' ');

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="h-16 w-full touch-none select-none rounded-control bg-sunken text-ink-soft"
      data-clip-toc-do-sua
      onPointerMove={re}
      onPointerUp={nha}
      onPointerCancel={nha}
      onDoubleClick={(e) => {
        const td = toaDo(e);
        const moi = td ? themDiemDuong(duong, td.x) : null;
        if (moi) onDoi(moi);
      }}
    >
      <title>{t('Drag a point to change the speed. Double-click the graph to add a point; double-click a point in the middle to remove it.')}</title>
      <line x1={LE} x2={W - LE} y1={yCua(1)} y2={yCua(1)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="3 3" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
      {hien.map((p, i) => (
        <circle
          key={i}
          cx={xCua(p.x)}
          cy={yCua(p.v)}
          r={4.5}
          tabIndex={0}
          role="slider"
          aria-label={t('Ramp point {n}', { n: i + 1 })}
          aria-valuemin={TOC_DO_MIN}
          aria-valuemax={TOC_DO_MAX}
          aria-valuenow={p.v}
          aria-valuetext={`${Number(p.v.toFixed(2))}× · ${Math.round(p.x * 100)} %`}
          data-diem-duong={i}
          className="cursor-grab fill-current stroke-ink outline-none focus-visible:stroke-[3]"
          strokeWidth={1}
          onPointerDown={(e) => batDauKeo(i, e)}
          onKeyDown={(e) => phim(i, e)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            const moi = boDiemDuong(duong, i);
            if (moi) onDoi(moi);
          }}
        />
      ))}
    </svg>
  );
}
