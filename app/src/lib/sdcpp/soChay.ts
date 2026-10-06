/**
 * RUN LOG + MID-RUN CANCEL for the AI tab.
 *
 * ⛔ READ THIS BEFORE EDITING THIS FILE. The repo patched **SEVEN** copies of one bug in ONE day
 * (Rust ×2 · JS ×5 — §N6 and §N6-quater of `docs/BAY-NATIVE.md`). Its shape:
 *
 *     The ledger is written AFTER the slow work, so an early cancel has NOWHERE TO LEAVE ITS TOMBSTONE.
 *
 * Measured result: Cancel pressed, the GPU kept burning for a full 15 minutes, then the screen
 * reported success. This file exists so the AI tab does not become the eighth copy.
 *
 * ── WHY THE AI TAB IS THE WORST CASE ─────────────────────────────────────────────────────────
 * The AI tab's window of «Run pressed but nothing to kill yet» is LONGER than any other in the repo:
 *
 *     [A] build the mask, rasterise PNG, write to the temp area   ← slow
 *     [B] check the model store is complete                       ← touches disk
 *     [C] spawn sd-cli                                            ← child process
 *     [D] sd-cli LOADS ~7 GB OF WEIGHTS                           ← can take tens of seconds
 *     [E] step 1 prints the first progress line
 *
 * If the ledger were written only at [E], every Cancel during [A]→[E] would VANISH WITHOUT A TRACE
 * and `sd-cli` would run to the end.
 *
 * ── THE RULES, AND WHERE THIS FILE ENFORCES THEM (the numbers are labels used below) ─────────
 *   1 · order       → `moSo()` records **BEFORE [A]**, as soon as cleanup has what it needs (id +
 *                     temp area). The price: every early exit must **withdraw the record**
 *                     (`dongSo`), or a ghost «busy» locks the whole tab.
 *   2 · two cancel paths, one tombstone → «has the command reached the engine?» is **DATA**
 *                     (`daGui`), not a guess. Not spawned ⇒ leave a tombstone; the starter settles
 *                     it. Spawned ⇒ kill the process. The µs gap is closed by `ghiNhanDaSpawn()`: it
 *                     **re-reads the tombstone in the same turn** that sets `daGui` and tells the
 *                     caller «kill it now».
 *   7 · the tombstone is a RUN NUMBER, not a boolean → `soLuot`. A boolean answers «is something
 *                     running» but NOT «**whose run**»; cancelling batch A must never kill batch B.
 *                     This is the tombstone of the real bug in §N6-ter.
 *   9 · the «running but no id yet» window must be PUBLISHED → `dangChay()` is true from
 *                     `moSo()`, i.e. from [A]. Otherwise switching workspace midway leaves an
 *                     **orphan** `sd-cli` eating CPU/GPU, and the «one job at a time» gate is open.
 *
 * ── CANCEL AT THE CLI LAYER ──────────────────────────────────────────────────────────────────
 * `sd-cli` **has no cancel flag**. The library has a three-level `sd_cancel_generation`
 * (`include/stable-diffusion.h:501-510`), but only `sd-server` exposes it, and the app does not
 * use `sd-server`. On the CLI path, cancel means **KILL THE PROCESS**, nothing more.
 *
 * ── WHY A MID-RUN KILL IS CLEAN — AND WHERE THAT STOPS ───────────────────────────────────────
 * An image is written only **after a whole image is computed** (`examples/cli/main.cpp:497`
 * `write_image_to_file(...)`) ⇒ no half-written image file.
 * ⛔ BUT only with `--batch-count 1`: `main.cpp:491` has `images_per_batch` and a write loop over
 * `idx`, so with `--batch-count N` **each image is written as soon as it is done**; cancelling at
 * image 3 of 4 leaves the first two ON DISK. **So a batch of N = `--batch-count 1` run N times, one
 * process per run.** Why: images already finished are the user's **real work**, not junk to delete,
 * and a cancel kills exactly one image.
 */

/** Một lượt chạy trong sổ. Bất biến ở chỗ gọi — sổ tự giữ bản có thể sửa. */
export interface MocLuot {
  readonly id: string;
  /**
   * SỐ ĐÁNH DẤU LƯỢT (luật 7). Tăng đơn điệu trong cả phiên. Cú huỷ mang theo số này, nên cú huỷ
   * của lô A không bao giờ giết được lô B — thứ một cờ boolean không làm nổi.
   */
  readonly soLuot: number;
  /** Sân tạm của RIÊNG lượt này — chỗ dọn khi huỷ, biết từ [A] nên huỷ sớm vẫn dọn được. */
  readonly sanTam: string;
  /** DỮ LIỆU, không phải suy đoán (luật 2): lệnh đã xuống engine chưa. */
  readonly daGui: boolean;
  /** pid của `sd-cli`, chỉ có sau [C]. */
  readonly pid: number | null;
  /** Bia mộ: đã có ai bấm Huỷ cho ĐÚNG lượt này chưa. */
  readonly biaMo: boolean;
}

/** Việc chỗ gọi phải làm sau khi báo huỷ — trả về chứ không tự làm, để hàm này THUẦN và soi được. */
export type KetCucHuy =
  /** Không có lượt nào mang id ấy (đã xong, hoặc chưa từng mở sổ) — không làm gì. */
  | 'khong-co-luot'
  /** Chưa spawn: cắm bia mộ xong. Người khởi động sẽ tự chốt ở cửa gần nhất. */
  | 'cam-bia-mo'
  /** Đã spawn: chỗ gọi PHẢI giết tiến trình con. Đây là đường huỷ duy nhất của `sd-cli`. */
  | 'giet-tien-trinh';

/** Câu trả lời cho cửa chốt: lượt này còn được đi tiếp không. */
export type CuaChot = 'di-tiep' | 'dung-lai';

export class SoChayAi {
  private readonly luot = new Map<string, MocLuot>();
  private demLuot = 0;

  /**
   * LUẬT 1 + LUẬT 9 — gọi **TRƯỚC [A]**, ngay khi đã đủ thứ cần để dọn.
   * Từ giây này `dangChay()` trả true, dù chưa có tiến trình nào để giết.
   */
  moSo(id: string, sanTam: string): MocLuot {
    this.demLuot += 1;
    const moc: MocLuot = { id, soLuot: this.demLuot, sanTam, daGui: false, pid: null, biaMo: false };
    this.luot.set(id, moc);
    return moc;
  }

  /**
   * CHECKPOINT — call it in EVERY window between [A] and [E]. `pump()` has a gate before it runs
   * and one after `sendToServer` returns, but **none in between** — nobody asks again during
   * [A]→[E]. This is that middle gate.
   */
  cuaChot(id: string): CuaChot {
    const moc = this.luot.get(id);
    if (!moc) return 'dung-lai';
    return moc.biaMo ? 'dung-lai' : 'di-tiep';
  }

  /**
   * LUẬT 2 — gọi NGAY sau cú spawn, trong cùng một lượt. Nó đặt `daGui` VÀ đọc lại bia mộ trong
   * cùng một nhịp, nên khe µs «bấm Huỷ đúng lúc spawn đang bay» không lọt: nếu bia mộ đã cắm
   * trong khe ấy, hàm trả 'giet-ngay' và chỗ gọi giết con vừa đẻ.
   */
  ghiNhanDaSpawn(id: string, pid: number): 'binh-thuong' | 'giet-ngay' {
    const moc = this.luot.get(id);
    // Không có sổ ⇒ lượt đã bị rút sổ trong lúc spawn bay. Con vừa đẻ là mồ côi — giết.
    if (!moc) return 'giet-ngay';
    this.luot.set(id, { ...moc, daGui: true, pid });
    return moc.biaMo ? 'giet-ngay' : 'binh-thuong';
  }

  /**
   * LUẬT 2 + LUẬT 7 — cú bấm Huỷ. `soLuot` là tuỳ chọn: giao diện không có nó thì huỷ lượt đang
   * mang id ấy; nhưng hàng đợi có nó thì cú huỷ của lô A **không giết được lô B**, kể cả khi B đã
   * tái dùng đúng id ấy.
   */
  huy(id: string, soLuot?: number): KetCucHuy {
    const moc = this.luot.get(id);
    if (!moc) return 'khong-co-luot';
    if (soLuot !== undefined && soLuot !== moc.soLuot) return 'khong-co-luot';
    this.luot.set(id, { ...moc, biaMo: true });
    // Chưa gửi lệnh xuống engine ⇒ không có gì để giết, chỉ cắm bia mộ cho cửa chốt gần nhất đọc.
    return moc.daGui ? 'giet-tien-trinh' : 'cam-bia-mo';
  }

  /**
   * LUẬT 1, nửa phải của cái giá: MỌI đường thoát — xong, lỗi, huỷ — đều phải rút sổ. Thiếu một
   * đường là một «busy ma» khoá cả tab cho tới khi Đại ca tắt app.
   */
  dongSo(id: string): void {
    this.luot.delete(id);
  }

  /** LUẬT 9 — cờ này phải CÔNG BỐ RA NGOÀI (khoá đổi workspace, khoá «một việc một lúc»). */
  dangChay(): boolean {
    return this.luot.size > 0;
  }

  /** Đọc sổ, cho gate và cho giao diện. Trả bản chép để không ai sửa lén sổ từ bên ngoài. */
  doc(id: string): MocLuot | null {
    const moc = this.luot.get(id);
    return moc ? { ...moc } : null;
  }

  /** Mọi lượt còn mở — dùng lúc thoát app để giết sạch, không để tiến trình mồ côi. */
  tatCa(): MocLuot[] {
    return [...this.luot.values()].map((m) => ({ ...m }));
  }
}

/**
 * Che ở nguồn cho SỔ DÀI (§N-ter-2). Sổ chạy nằm cạnh thứ `bundle_logs` gom đi gửi, nên
 * prompt của Đại ca **không được ghi nguyên văn** — chỉ ghi ĐỘ DÀI. Đường media cũng vậy: chỉ
 * tên file, không cả đường dẫn (đường dẫn có tên khách hàng, tên album, đôi khi cả tên thật).
 */
export function cheChoSo(prompt: string, duongAnh: string): string {
  const ten = duongAnh.split('/').pop() ?? '';
  return `prompt=<${prompt.length} ký tự> anh=${ten}`;
}
