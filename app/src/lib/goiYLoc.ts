/**
 * GỢI Ý LỌC ẢNH (HM-AI-04 · HM-AI-28 · HM-RT-17, cụm C16) — hợp đồng phía app.
 *
 * Engine (`engine/retouch/culling.py`, route `POST /cull` trên hàng job RIÊNG) chấm từng tấm: mắt
 * nhắm (blendshapes MediaPipe), mờ nét (Laplacian + vùng nét hai thang kiểu RawTherapee, đo trên
 * ô mặt chuẩn theo IPD), sai sáng (L* của da). Kết quả là một NHÃN CỦA MÁY — `Photo.goiY`:
 *
 *   · KHÔNG BAO GIỜ chạm `cull` (Giữ/Loại là quyết định của Boss — luật 🅥2 «chỉ gợi ý»);
 *   · không vào undo, không làm `dirty`, không đổi một bit ảnh;
 *   · VẮNG = chưa chấm. `co` rỗng = «không có gì gợi ý», KHÔNG phải «ảnh đạt».
 *
 * File này THUẦN (kiểu + cửa kiểm), không import store: `sessionPersist` đọc nó, và store đọc
 * `sessionPersist` — một cạnh ngược về store là một vòng import.
 */

/** Năm cờ — chuỗi trùng `culling.CO` bên engine (gate `check:cull` giữ phía engine). */
export type GoiYCo = 'mat-nham' | 'mo-net' | 'mat-mo' | 'toi' | 'chay';
export const GOI_Y_COS: readonly GoiYCo[] = ['mat-nham', 'mo-net', 'mat-mo', 'toi', 'chay'];

export interface GoiYLoc {
  /** `culling.PHIEN_BAN` của lượt chấm. */
  v: number;
  /** Số mặt dò được (mọi cỡ). */
  mat: number;
  /** Cờ gợi ý — rỗng nghĩa là không có gì để gợi ý. */
  co: GoiYCo[];
  /** Số thô (`nham`, `lap`, `vungNet`, `vungNetMat`, `lSang`, `chay`) — để soi, không để quyết. */
  diem: Record<string, number>;
}

/**
 * Cửa kiểm DUY NHẤT cho mọi `goiY` đi vào app — từ khung SSE, từ `GET /cull/{id}`, từ file phiên.
 * Danh sách trắng: cờ lạ bị bỏ (engine mới hơn thêm cờ ⇒ app cũ không vẽ huy hiệu câm), số không
 * hữu hạn bị bỏ. Sai hình dạng ⇒ `undefined` (coi như chưa chấm), không ném: một mục hỏng không
 * được kéo cả phiên 300 ảnh xuống theo.
 */
export function docGoiY(raw: unknown): GoiYLoc | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.v !== 'number' || !Number.isFinite(r.v) || !Array.isArray(r.co)) return undefined;
  const co = GOI_Y_COS.filter((c) => (r.co as unknown[]).includes(c));
  const diem: Record<string, number> = {};
  if (typeof r.diem === 'object' && r.diem !== null && !Array.isArray(r.diem)) {
    for (const [k, v] of Object.entries(r.diem as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) diem[k] = v;
    }
  }
  const mat = typeof r.mat === 'number' && Number.isFinite(r.mat) ? Math.max(0, Math.round(r.mat)) : 0;
  return { v: r.v, mat, co, diem };
}

/** Ảnh này có gợi ý xem lại không — MỘT định nghĩa cho bộ lọc, số đếm và huy hiệu. */
export function coGoiY(g: GoiYLoc | undefined): boolean {
  return !!g && g.co.length > 0;
}
