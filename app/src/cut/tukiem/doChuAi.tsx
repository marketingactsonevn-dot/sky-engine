/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * NÚT ✦ «GỢI Ý CHỮ BẰNG AI TRÊN MÁY» TRONG MẪU DỰNG — `?kichban=chuai` (L1, 27/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-chuai.mjs`. Gate `check:vlm:json` + phép cargo `chu_llm` đo hợp đồng và bộ chạy
 * từng mảnh; thứ chúng KHÔNG chạm là cả chuỗi trong bản cài: nút ✦ THẬT của màn LẤP (`ManLapMau`) → IPC `llm_san_sang`
 * / `llm_sinh` / `llm_huy` → `llama-server` trong `Contents/MacOS/` → Qwen3-4B của kho Sinh ảnh → dòng gợi ý → bấm gợi
 * ý điền ô. Trang mount `ManLapMau` THẬT với một mẫu ba ô chữ (`{{Tên cô dâu}} & {{Tên chú rể}}` + `{{Tiêu đề}}`),
 * gõ hai ô tên bằng input THẬT rồi:
 *   A · nút sáng (`data-llm-ly-do="san-sang"`, không disabled) · bấm ⇒ nút Dừng ⇒ gợi ý hiện (mỗi gợi ý qua lại
 *       `kiemGoiYChu`) · bấm gợi ý đầu ⇒ ô «Tiêu đề» nhận đúng chữ ấy.
 *   B · xoá ô «Tiêu đề», bấm ✦, 250 ms sau khi nút Dừng hiện (bộ chạy còn đang NẠP — đo 26/09: 412–1 169 ms) bấm Dừng
 *       ⇒ về trạng thái nghỉ: không gợi ý, không câu lỗi (lượt bị CẮT, không phải xong).
 *   C · ngồi yên 3 s để người lái thấy KHÔNG còn `llama-server` nào khi app vẫn sống.
 * Mốc là `Date.now()` (đồng hồ tường) — người lái đối chiếu với mẫu `ps` của chính nó. Chữ gợi ý là CHỮ, không có
 * đường nào tới MiniMax/h3. Không `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { ManLapMau } from '../components/HopMauDung';
import { getLang, translate, type Lang } from '../../lib/i18n';
import { kiemGoiYChu } from '../../lib/llm/hopDong';
import { hoiLlmSanSang } from '../../lib/llm/cuaLlm';
import type { FastCutProject } from '../services/projectSchema';
import { duAnMauGoi } from './mauGoiKichBan';

const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}

const DA_DIEN = { 'Tên cô dâu': 'Ngọc Lan', 'Tên chú rể': 'Minh Khang' } as const;
const O_GOI_Y = 'Tiêu đề';

/** Mẫu của kịch bản gói mẫu (đường tư liệu giả — màn LẤP không mở file nào trước khi Boss chọn) + một ô chữ thứ ba. */
function mauBaO(): FastCutProject {
  const p = duAnMauGoi({ intro: '/khong-co/intro.mp4', logo: '/khong-co/logo.png', nhac: '/khong-co/nhac.m4a', mauO: '/khong-co/o.mp4' });
  const t1 = p.overlays.find((o) => o.id === 't1');
  return t1 ? { ...p, overlays: [...p.overlays, { ...t1, id: 't2', text: `{{${O_GOI_Y}}}`, positionY: 20 }] } : p;
}

/** Gõ vào input do React điều khiển: setter gốc + sự kiện `input` (đúng đường một phím gõ đi qua). */
function go(el: HTMLInputElement, v: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export interface KetQuaChuAi {
  ok: boolean;
  loi?: string;
  lang: Lang;
  sanSang?: unknown;
  nut: { lyDo: string | null; tat: boolean | null; title: string | null };
  a: { bam: number; dung: number | null; xong: number | null; msToiGoiY: number | null; goiY: string[]; loiUi: string | null;
    kiemLai: { ok: boolean; bo: number }; dienVao: string | null };
  b: { bam: number; dung: number | null; huy: number | null; nghi: number | null; msHuyToiNghi: number | null; coGoiY: boolean; loiUi: string | null };
  c: { tu: number; den: number };
}

/** Ghi vào `kq` dần từng pha — trang ném giữa chừng thì phần đã đo vẫn được nộp. */
async function doChuAi(host: HTMLElement, kq: KetQuaChuAi): Promise<void> {
  const tr = (s: string, v?: Record<string, string>) => translate(kq.lang, s, v);
  try {
    kq.sanSang = await hoiLlmSanSang();
  } catch (e) {
    kq.sanSang = `loi: ${String(e)}`;
  }

  createRoot(host).render(
    React.createElement(ManLapMau, { mau: mauBaO(), tenMau: 'Tự kiểm ✦', onQuayLai: () => {}, onDong: () => {} }),
  );
  const nut = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('button[data-llm-ly-do]');
  const nutDung = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(`button[aria-label="${tr('Stop suggesting')}"]`);
  const khoiGoiY = (): HTMLElement | null => document.querySelector<HTMLElement>(`[aria-label="${tr('Suggestions for “{field}”', { field: O_GOI_Y })}"]`);
  const loiUi = (): string | null => document.querySelector(`section[aria-label="${tr('Text fields')}"] p.text-danger`)?.textContent ?? null;
  const o = (i: number): HTMLInputElement | null => document.querySelector<HTMLInputElement>(`#mau-chu-${i}`);

  if (!(await cho(() => nut() !== null && nut()?.dataset.llmLyDo !== 'dang-hoi' && o(2) !== null, 15_000))) {
    throw new Error(`nút ✦ không hiện/không hỏi xong (lyDo=${nut()?.dataset.llmLyDo ?? 'vắng'})`);
  }
  go(o(0)!, DA_DIEN['Tên cô dâu']);
  go(o(1)!, DA_DIEN['Tên chú rể']);
  await cho(() => (nut()?.title ?? '').includes(O_GOI_Y), 2_000);
  kq.nut = { lyDo: nut()?.dataset.llmLyDo ?? null, tat: nut()?.disabled ?? null, title: nut()?.title ?? null };
  if (kq.nut.lyDo !== 'san-sang' || kq.nut.tat) throw new Error(`nút ✦ không sáng: ${JSON.stringify(kq.nut)}`);

  /* ── A · một lượt trọn ─────────────────────────────────────────────────────────────────── */
  kq.a.bam = Date.now();
  nut()!.click();
  if (await cho(() => nutDung() !== null, 5_000)) kq.a.dung = Date.now();
  await cho(() => khoiGoiY() !== null || loiUi() !== null, 120_000, 20);
  kq.a.xong = Date.now();
  kq.a.msToiGoiY = kq.a.xong - kq.a.bam;
  kq.a.loiUi = loiUi();
  const nutGoiY = [...(khoiGoiY()?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
  kq.a.goiY = nutGoiY.map((b) => b.textContent ?? '');
  const kl = kiemGoiYChu({ goiY: kq.a.goiY }, DA_DIEN);
  kq.a.kiemLai = { ok: kl.ok && kl.bo.length === 0, bo: kl.bo.length };
  if (nutGoiY[0]) {
    nutGoiY[0].click();
    await cho(() => o(2)?.value === kq.a.goiY[0], 2_000);
    kq.a.dienVao = o(2)?.value ?? null;
  }

  /* ── B · huỷ giữa lúc nạp ──────────────────────────────────────────────────────────────── */
  go(o(2)!, '');
  await cho(() => (nut()?.title ?? '').includes(O_GOI_Y) && nut()?.disabled === false, 2_000);
  await ngu(1_000); // khe yên giữa hai lượt: người lái phải thấy 0 bộ chạy ở đây (bộ chạy MỘT tiến trình mỗi lượt)
  kq.b.bam = Date.now();
  nut()!.click();
  if (await cho(() => nutDung() !== null, 5_000)) {
    kq.b.dung = Date.now();
    await ngu(250);
    kq.b.huy = Date.now();
    nutDung()!.click();
    if (await cho(() => nutDung() === null && nut() !== null, 10_000, 10)) kq.b.nghi = Date.now();
    kq.b.msHuyToiNghi = kq.b.nghi !== null ? kq.b.nghi - kq.b.huy : null;
  }
  await ngu(300);
  kq.b.coGoiY = khoiGoiY() !== null;
  kq.b.loiUi = loiUi();

  /* ── C · app sống, không lượt nào ──────────────────────────────────────────────────────── */
  kq.c.tu = Date.now();
  await ngu(3_000);
  kq.c.den = Date.now();
  kq.ok = true;
}

/** Đường vào của `?kichban=chuai` — nộp kết quả qua Tauri. */
export async function chayDoChuAi(): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const nop = async (kq: unknown): Promise<void> => {
    try { await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); } catch { /* không còn cửa nào để báo */ }
  };
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  const kq: KetQuaChuAi = {
    ok: false, lang: getLang(),
    nut: { lyDo: null, tat: null, title: null },
    a: { bam: 0, dung: null, xong: null, msToiGoiY: null, goiY: [], loiUi: null, kiemLai: { ok: false, bo: 0 }, dienVao: null },
    b: { bam: 0, dung: null, huy: null, nghi: null, msHuyToiNghi: null, coGoiY: false, loiUi: null },
    c: { tu: 0, den: 0 },
  };
  try {
    await doChuAi(host, kq);
  } catch (e) {
    kq.loi = String(e instanceof Error ? e.stack || e.message : e);
  }
  await nop(kq);
}
