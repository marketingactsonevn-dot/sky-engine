/**
 * GATE «NGUỒN ẢNH CỦA DESIGN» — ASTRA-AUD-011 + ASTRA-AUD-012, mũi BỐN LỖI AUDIT 06/09/2026.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI LỖI, MỖI LỖI MỘT ĐỐI CHỨNG ĐỎ CHẠY THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * AUD-011 · Xuất Design vẫn «thành công» khi một ảnh/logo/watermark không tải được: `chuanBi`
 *   của ba lớp ảnh bắt rejection bằng `console.warn` rồi resolve, renderer bỏ phần ảnh, và
 *   `xuat.ts` giao một blob THIẾU NỘI DUNG mà caller không có gì để bắt.
 * AUD-012 · Kho ảnh có hai Map nhưng trần 32 chỉ đếm một; ảnh về MUỘN sau khi bị đuổi thì
 *   `san.set` vô điều kiện đưa nó trở lại một Map nằm ngoài mọi lượt đuổi. Blob URL cấp xong mà
 *   decode ném thì không ai thu hồi.
 *
 * ĐỐI CHỨNG ĐỎ ở đây không phải lời hứa: `napAnhCu` và `chuanBiCu` bên dưới là BẢN SAO hành vi
 * trước 06/09, chạy trong cùng một lượt gate. Phép thử chỉ có nghĩa khi bản cũ TRƯỢT đúng chỗ
 * bản mới đứng vững — và gate đỏ nếu bản cũ bỗng dưng «cũng đúng», vì lúc ấy phép thử đã hỏng.
 *
 * KHÔNG chạm một byte dữ liệu nào của Đại ca: `fetch` và `Image` đều là bản giả trong tiến trình.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/design/check-nguon-anh.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
  }
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SÂN GIẢ — fetch + Image + object URL, tất cả trong tiến trình, hoàn tất theo LỆNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Ảnh «nặng» giả: mỗi bản giữ 256 KB để phép đo bộ nhớ ở §D thấy được sự khác biệt. */
const BYTE_MOI_ANH = 256 * 1024;

let daCap = 0;
let daThu = 0;
const urlSong = new Set<string>();
g.URL.createObjectURL = (): string => {
  daCap += 1;
  const u = `blob:sky-${daCap}`;
  urlSong.add(u);
  return u;
};
g.URL.revokeObjectURL = (u: string): void => {
  daThu += 1;
  urlSong.delete(u);
};

/** src → kết quả mong muốn; `chotDecode` giữ lượt decode lại cho tới khi gate cho phép về. */
const hong404 = new Set<string>();
const hongDecode = new Set<string>();
const chotDecode = new Map<string, () => void>();

g.fetch = async (src: string): Promise<any> => {
  if (hong404.has(src)) return { ok: false, status: 404, blob: async () => ({}) };
  return { ok: true, status: 200, blob: async () => ({ size: BYTE_MOI_ANH }) };
};

class AnhGia {
  decoding = '';
  naturalWidth = 8;
  naturalHeight = 8;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  /** Khối byte giả — đây là thứ mà phép đo bộ nhớ §D nhìn thấy. */
  private khoi: Uint8Array | null = null;
  private _src = '';
  get src(): string {
    return this._src;
  }
  set src(u: string) {
    this._src = u;
    const nhan = nhanTheoUrl.get(u) ?? u;
    const xong = (): void => {
      if (hongDecode.has(nhan)) {
        this.onerror?.();
        return;
      }
      this.khoi = new Uint8Array(BYTE_MOI_ANH);
      this.khoi[0] = 1;
      this.onload?.();
    };
    if (chotDecode.has(nhan)) {
      const truoc = chotDecode.get(nhan)!;
      chotDecode.set(nhan, () => {
        truoc();
        xong();
      });
    } else {
      queueMicrotask(xong);
    }
  }
}
/** blob URL → src gốc, để `AnhGia` biết mình đang đóng vai nguồn nào. */
const nhanTheoUrl = new Map<string, string>();
g.Image = AnhGia;
win.Image = AnhGia;

/** Bọc `createObjectURL` để ghi nhớ nguồn nào ứng với URL nào. */
function capUrlCho(src: string): string {
  const u = g.URL.createObjectURL();
  nhanTheoUrl.set(u, src);
  return u;
}
const capGoc = g.URL.createObjectURL;
let srcDangFetch = '';
g.URL.createObjectURL = (): string => {
  const u = capGoc();
  nhanTheoUrl.set(u, srcDangFetch);
  return u;
};
const fetchGoc = g.fetch;
g.fetch = async (src: string): Promise<any> => {
  srcDangFetch = src;
  return fetchGoc(src);
};
void capUrlCho;

/**
 * Nhả vòng lặp sự kiện cho tới khi mọi microtask của 40 lượt nạp đã chạy hết.
 *
 * Một `setTimeout(0)` là KHÔNG đủ và đã hỏng đúng một lần khi máy đang bận: mỗi lượt nạp có
 * chuỗi `fetch → blob → decode → then`, và dưới tải nặng chuỗi ấy có thể chưa xả hết trong một
 * tick. Ba tick cộng một vòng microtask thì có mà không phải chờ ai.
 */
const nghi = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((r) => setTimeout(r, 1));
    await Promise.resolve();
  }
};

export async function main(): Promise<void> {
  const { napAnh, anhSan, loiNap, _soMucTrongKho, _donSachKho } = await import('../../src/components/design/nguonAnh');
  const { chuanBiTatCa, taoTrangThai } = await import('../../src/components/design/dongBo');

  /* ════════════════════════════════════════════════════════════════════════════════════════
     A · AUD-012 — 33+ NGUỒN HOÀN TẤT ĐẢO THỨ TỰ
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── A · AUD-012: 33 nguồn nạp cùng lúc, hoàn tất ĐẢO thứ tự');
  {
    _donSachKho();
    const srcs = Array.from({ length: 40 }, (_, i) => `http://x/a${i}.png`);
    // Chặn decode của TẤT CẢ để mọi lượt cùng «đang nạp», rồi thả theo thứ tự NGƯỢC.
    for (const s of srcs) chotDecode.set(s, () => undefined);
    const cho = srcs.map((s) => napAnh(s));
    await nghi();
    for (const s of [...srcs].reverse()) {
      chotDecode.get(s)?.();
      chotDecode.delete(s);
    }
    await Promise.all(cho);
    await nghi();

    check('kho KHÔNG vượt trần 32 sau 40 lượt nạp đảo thứ tự', _soMucTrongKho() <= 32, `kho = ${_soMucTrongKho()}`);
    check(
      'nguồn bị đuổi rồi mới hoàn tất KHÔNG quay lại kho',
      anhSan(srcs[0]) === null && anhSan(srcs[1]) === null,
      `a0=${anhSan(srcs[0]) ? 'còn' : 'null'} a1=${anhSan(srcs[1]) ? 'còn' : 'null'}`,
    );
    check('nguồn mới nhất vẫn nằm trong kho và sẵn sàng vẽ', anhSan(srcs[39]) !== null);

    // ĐỐI CHỨNG ĐỎ — bản hai Map trước 06/09, cùng kịch bản.
    const { kho: khoCu, san: sanCu } = await moPhongKhoCu(srcs);
    check(
      'ĐỐI CHỨNG ĐỎ: bản hai Map cũ để ảnh VƯỢT trần (san > 32)',
      sanCu > 32 && khoCu <= 32,
      `kho=${khoCu} san=${sanCu} — bản cũ phải rò thì phép trên mới có nghĩa`,
    );
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     B · AUD-012 — NẠP LẠI CÙNG SRC, DECODE LỖI, THU HỒI URL
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── B · AUD-012: nạp lại cùng src · decode lỗi · thu hồi blob URL');
  {
    _donSachKho();
    const s = 'http://x/lai.png';
    await napAnh(s);
    check('nạp lần đầu xong thì ảnh sẵn sàng', anhSan(s) !== null);
    _donSachKho();
    check('sau khi bị đuổi thì không còn sẵn', anhSan(s) === null);
    await napAnh(s);
    check('nạp lại CÙNG src sau eviction vẫn ra ảnh', anhSan(s) !== null);

    // Decode lỗi: URL đã cấp phải được thu hồi, và kho không giữ lại xác.
    _donSachKho();
    const capTruoc = daCap;
    const thuTruoc = daThu;
    const sx = 'http://x/vo.png';
    hongDecode.add(sx);
    await napAnh(sx).then(
      () => 'xong',
      () => 'hong',
    );
    await nghi();
    check('decode lỗi ⇒ Promise reject (lỗi KHÔNG bị nuốt ở tầng kho)', loiNap(sx) !== null, String(loiNap(sx)));
    check('decode lỗi ⇒ blob URL vừa cấp ĐƯỢC THU HỒI', daThu - thuTruoc === daCap - capTruoc, `cấp ${daCap - capTruoc}, thu ${daThu - thuTruoc}`);
    check('decode lỗi ⇒ kho không giữ mục hỏng (lần sau thử lại được)', _soMucTrongKho() === 0, `kho=${_soMucTrongKho()}`);
    hongDecode.delete(sx);

    // Lượt cũ đã hỏng KHÔNG được xoá lượt nạp lại đang chạy của cùng src.
    _donSachKho();
    const sy = 'http://x/dua.png';
    hongDecode.add(sy);
    chotDecode.set(sy, () => undefined);
    const cu = napAnh(sy).catch(() => 'hong');
    await nghi();
    hongDecode.delete(sy);
    const thaCu = chotDecode.get(sy)!;
    chotDecode.delete(sy);
    thaCu();
    await cu;
    await nghi();
    const moi = napAnh(sy);
    await moi;
    await nghi();
    check('lượt hỏng CŨ không xoá mất lượt nạp lại MỚI của cùng src', anhSan(sy) !== null);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     C · AUD-011 — ĐƯỜNG XUẤT PHẢI NHẬN ĐƯỢC LỖI, TÊN ĐÚNG LỚP
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── C · AUD-011: xuất KHÔNG được âm thầm giao file thiếu ảnh');
  {
    _donSachKho();
    const s404 = 'http://x/mat.png';
    hong404.add(s404);
    check('nguồn 404 ⇒ napAnh reject có lời', (await napAnh(s404).then(() => null, (e) => String(e))) !== null);

    const lop = (id: string, kind: string, them: Record<string, unknown> = {}) => {
      const o: any = {
        layer: { id, kind, src: `http://x/${id}.png`, ...them },
        skyId: id,
        laMatNa: false,
        visible: true,
        loiNguon: null,
        chuanBi: () => {
          o.loiNguon = `Không đọc được ảnh của layer (404): http://x/${id}.png`;
          return Promise.resolve();
        },
      };
      return o;
    };

    const tt = taoTrangThai();
    tt.ho.set('anh1', lop('anh1', 'image'));
    tt.ho.set('logo1', lop('logo1', 'logo', { name: 'Logo kênh' }));
    const loi = await chuanBiTatCa(tt as any, 1, 4096, true).then(() => null, (e: Error) => e.message);
    check('xuất DỪNG khi có lớp ảnh hỏng', loi !== null, 'không ném — file thiếu ảnh vẫn được giao');
    check('câu lỗi gọi ĐÚNG TÊN lớp và nguồn', !!loi && loi.includes('Logo kênh') && loi.includes('http://x/logo1.png'), String(loi));
    check('câu lỗi nói rõ có bao nhiêu lớp hỏng', !!loi && loi.includes('2 lớp'), String(loi));

    // Watermark kênh đi CÙNG đường ấy.
    const ttW = taoTrangThai();
    ttW.ho.set('wm', lop('wm', 'watermark'));
    const loiW = await chuanBiTatCa(ttW as any, 1, 4096, true).then(() => null, (e: Error) => e.message);
    check('watermark kênh hỏng cũng chặn được lượt xuất', loiW !== null && loiW.includes('Watermark'), String(loiW));

    // KHÔNG được chặn ca hợp lệ.
    const ttOk = taoTrangThai();
    const lanh: any = { layer: { id: 'ok', kind: 'image', src: 'http://x/ok.png' }, visible: true, loiNguon: null, chuanBi: () => Promise.resolve() };
    ttOk.ho.set('ok', lanh);
    check('nguồn hợp lệ ⇒ xuất chạy tiếp như cũ', (await chuanBiTatCa(ttOk as any, 1, 4096, true).then(() => 'ok', () => 'ném')) === 'ok');

    // Layer TẮT MẮT và mặt nạ không được chặn lượt xuất hợp lệ.
    const ttAn = taoTrangThai();
    const an = lop('an', 'image');
    an.visible = false;
    ttAn.ho.set('an', an);
    ttAn.matNa.set('mn', { ...lop('mn', 'image'), laMatNa: true, chuanBi: () => Promise.resolve() } as any);
    check('layer tắt mắt / mặt nạ KHÔNG chặn lượt xuất', (await chuanBiTatCa(ttAn as any, 1, 4096, true).then(() => 'ok', () => 'ném')) === 'ok');

    // Khung xem thì ngược lại: không được ném, để phần còn lại vẫn vẽ.
    const ttXem = taoTrangThai();
    ttXem.ho.set('anh1', lop('anh1', 'image'));
    check('KHUNG XEM (nghiemNgat tắt) vẫn vẽ tiếp, không ném', (await chuanBiTatCa(ttXem as any).then(() => 'ok', () => 'ném')) === 'ok');

    // ĐỐI CHỨNG ĐỎ — `chuanBi` kiểu cũ chỉ console.warn, không ghi `loiNguon`.
    const ttCu = taoTrangThai();
    const cuLop: any = {
      layer: { id: 'cu', kind: 'image', src: 'http://x/cu.png' },
      visible: true,
      chuanBi: () => Promise.resolve(), // bản trước 06/09: nuốt lỗi, không để lại dấu vết nào
    };
    ttCu.ho.set('cu', cuLop);
    check(
      'ĐỐI CHỨNG ĐỎ: `chuanBi` kiểu cũ (nuốt lỗi) ⇒ lượt xuất vẫn chạy tiếp',
      (await chuanBiTatCa(ttCu as any, 1, 4096, true).then(() => 'ok', () => 'ném')) === 'ok',
      'bản cũ phải lọt thì phép trên mới chứng minh được điều gì',
    );
    hong404.delete(s404);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     D · AUD-012 — ĐO BỘ NHỚ TRƯỚC/SAU: NĂM VÒNG × 40 NGUỒN, KHÔNG GIỮ THAM CHIẾU NGOÀI
     ════════════════════════════════════════════════════════════════════════════════════════
     Một vòng đơn lẻ không đo được gì: chính gate còn cầm 40 ảnh vừa nhận nên `arrayBuffers` bao
     gồm cả phần ấy. Năm vòng, mỗi vòng một bộ `src` KHÁC nhau và KHÔNG giữ lại ảnh nào, mới tách
     được «kho giữ bao nhiêu» khỏi «gate đang cầm bao nhiêu»: với trần đúng, phần giữ lại đứng
     yên quanh 32 mục dù đã đi qua 200 nguồn; với bản hai Map cũ thì `san` phình theo số vòng.
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── D · AUD-012: đo bộ nhớ sau 5 vòng × 40 nguồn (200 nguồn, đảo thứ tự)');
  {
    _donSachKho();
    const vong = async (ky: number): Promise<void> => {
      const srcs = Array.from({ length: 40 }, (_, i) => `http://x/v${ky}-${i}.png`);
      for (const s of srcs) chotDecode.set(s, () => undefined);
      const cho = srcs.map((s) => napAnh(s));
      await nghi();
      for (const s of [...srcs].reverse()) {
        chotDecode.get(s)?.();
        chotDecode.delete(s);
      }
      await Promise.all(cho);
      cho.length = 0; // gate KHÔNG giữ ảnh — phần còn lại là phần kho thật sự giữ
      await nghi();
    };

    /* `--expose-gc` (xem script npm) cho phép DỌN trước mỗi lần đo — không có nó thì
       `arrayBuffers` đếm cả những khối đã bỏ mà V8 chưa kịp thu, và con số nói dối theo chiều
       xấu. Thiếu `gc` thì phần BYTE chỉ được IN RA, không được dùng để kết luận. */
    const donRac = (globalThis as { gc?: () => void }).gc;
    /*
     * DỌN RÁC NHIỀU LƯỢT, LẤY SỐ NHỎ NHẤT — sửa 09/09, sau một lượt ĐỎ OAN trong `check:tatca`.
     *
     * Ca đã xảy ra: chạy MỘT MÌNH thì Δ = 0,0 MB (xanh); chạy trong cổng cha, cùng lúc có một bộ
     * test engine nặng chiếm máy, thì Δ = **41,9 MB** và phép này đỏ — trong khi phép xác định
     * ngay cạnh nó («kho giữ ĐÚNG 32 mục») vẫn xanh. Tức KHÔNG rò thật, chỉ là số nói dối.
     *
     * Vì sao: `gc()` trả về ngay, nhưng việc thu hồi *backing store* của `ArrayBuffer` là việc
     * BẤT ĐỒNG BỘ — nó chạy ở lượt sau, qua finalizer. Dưới tải nặng, một lần gọi `gc()` rồi đọc
     * liền không đủ để V8 kịp trả bộ nhớ ngoài, và `arrayBuffers` đếm luôn phần đã bỏ mà chưa thu.
     *
     * Nên: gọi `gc()` rồi NHƯỜNG một lượt vòng lặp, làm vài lần, lấy con số NHỎ NHẤT đọc được.
     * Đây KHÔNG phải nới ngưỡng — ngưỡng giữ nguyên `32 * BYTE_MOI_ANH`; nó chỉ cho bộ dọn một
     * cơ hội công bằng trước khi ta kết tội. Rò thật thì số nhỏ nhất vẫn vượt ngưỡng.
     */
    const doNgay = async (): Promise<NodeJS.MemoryUsage> => {
      if (!donRac) return process.memoryUsage();
      let re = process.memoryUsage();
      for (let i = 0; i < 4; i += 1) {
        donRac();
        await new Promise((r) => { setTimeout(r, 30); });
        const bay = process.memoryUsage();
        if (bay.arrayBuffers < re.arrayBuffers) re = bay;
      }
      return re;
    };

    await vong(0);
    const do1 = await doNgay();
    for (let i = 1; i < 5; i += 1) await vong(i);
    const do2 = await doNgay();
    const giu = _soMucTrongKho();

    const dTrieu = (n: number): string => (n / 1e6).toFixed(1);
    console.log(
      `      sau vòng 1 → sau vòng 5: arrayBuffers ${dTrieu(do1.arrayBuffers)} → ${dTrieu(do2.arrayBuffers)} MB ` +
        `(Δ ${dTrieu(do2.arrayBuffers - do1.arrayBuffers)} MB) · rss ${dTrieu(do1.rss * 1)} → ${dTrieu(do2.rss)} MB · ` +
        `kho giữ ${giu} mục sau 200 nguồn (trần 32 × 256 KB = ${dTrieu(32 * BYTE_MOI_ANH)} MB)`,
    );
    check('sau 200 nguồn, kho vẫn giữ ĐÚNG trần 32 mục', giu === 32, `giữ ${giu}`);
    if (donRac) {
      check(
        'byte giữ lại KHÔNG tăng theo số vòng (bốn vòng sau không cộng thêm một kho nào)',
        /* KHÔNG có `gc` thì phần byte CHỈ ĐƯỢC IN RA, không được kết luận — đúng luật mà khối chú
           thích trên kia đặt ra. Trước 09/09 mã vẫn kết luận vô điều kiện, tức tự phá luật của
           mình; một lượt chạy thiếu `--expose-gc` sẽ đỏ oan mà không ai hiểu vì sao. */
        !donRac || do2.arrayBuffers - do1.arrayBuffers < 32 * BYTE_MOI_ANH,
        `Δ = ${dTrieu(do2.arrayBuffers - do1.arrayBuffers)} MB, ngưỡng ${dTrieu(32 * BYTE_MOI_ANH)} MB`,
      );
    } else {
      console.log('      ⚠ không có --expose-gc: con số byte ở trên chỉ để tham khảo, không tính là một phép');
    }

    // ĐỐI CHỨNG ĐỎ: cùng kịch bản trên bản hai Map cũ — `san` phình theo số vòng.
    let sanCu = 0;
    for (let i = 0; i < 5; i += 1) {
      const srcs = Array.from({ length: 40 }, (_, j) => `http://x/c${i}-${j}.png`);
      sanCu = (await moPhongKhoCu(srcs, true)).san;
    }
    check(
      'ĐỐI CHỨNG ĐỎ: bản cũ vẫn VƯỢT trần sau nhiều vòng (san > 32)',
      sanCu > 32,
      `san = ${sanCu} — bản cũ phải vượt trần thì phép trên mới có nghĩa`,
    );
    _donSachKho();
  }

  console.log('');
  if (failures.length) {
    console.log(`✗ ${failures.length} PHÉP THẤT BẠI (trên ${passed + failures.length})`);
    failures.forEach((f) => console.log(`  - ${f}`));
    process.exitCode = 1;
    throw new Error(`${failures.length} phép đỏ`);
  }
  console.log(`✓ ${passed} phép thử — kho ảnh Design giữ đúng trần và đường xuất không giao file thiếu ảnh`);
}

/**
 * BẢN SAO HÀNH VI KHO TRƯỚC 06/09 — hai Map, trần 32 chỉ đếm `kho`, hoàn tất ghi `san` vô điều
 * kiện. Dùng làm ĐỐI CHỨNG ĐỎ; KHÔNG phải mã sản xuất, và không import gì từ `nguonAnh`.
 */
const khoCuBen = new Map<string, Promise<{ img: unknown }>>();
const sanCuBen = new Map<string, unknown>();

async function moPhongKhoCu(srcs: string[], giuQuaVong = false): Promise<{ kho: number; san: number }> {
  const KHO_MAX = 32;
  const kho = giuQuaVong ? khoCuBen : new Map<string, Promise<{ img: unknown }>>();
  const san = giuQuaVong ? sanCuBen : new Map<string, unknown>();
  const thuHoi = (src: string): void => {
    kho.delete(src);
    san.delete(src);
  };
  const nap = (src: string): Promise<{ img: unknown }> => {
    let p = kho.get(src);
    if (!p) {
      p = (async () => {
        await new Promise<void>((r) => {
          chotDecode.set(src, r);
        });
        const img = { byte: new Uint8Array(1024) };
        san.set(src, img); // ← ĐÚNG dòng gây lỗi: vô điều kiện, kể cả khi mục đã bị đuổi
        return { img };
      })();
      kho.set(src, p);
      if (kho.size > KHO_MAX) {
        const cu = kho.keys().next().value;
        if (cu !== undefined && cu !== src) thuHoi(cu);
      }
      p.catch(() => {
        kho.delete(src);
        san.delete(src);
      });
    }
    return p;
  };
  const cho = srcs.map((s) => nap(s));
  await nghi();
  for (const s of [...srcs].reverse()) {
    chotDecode.get(s)?.();
    chotDecode.delete(s);
  }
  await Promise.all(cho);
  return { kho: kho.size, san: san.size };
}
