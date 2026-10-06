/**
 * MÁY ĐO ĐỘ LỆCH KHUÔN — chạy TRONG TRÌNH DUYỆT THẬT, trên app đang sống.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO KHÔNG PHẢI MỘT GATE jsdom. §I-bis 15/16 của repo: **jsdom KHÔNG chạy layout và không có
 * cascade của Tailwind** — trong jsdom, `getComputedStyle(el).fontSize` trả về giá trị mặc định
 * của trình duyệt giả, không phải 11px mà token `text-label` sinh ra. Một máy đo hình dạng chạy
 * trong jsdom là một máy đo NÓI DỐI, và nó nói dối theo hướng dễ chịu (mọi thứ đều đúng).
 *
 * Nên file này là mã CHẠY TRONG TRANG, không phải mã Node. Nó đọc `getComputedStyle` của từng
 * phần tử ĐANG HIỂN THỊ — tức nó đo cái người dùng thấy, không đo cái mã nguồn viết. Khác biệt ấy
 * là điểm mấu chốt: một class hợp lệ có thể bị một class khác đè, một token có thể thừa kế nhầm
 * `--tw-tracking` từ thẻ cha ở file khác — máy quét mã nguồn không thấy hai chuyện đó, máy này có.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * CÁCH CHẠY
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *   1. `npm run dev:ui` (hoặc `npm run dev`) rồi mở app trong Chrome.
 *   2. Dán TRỌN file này vào devtools console.
 *   3. `await doKhuon()` — nó tự đi hết 9 section của Retouch + 3 workspace kia + 4 Config Hub,
 *      rồi in bảng đếm theo màn và danh sách chi tiết.
 *
 * Kết quả trả về là một object thuần, `JSON.stringify` được, để so hai lần đo trước/sau.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * NĂM PHÉP ĐO, VÀ VÌ SAO ĐÚNG NĂM PHÉP ẤY
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *   chu    cỡ chữ ngoài sáu bậc {10,11,12,13,15,28} — chỉ xét phần tử CÓ TEXT NODE CON TRỰC TIẾP,
 *          vì mọi phần tử đều có một `fontSize` tính được, nhưng chỉ phần tử có chữ mới bị nhìn.
 *   nang   độ đậm ngoài ba bậc {400,500,600}.
 *   caps   chữ HOA đặt sát (letter-spacing < 0.03em) — «tell» số một của một giao diện nghiệp dư
 *          theo LUAT-GIAO-DIEN §1.4. Bỏ qua font mono (bốn token caps-native có tracking riêng) và
 *          phải tính cả `text-transform: uppercase`, vì `textContent` trả về chữ NGUỒN chứ không
 *          phải chữ RENDER — quên điều này thì mọi nhãn `uppercase` bị đếm oan.
 *   capsSai chữ THƯỜNG mà bị giãn ≥ 0.03em — mặt trái của cùng một luật: «chữ thường không bao
 *          giờ nhận tracking dương».
 *
 *          ĐO 29/08: 86 chỗ. Chữa bằng cách tách token ở tầng hệ thống (`--text-label-lc` /
 *          `--text-label-xs-lc` trong index.css) rồi CHỌN TOKEN THEO CHÍNH CHUỖI lúc chạy
 *          (`ui/capsTracking.ts`). Còn 7, tất cả trong `cut/components/CutSettingsSection.tsx`.
 *
 *          PHÂN CÔNG GIỮA FILE NÀY VÀ `check:tokens`, để không ai tưởng một cái thay được cái
 *          kia: gate quét mã ghim CƠ CHẾ — luật T7 (modifier caps không đứng cạnh token đã
 *          caps-native, và không đứng cạnh token viết-thường; đọc được cả một `cn()` nhiều
 *          dòng) và luật T8 (dưới `components/ui/` modifier ấy phải đến từ `trackingChoCaps()`,
 *          vì một primitive không biết trước nhãn của mình). File này ghim KẾT QUẢ, và nó là
 *          thứ DUY NHẤT thấy được chuỗi ĐÃ RENDER: một `text-transform: uppercase` đặt trên thẻ
 *          cha ở file khác đổi hẳn câu trả lời, và không máy quét mã nào theo được nó. Hai phép
 *          đo, hai lớp lỗi khác nhau; chạy cả hai.
 *   luoi   padding/gap ngoài lưới 4px (kèm hai ngoại lệ hợp pháp 2 và 10 của bảng control).
 *   goc    bán kính ngoài ramp {4,6,10,12,20,26}. Bỏ qua thứ đã là viên thuốc (bán kính ≥ nửa
 *          cạnh ngắn) — một hình tròn không có bán kính «sai».
 * Kèm hai con số ngữ cảnh, không phải lỗi: `vien` (số phần tử vẽ đường kẻ — LUAT §4 nói «ít
 * đường kẻ là phần lớn nghĩa của tối giản») và `bong` (các chuỗi box-shadow khác nhau đang sống).
 */

(function () {
  const CO_CHU = new Set([10, 11, 12, 13, 15, 28]);
  const NANG = new Set([400, 500, 600]);
  const LUOI = new Set([0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40]);
  const GOC = new Set([0, 4, 6, 10, 12, 20, 26]);

  const cls = (el) => (el.className && el.className.toString ? el.className.toString() : '').slice(0, 140);
  const num = (v) => Math.round(parseFloat(v) * 100) / 100;
  const chuTrucTiep = (el) =>
    [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();

  /** Một lượt quét trên cây DOM đang hiển thị. Thuần: không đụng store, không đợi. */
  function quet(root) {
    root = root || document.body;
    const ra = { chu: [], nang: [], caps: [], capsSai: [], luoi: [], goc: [], bong: {}, vien: 0 };
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('svg')) continue; // hình vẽ có hệ toạ độ riêng, không thuộc lưới giao diện
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      for (const p of ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']) {
        if (parseFloat(s[p]) > 0) { ra.vien += 1; break; }
      }

      const txt = chuTrucTiep(el);
      if (txt) {
        const fs = num(s.fontSize);
        if (!CO_CHU.has(fs)) ra.chu.push(`${fs}px | ${cls(el)}`);
        const w = parseInt(s.fontWeight, 10);
        if (!NANG.has(w)) ra.nang.push(`${w} | ${cls(el)}`);
        /* HAI THỨ KHÔNG PHẢI CHỮ CỦA GIAO DIỆN, và bỏ sót chúng làm con số nói dối:
             · `sr-only` — chữ chỉ dành cho trình đọc màn hình, không ai NHÌN thấy nó bao giờ.
             · TÊN FILE (`IMG_0001.JPG`) — người dùng đặt, app không có quyền viết lại; nó trông
               như chữ hoa với máy nhưng nó là một cái tên, không phải một cái nhãn.
           Bốn token mono cũng ngoài phép caps: tracking dương của chúng là cố ý — LUAT §1. */
        const anChoMayDoc = el.classList.contains('sr-only');
        const laTenFile = /\.[A-Za-z0-9]{2,4}$/.test(txt);
        if (!anChoMayDoc && !laTenFile && !/mono|Menlo|Consolas|SF Mono/i.test(s.fontFamily)) {
          const ls = s.letterSpacing === 'normal' ? 0 : num(s.letterSpacing);
          const chuCai = txt.replace(/[^\p{L}]/gu, '');
          const laHoa =
            s.textTransform === 'uppercase' ||
            (chuCai.length >= 3 &&
              chuCai === chuCai.toLocaleUpperCase('vi') &&
              chuCai !== chuCai.toLocaleLowerCase('vi'));
          if (laHoa && ls / fs < 0.03) ra.caps.push(`ls=${ls} @${fs} "${txt.slice(0, 24)}" | ${cls(el)}`);
          if (!laHoa && chuCai.length >= 3 && ls / fs >= 0.03) {
            ra.capsSai.push(`ls=${ls} @${fs} "${txt.slice(0, 24)}" | ${cls(el)}`);
          }
        }
      }

      for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap']) {
        const v = s[p];
        if (!v || v === 'normal') continue;
        const n = num(v);
        if (!LUOI.has(n)) ra.luoi.push(`${p}=${n} | ${cls(el)}`);
      }
      for (const p of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius']) {
        const v = s[p];
        if (!v || v.includes('%')) continue;
        const n = num(v);
        if (GOC.has(n)) continue;
        if (n >= Math.min(r.width, r.height) / 2 - 0.6) continue; // đã là viên thuốc / hình tròn
        ra.goc.push(`${p.replace('border', '').replace('Radius', '')}=${n} | ${cls(el)}`);
      }
      if (s.boxShadow && s.boxShadow !== 'none') {
        ra.bong[s.boxShadow] = (ra.bong[s.boxShadow] || 0) + 1;
      }
    }
    return ra;
  }

  const doi = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * Đi hết 17 màn và đo từng màn. Vào workspace qua CHÍNH store thật (`setWorkspace`) — cùng
   * đường mà nút toggle trên Header đi — chứ không mount riêng lẻ từng workspace: mount riêng thì
   * Header/Rail/Filmstrip chung vắng mặt, và màn đo không còn là màn người dùng thấy.
   */
  async function doKhuon() {
    const { useStore } = await import('/src/store/useStore.ts');
    const st = () => useStore.getState();
    const bang = {};
    const chiTiet = {};
    const ghi = (ten, o) => {
      chiTiet[ten] = o;
      bang[ten] = {
        chu: o.chu.length, nang: o.nang.length, caps: o.caps.length,
        capsSai: o.capsSai.length, luoi: o.luoi.length, goc: o.goc.length, vien: o.vien,
      };
    };

    st().setWorkspace('retouch');
    await doi(300);
    if (st().photoIds.length === 0) {
      st().addPhotos(['/tmp/do-khuon/IMG_0001.JPG', '/tmp/do-khuon/IMG_0002.JPG']);
      await doi(200);
      st().selectPhoto(st().photoIds[0]);
      await doi(300);
    }
    for (const sec of ['color', 'portrait', 'makeup', 'reshape', 'lut', 'bg', 'crop', 'design', 'ai']) {
      st().setSection(sec);
      await doi(160);
      ghi('retouch/' + sec, quet());
    }
    st().setControlCenterOpen(true);
    await doi(500);
    ghi('retouch/HUB', quet());
    st().setControlCenterOpen(false);
    await doi(200);

    for (const ws of ['cut', 'download', 'minimax']) {
      st().setWorkspace(ws);
      await doi(450);
      ghi(ws, quet());
      st().setControlCenterOpen(true);
      await doi(500);
      ghi(ws + '/HUB', quet());
      st().setControlCenterOpen(false);
      await doi(200);
    }
    st().setWorkspace('retouch');
    await doi(200);

    const tong = { chu: 0, nang: 0, caps: 0, capsSai: 0, luoi: 0, goc: 0 };
    for (const h of Object.values(bang)) for (const k of Object.keys(tong)) tong[k] += h[k];
    const rieng = {};
    for (const k of Object.keys(tong)) {
      rieng[k] = [...new Set(Object.entries(chiTiet).flatMap(([m, o]) => o[k].map((x) => m + ' · ' + x)))];
    }
    console.table(bang);
    return { bang, tong, rieng, chiTiet };
  }

  window.quetKhuon = quet;
  window.doKhuon = doKhuon;
  console.log('máy đo khuôn đã nạp — chạy: await doKhuon()');
})();
