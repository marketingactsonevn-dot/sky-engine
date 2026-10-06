/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * GATE PIN — «app RẢNH thì phải IM» (mũi PIN, 30/08) · `npm run check:pin`
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO GATE NÀY ĐẾM CHỨ KHÔNG ĐO %CPU. Lệnh Đại ca 30/08: *«ghim SỐ LƯỢNG timer/rAF đang sống
 * lúc rảnh (đếm được, tất định) chứ đừng gate theo %CPU»*. Một ngưỡng %CPU đỏ theo tải máy chứ
 * không theo chất lượng mã; còn «lúc rảnh còn mấy cái đồng hồ đang chạy» là số NGUYÊN, và nó là
 * NGUYÊN NHÂN của %CPU chứ không phải cái bóng của nó.
 *
 * Máy đo là `do-pin.ts` (import ở dòng đầu, và thứ tự import ấy QUAN TRỌNG: nó vá
 * `setInterval`/`setTimeout`/`rAF` ngay lúc nạp module, phải xong trước khi React được import).
 * File này chỉ thêm PHÁN QUYẾT.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * SÁU PHÉP, VÀ VÌ SAO ĐÚNG SÁU PHÉP ẤY
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   PIN-00  ĐỐI CHỨNG ÂM. Thả một `setInterval`, một chuỗi `setTimeout` tự hẹn lại và một vòng
 *           rAF vào chính máy đo, rồi đòi nó BẮT ĐƯỢC cả ba. Không có phép này thì năm phép dưới
 *           xanh vì máy đo mù cũng xanh y hệt như xanh vì app im — và đó là loại gate nguy hiểm
 *           nhất trong kho.
 *   PIN-01  RETOUCH RẢNH, ENGINE KHOẺ: không `setInterval` nào sống, không rAF nào treo. Cả app
 *           lúc rảnh chỉ được phép có ĐÚNG MỘT cái hẹn — vòng hỏi `/health` nhịp 30 s.
 *   PIN-02  CỬA SỔ BỊ CHE ⇒ KHÔNG CÒN GÌ CHẠY. Đây là bất biến của đợt PIN: người dùng chuyển
 *           sang app khác thì SKY Engine phải tiêu 0 nhịp. Đo 30/08 trước khi sửa: che cửa sổ
 *           KHÔNG tiết kiệm được gì, app vẫn hỏi engine đều đặn.
 *   PIN-03  ENGINE CHẾT + CỬA SỔ BỊ CHE ⇒ vẫn 0 nhịp. Ca tốn nhất của bản cũ: nhịp siết xuống
 *           2 s (30 request/phút) và cửa sổ bị che không hề làm nó chậm lại. Tách riêng khỏi
 *           PIN-02 vì hai đường mã khác nhau (nhịp 30 s và nhịp 2 s).
 *   PIN-04  CÂU TRẢ LỜI KHÔNG ĐỔI ⇒ KHÔNG AI BỊ ĐÁNH THỨC. Một lượt `/health` mà engine trả lời
 *           y hệt lần trước phải sinh ra 0 lượt ghi store — tức 0 lượt vẽ lại vỏ Retouch.
 *           KÈM ĐỐI CHỨNG ÂM RUỘT (`version` đổi ⇒ PHẢI có đúng một lượt ghi): một phép so nội
 *           dung viết sai thành «luôn luôn giống nhau» sẽ nuốt tin engine đổi bản, và nó xanh.
 *   PIN-05  FAST CUT / DOWNLOAD RẢNH: 0 interval, 0 hẹn, 0 rAF. Hai workspace này không có vòng
 *           hỏi nào cả — ghim để không ai lặng lẽ thêm một cái.
 *   PIN-06  APP ĐANG CÓ VIỆC + CỬA SỔ BỊ CHE ⇒ 0 nhịp VẼ (12/09).
 *           ═══ VÌ SAO PHÉP NÀY PHẢI CÓ, VÀ VÌ SAO NĂM PHÉP TRÊN KHÔNG THAY ĐƯỢC NÓ ═══
 *           Cả PIN-01…PIN-05 đo app RẢNH. Mà mọi `setInterval` của kho chỉ SINH RA khi có việc
 *           chạy: dải tiến độ `ProgressAsymptote` (10 nhịp/giây, dùng bởi tách nền Retouch +
 *           Thiết kế), đồng hồ lượt render, vòng poll job. Chúng CHẾT trước khi cổng mở mắt —
 *           một lỗ hổng CẤU TRÚC, không phải sơ suất. Đo 12/09 trước khi sửa, bằng chính phép
 *           này: dựng một `<ProgressAsymptote>` rồi che cửa sổ ⇒ **40 nhịp / 4 giây** (đúng
 *           10 Hz), tức che cửa sổ không tiết kiệm được gì — y hệt bảng 30/08 của vòng /health.
 *           ĐỐI CHỨNG DƯƠNG đi kèm (bắt buộc, luật «bàn đo phải biết sủa»): một component dựng
 *           `window.setInterval` TRẦN cũng bị che y như vậy phải cho ra ≥ 1 nhịp. Nếu đối chứng
 *           ấy ra 0 thì phép chính xanh vì bàn đo mù, không phải vì mã đúng.
 *   PIN-07  KIỂM KÊ `setInterval` (12/09). Mọi chỗ `setInterval` trong `app/src` phải đi qua tay
 *           cầm chung `lib/nhipKhiHien.ts`, hoặc có tên trong DANH SÁCH MIỄN kèm LÝ DO viết ngay
 *           trong cổng này. Phép hành vi PIN-06 chỉ chứng minh được MỘT chỗ; phép kiểm kê này là
 *           thứ chặn chỗ thứ mười lăm ra đời. Đối chứng đỏ: nhét một chỗ giả không khai vào bảng
 *           kiểm kê rồi đòi phán quyết ĐỎ.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-pin.ts
 */
import {
  NGUONG_MOI,
  che,
  datEngineChet,
  datEngineVersion,
  diemDanh,
  doiChungAm,
  moApp,
  moMot,
  nghi,
} from './do-pin';
import React from 'react';
import { fileURLToPath } from 'node:url';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

export async function main(): Promise<void> {
  const { act, useStore, st } = await moApp();

  console.log('PIN-00 · đối chứng âm — máy đo phải thấy chính cái mồi của mình');
  {
    const thu = await doiChungAm();
    check(
      'bắt được 1 interval + 1 chuỗi timeout + 1 vòng rAF',
      thu.interval >= 1 && thu.hen >= 1 && thu.nhip4s >= NGUONG_MOI,
      `${thu.interval} interval · ${thu.hen} hẹn · ${thu.nhip4s} nhịp/4s`,
    );
  }

  console.log('PIN-01 · retouch rảnh, engine khoẻ — chỉ được còn MỘT cái hẹn (vòng /health 30 s)');
  {
    const b = await diemDanh('retouch rảnh');
    check('0 setInterval sống', b.interval === 0, `${b.interval}`);
    check('0 rAF treo', b.raf === 0, `${b.raf}`);
    check('≤1 cái hẹn treo', b.hen <= 1, `${b.hen}`);
  }

  console.log('PIN-02 · cửa sổ bị che — app phải NGỦ HẲN');
  {
    che(true);
    await act(async () => {});
    const b = await diemDanh('retouch · bị che');
    che(false);
    await act(async () => {});
    check('0 cái hẹn treo khi bị che', b.hen === 0, `${b.hen}`);
    check('0 nhịp trong 4 giây bị che', b.nhip4s === 0, `${b.nhip4s}`);
    check('0 rAF treo khi bị che', b.raf === 0, `${b.raf}`);
  }

  console.log('PIN-03 · engine CHẾT + cửa sổ bị che — nhịp 2 s cũng phải ngủ');
  {
    datEngineChet(true);
    /* 31 GIÂY: chuỗi `setTimeout` chỉ đọc lại nhịp lúc nó BẮN, nên phải để cái hẹn 30 s cũ nổ
       một lần thì chuỗi mới siết xuống nhịp 2 s của màn «engine chết». Đo sớm hơn là đo nhầm
       màn — và nhầm theo hướng dễ chịu. */
    const dang = await diemDanh('engine chết · cửa sổ đang hiện', 31_000);
    check('engine chết mà cửa sổ HIỆN thì vẫn hỏi (đối chứng dương)', dang.nhip4s >= 1, `${dang.nhip4s} nhịp/4s`);
    che(true);
    await act(async () => {});
    const b = await diemDanh('engine chết · bị che');
    /* CHO ENGINE SỐNG LẠI TRƯỚC KHI BỎ CHE, không phải sau: bỏ che là bắn `visibilitychange`,
       và tay bắt của nó hỏi `/health` NGAY trong cùng nhịp — engine còn "chết" lúc ấy thì lượt
       hỏi đó thất bại và app rơi lại nhịp 2 s ngay trước hai phép đo sau. */
    datEngineChet(false);
    che(false);
    await act(async () => {});
    check('0 nhịp khi engine chết mà cửa sổ bị che', b.nhip4s === 0, `${b.nhip4s}`);
    check('0 cái hẹn treo', b.hen === 0, `${b.hen}`);
    // Trả app về nhịp khoẻ trước khi đo tiếp — engine sống lại thì lượt hỏi kế phải thành công.
    await st().checkHealth();
    await nghi(200);
  }

  console.log('PIN-04 · câu trả lời /health không đổi ⇒ 0 lượt ghi store (và đối chứng âm của nó)');
  {
    let ghi = 0;
    const thoi = useStore.subscribe(() => { ghi += 1; });
    await st().checkHealth();
    await nghi(100);
    const giong = ghi;
    await st().checkHealth();
    await nghi(100);
    check('hỏi hai lần, câu trả lời y hệt ⇒ 0 lượt ghi store', giong === 0 && ghi === 0, `${ghi} lượt ghi`);

    // ĐỐI CHỨNG ÂM: engine đổi bản ⇒ PHẢI có đúng một lượt ghi. Một phép so viết sai thành
    // «luôn giống nhau» nuốt mất tin này, và gate ở trên vẫn xanh.
    datEngineVersion('9.9.9');
    await st().checkHealth();
    await nghi(100);
    check('engine đổi bản ⇒ CÓ ghi store (máy so không mù)', ghi >= 1, `${ghi} lượt ghi`);
    datEngineVersion('0');
    thoi();
    await st().checkHealth();
    await nghi(100);
  }

  console.log('PIN-05 · Fast Cut / Download rảnh — không đồng hồ nào cả');
  {
    for (const ws of ['cut', 'download'] as const) {
      st().setWorkspace(ws);
      await act(async () => {});
      const b = await diemDanh(`${ws} rảnh`);
      check(`${ws}: 0 interval · 0 hẹn · 0 rAF`,
        b.interval === 0 && b.hen === 0 && b.raf === 0,
        `${b.interval}/${b.hen}/${b.raf}`);
    }
    st().setWorkspace('retouch');
    await act(async () => {});
  }

  console.log('PIN-06 · ĐANG CÓ VIỆC + cửa sổ bị che — nhịp chỉ-để-VẼ phải về 0');
  {
    /* ĐỐI CHỨNG DƯƠNG TRƯỚC (bàn đo phải biết sủa): một component dựng `setInterval` TRẦN.
       jsdom/WKWebView đều KHÔNG tự dừng `setInterval` khi `document.hidden` — nếu dòng này ra 0
       thì phép chính dưới xanh vì bàn đo mù, và cả PIN-06 thành trang trí. */
    const TranTruong = (): any => {
      const [, dat] = React.useState(0);
      React.useEffect(() => {
        const id = window.setInterval(() => dat((n) => n + 1), 100);
        return () => window.clearInterval(id);
      }, []);
      return null;
    };
    che(true);
    const goTran = await moMot(React.createElement(TranTruong));
    const tran = await diemDanh('đối chứng dương · setInterval trần khi bị che', 400);
    await goTran();
    check(
      'đối chứng dương: setInterval TRẦN vẫn gõ khi bị che (bàn đo không mù)',
      tran.nhip4s >= 1,
      `${tran.nhip4s} nhịp/4s`,
    );

    /* PHÉP CHÍNH. `ProgressAsymptote` là dải tiến độ dùng chung (tách nền Retouch + Thiết kế),
       nhịp 100 ms, và MỌI nhịp của nó chỉ để vẽ một con số giây lên màn hình đang bị che. */
    const { ProgressAsymptote } = await import('../../src/components/ui/ProgressAsymptote');
    const goDai = await moMot(
      React.createElement(ProgressAsymptote, {
        since: Date.now(),
        tauSeconds: 30,
        label: 'đo',
        note: 'đo',
      }),
    );
    const che4s = await diemDanh('ProgressAsymptote · cửa sổ bị che', 400);
    che(false);
    const hien4s = await diemDanh('ProgressAsymptote · cửa sổ hiện', 400);
    await goDai();
    check('0 nhịp khi bị che', che4s.nhip4s === 0, `${che4s.nhip4s} nhịp/4s`);
    check('0 interval sống khi bị che', che4s.interval === 0, `${che4s.interval}`);
    /* ĐỐI CHỨNG DƯƠNG THỨ HAI: sửa xong mà dải NGỪNG ĐẾM cả lúc cửa sổ HIỆN thì đó là một dải
       chết, không phải một dải tiết kiệm pin — và phép trên vẫn xanh. */
    check('cửa sổ HIỆN thì dải vẫn đếm (không chữa thành dải chết)', hien4s.nhip4s >= 20, `${hien4s.nhip4s} nhịp/4s`);
  }

  console.log('PIN-07 · kiểm kê `setInterval` — mỗi chỗ phải qua tay cầm chung, hoặc khai kèm lý do');
  {
    const { MIEN, bocChuThich, phanXet, quetNhip } = await import('./kiem-ke-nhip');
    /* `fileURLToPath`, KHÔNG `.pathname`: kho của Boss nằm dưới «App SKY Engine» — có dấu cách,
       và `.pathname` trả về `%20` nguyên xi ⇒ `readdirSync` ném ENOENT. Đã trả giá đúng một lượt. */
    const goc = fileURLToPath(new URL('../../src/', import.meta.url));

    /* ĐỐI CHỨNG DƯƠNG CHO MÁY QUÉT (nó phải THẤY, và phải KHÔNG thấy cái không có). Một máy
       quét mù trả về bảng rỗng, và bảng rỗng đi qua `phanXet` sạch bong — xanh vì mù. */
    check(
      'máy quét thấy `setInterval` trong mã, và KHÔNG thấy nó trong chú thích',
      /\bsetInterval\s*\(/.test(bocChuThich('const x = setInterval(f, 1);')) &&
        !/\bsetInterval\s*\(/.test(bocChuThich('// bản cũ dùng setInterval(f, 1) ở đây')) &&
        !/\bsetInterval\s*\(/.test(bocChuThich("const s = 'setInterval(f, 1)';")),
    );

    const cho = quetNhip(goc);
    check('quét ra ít nhất một chỗ (máy quét không mù với cây thật)', cho.length >= 1, `${cho.length} chỗ`);

    /* ĐỐI CHỨNG ĐỎ CHO PHÁN QUYẾT, chạy MỖI LƯỢT: nhét một chỗ chưa khai vào bảng rồi đòi ĐỎ.
       Làm bằng bảng giả chứ không rải file rác vào `src/` — một file rác quên dọn là một cổng
       đỏ vĩnh viễn cho người sau. */
    const gia = phanXet([...cho, { file: 'components/ChoThuMuoiLam.tsx', dong: 1 }]);
    check('đối chứng đỏ: một chỗ CHƯA KHAI phải cho phán quyết ĐỎ', !gia.ok, gia.lyDo[0] ?? '(không có lý do — phán quyết mù)');

    const pq = phanXet(cho);
    check(
      `${cho.length} chỗ \`setInterval\` đều đã khai (${Object.keys(MIEN).length} dòng miễn)`,
      pq.ok,
      pq.ok ? '' : pq.lyDo.join(' · '),
    );
  }

  console.log('');
  console.log(`  ${passed} ✓ · ${failed} ✗`);
  if (failed > 0) {
    process.exitCode = 1;
    throw new Error(`check:pin — ${failed} phép đỏ`);
  }
}
