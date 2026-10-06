/**
 * CỬA IPC CỦA ĐƯỜNG CHỮ AI (HM-AI-20, lát 1 + lát 2) — nối `chu_llm.rs` với giao diện.
 *
 * Tách khỏi `hopDong.ts` cùng lẽ `lib/sdcpp/cuaSinhAnh.ts`: phần thuần phải nạp được bằng `tsx`
 * (gate `check:vlm:json`), còn mọi thứ chạm Tauri/React sống ở đây. Tên lệnh gõ THẲNG tại chỗ gọi
 * (`invoke<…>('llm_san_sang')`) để phép 5 của `check-drop.mjs` đối chiếu được với `generate_handler!`.
 */
import React from 'react';

import {
  HangLlm,
  ketCucGoiY,
  ketCucTuLoi,
  lyDoLlm,
  yeuCauGoiYChu,
  type KetCucGoiY,
  type KetQuaLlm,
  type LlmSanSang,
  type LyDoLlm,
} from './hopDong';

function trongVo(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function hoiLlmSanSang(): Promise<LlmSanSang> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return invoke<LlmSanSang>('llm_san_sang');
}

/**
 * Hỏi MỘT lần lúc mount. Lỗi IPC (vỏ Rust cũ chưa có lệnh) ⇒ coi như chưa có bộ chạy: nói thật
 * «chưa bấm được», không treo ở «đang hỏi».
 */
export function useLlmSanSang(): { tt: LlmSanSang | null; lyDo: LyDoLlm | null } {
  const vo = trongVo();
  const [tt, setTt] = React.useState<LlmSanSang | null>(null);
  React.useEffect(() => {
    if (!vo) return undefined;
    let song = true;
    hoiLlmSanSang()
      .then((x) => { if (song) setTt(x); })
      .catch(() => {
        if (song) setTt({ san_sang: false, co_engine: false, co_model: false, model: '', model_byte: 0, kho: '' });
      });
    return () => { song = false; };
  }, [vo]);
  return { tt, lyDo: lyDoLlm(tt, vo) };
}

/* ================================================================================================
 * LÁT 2 (24/09) — SINH + HUỶ. Một lượt một lúc (hàng tuần tự); việc nặng của MiniMax do RUST từ
 * chối (`llm-ban:minimax`) — nó biết h3 đang chạy, tầng Fast Cut thì không.
 * ============================================================================================== */

const HANG = new HangLlm(() => null);

async function sinh(yeuCau: ReturnType<typeof yeuCauGoiYChu>): Promise<KetQuaLlm> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return invoke<KetQuaLlm>('llm_sinh', { yeuCau });
}

export async function huySinhChu(): Promise<void> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  await invoke('llm_huy');
}

/** Một lượt gợi ý chữ cho ô `tenO`: sinh → parse an toàn → kiểm (số bịa, quá dài…). Không ném. */
export async function sinhGoiYChu(tenO: string, daDien: Readonly<Record<string, string>>): Promise<KetCucGoiY> {
  try {
    const kq = await HANG.chay(() => sinh(yeuCauGoiYChu(tenO, daDien)));
    return ketCucGoiY(kq, daDien);
  } catch (e) {
    return ketCucTuLoi(e);
  }
}

export interface GoiYChuAi {
  /** Ô đang/đã được gợi ý. */
  readonly oDich: string | null;
  readonly dangChay: boolean;
  readonly goiY: readonly string[];
  /** Mã lỗi của lượt cuối (dịch bằng `cauLoiGoiY`), `null` = không lỗi. */
  readonly loi: string | null;
  chay(tenO: string, daDien: Readonly<Record<string, string>>): void;
  huy(): void;
  xoa(): void;
}

/**
 * Máy trạng thái của nút ✦ — chỉ SỐNG khi nút đã bấm được (`lyDo === null`). Kết quả của một lượt
 * đã bị thay (bấm lại, unmount) bị bỏ — đếm lượt, không tin promise về đúng thứ tự.
 */
export function useGoiYChuAi(): GoiYChuAi {
  const [oDich, setODich] = React.useState<string | null>(null);
  const [dangChay, setDangChay] = React.useState(false);
  const [goiY, setGoiY] = React.useState<readonly string[]>([]);
  const [loi, setLoi] = React.useState<string | null>(null);
  const luot = React.useRef(0);
  React.useEffect(() => () => {
    luot.current += 1;
  }, []);
  const chay = React.useCallback((tenO: string, daDien: Readonly<Record<string, string>>) => {
    const cua = ++luot.current;
    setODich(tenO);
    setDangChay(true);
    setGoiY([]);
    setLoi(null);
    void sinhGoiYChu(tenO, daDien).then((k) => {
      if (cua !== luot.current) return;
      setDangChay(false);
      if (k.loai === 'xong') setGoiY(k.goiY);
      else if (k.loai === 'loi') setLoi(k.ma);
    });
  }, []);
  const huy = React.useCallback(() => {
    void huySinhChu().catch(() => undefined);
  }, []);
  const xoa = React.useCallback(() => {
    luot.current += 1;
    setDangChay(false);
    setGoiY([]);
    setLoi(null);
    setODich(null);
  }, []);
  return { oDich, dangChay, goiY, loi, chay, huy, xoa };
}
