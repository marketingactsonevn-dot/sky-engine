/**
 * LỚP BẮT NÉT CỦA LIQUIFY — kéo nắn tự do, điều khiển nằm ở ĐẦU bảng Bóp mặt.
 *
 * ==========================================================================================
 * KHÔNG CÓ VÙNG CẤM, VÀ ĐÓ LÀ LỆNH
 * ==========================================================================================
 * §E3: *"KHÔNG — để tự do hoàn toàn, giống Photoshop"*, kèm *"Đại ca chọn ngược đề xuất của
 * em… Đừng 'cẩn thận hộ' bằng cách lén thêm bảo vệ."* Lớp này vì thế KHÔNG đọc landmark, KHÔNG
 * biết mắt mũi miệng ở đâu, và KHÔNG chặn con trỏ ở bất cứ đâu trong khung ảnh.
 *
 * ==========================================================================================
 * VÌ SAO Ở ĐÂY CÓ MỘT BỘ THU NÉT RIÊNG, KHÔNG DÙNG `useBrushStroke`
 * ==========================================================================================
 * `SpotOverlay.useBrushStroke` đặt dấu cọ theo MỘT hằng số cứng (`STAMP_SPACING = 0.45`) và chỉ
 * đặt dấu KHI CON TRỎ DI CHUYỂN. Liquify vừa nhận thêm hai thanh mà cả hai đều đánh thẳng vào
 * hai điều đó:
 *
 *   · `Spacing` — mật độ dấu phải đổi được, 0.10 tới 1.50 lần bán kính;
 *   · `Flow`    — giữ YÊN chuột vẫn phải nhả dấu, theo nhịp đồng hồ.
 *
 * `SpotOverlay.tsx` is SHARED with the background-spot and heal brushes, so it is left alone. The
 * collector below keeps every lesson paid for there — window-level listeners against WebKit
 * losing `setPointerCapture`, interpolation when the pointer jumps far, one stroke = one undo,
 * `pointercancel` still commits the stroke — and differs only in the two points above. The right
 * long-term fix is to move `spacing`/`flow` into `useBrushStroke` itself.
 *
 * ==========================================================================================
 * BA THAM SỐ MỚI ĐỌC THẲNG TỪ STORE, KHÔNG QUA PROP
 * ==========================================================================================
 * `mode`/`radius`/`strength` đi từ `useToolStore` → `App` → `Viewer` → đây. `Viewer.tsx` cũng là
 * file dùng chung của đợt này, nên `spacing`/`flow`/`reverse` được đọc THẲNG từ store ở ngay
 * component này. Kết quả giống hệt (cùng một store, cùng một giá trị), chỉ ngắn hơn ba chặng.
 *
 * ==========================================================================================
 * NÉT HIỆN MỎNG, KHÔNG PHẢI MỘT VỆT DÀY
 * ==========================================================================================
 * Khác Healing: ở đó vệt dày đúng bằng cọ nói cho biết CHỖ NÀO sẽ bị vá. Ở đây chỗ bị chạm là
 * cả vùng cọ quét qua, mà vẽ đè một vệt đục lên đó thì che mất chính cái biến dạng đang xảy ra
 * dưới tay — thứ duy nhất người dùng cần nhìn. Nên chỉ một đường mảnh ghi lại đường đi.
 *
 * ==========================================================================================
 * VÙNG ĐÓNG BĂNG THÌ NGƯỢC LẠI — PHẢI THẤY CẢ VÙNG (RS-02, 18/09)
 * ==========================================================================================
 * `freeze`/`thaw` không nắn gì; thứ chúng tạo ra CHÍNH LÀ một vùng, nên vùng ấy phải hiện — cả
 * lúc đang tô lẫn suốt thời gian còn cầm cọ nắn (không thấy vùng băng thì không hiểu nổi vì sao
 * nét đẩy «khựng lại» ở mép mắt). Vẽ bằng MỘT `<mask>` SVG phát lại các nét canh ĐÚNG THỨ TỰ —
 * `freeze` tô trắng, `thaw` tô đen — rồi đổ một màu qua mặt nạ ấy: đó là cùng luật
 * F ← max(F, w) · F ← F·(1 − w) của engine (`liquify.GUARD_MODES`). Hai lớp mờ chồng nhau kiểu
 * `MaskOverlay` thì nói SAI ở đây: băng → rã → băng lại lên cùng một chỗ phải ra «đang băng»,
 * còn hai lớp không thứ tự thì ra «vừa băng vừa rã».
 *
 * Bản dùng chung của phép vẽ có-thứ-tự này thuộc SHARED-C (lane T1, đang dựng song song). Khối
 * dưới đây cố ý tự đứng được một mình — 20 dòng — để RS-02 không treo vào một lane khác; khi bản
 * dùng chung về thì thay `<VungBang>` bằng nó, dữ liệu và thứ tự không đổi.
 *
 * Vùng hiện đúng bằng VÒNG CỌ đã tô. Engine đóng băng TRỌN phần lõi (~0.7–0.8 bán kính) và
 * chuyển mềm ở phần còn lại (`liquify.GUARD_GAIN`), nên mép màu là mép NGOÀI của dải mềm: mọi
 * thứ bên trong màu đều được giữ, càng vào trong càng chắc.
 */
import React from 'react';

import { BrushCursor, StrokeShape } from './SpotOverlay';
import { KhungCatNet, chieuVaoKhung, raiDau, useNetVe, type DiemNet, type NetVe } from './canvas/useNetVe';
import type { LiquifyStroke, LiquifyStrokeMode } from '../lib/brushStrokes';
import { isGuardMode, isRealStroke } from '../lib/brushStrokes';
import { LIQUIFY_FLOW_HZ_AT_100, useToolStore } from '../store/useToolStore';
import { useT } from '../lib/i18n';

export interface LiquifyOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  mode: LiquifyStrokeMode;
  /** Bán kính cọ, tỉ lệ cạnh dài ảnh. */
  radius: number;
  /** 0..100. */
  strength: number;
  strokes: LiquifyStroke[];
  onChange: (next: LiquifyStroke[]) => void;
}


/**
 * Trần số CHẤM của một nét (không phải số phần tử mảng).
 *
 * Ở `Flow` 100 là 20 dấu/giây, nên 2 000 chấm là 100 giây giữ chuột liên tục — không ai làm thế
 * bằng tay. Trần này không phải để chặn người dùng mà để chặn một con trỏ bị kẹt (chuột hỏng,
 * hệ điều hành nuốt `pointerup`) biến một nét thành 50 MB preset. Engine đã có trần BIÊN ĐỘ
 * riêng (`liquify.MODE_MAX_DISP`), nên chạm trần này chỉ mất thêm chấm, không mất hiệu ứng.
 */
const MAX_STAMPS = 2000;

/** Nhịp đồng hồ của `Flow`, mili-giây. 50 ms = 20 nhịp/giây, khớp trần `Flow` 100. */
const FLOW_TICK_MS = 50;

/**
 * Trần thời gian mà MỘT nhịp đồng hồ được tính, giây.
 *
 * `Flow` đếm theo THỜI GIAN THẬT TRÔI QUA giữa hai nhịp, không đếm số nhịp — vì số nhịp không
 * đáng tin. ĐÃ ĐO: khi cửa sổ không ở tiền cảnh, Chrome ghìm `setInterval` xuống 1 nhịp/giây, và
 * bản đầu (mỗi nhịp cộng một lượng cố định) nhả ra **2 dấu** cho một cú giữ 1.2 giây thay vì 13.
 * Cùng chuyện đó xảy ra trên máy yếu và khi ảnh 45 MP đang dựng lại preview — tức đúng lúc người
 * dùng đang thao tác thật.
 *
 * Trần 1 giây cho mỗi nhịp thì nhịp bị ghìm xuống 1 Hz vẫn ra đúng số dấu, còn máy vừa ngủ dậy
 * sau 5 phút không nhả một phát 6 000 dấu.
 */
const FLOW_MAX_TICK_S = 1.0;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỘ THU NÉT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface LiquifyBrush {
  svgRef: React.RefObject<SVGSVGElement | null>;
  stroke: number[];
  cursor: { x: number; y: number } | null;
  rPx: number;
  /** ĐANG GIỮ CHUỘT hay không — con trỏ của `push` đổi hình theo nó, xem `ModeGlyph`. */
  pressed: boolean;
  /** Toàn bộ handler + `touch-action`/`user-select` + `data-stops-pan`, rải nguyên cụm lên `<svg>`. */
  props: NetVe['props'];
}

function useLiquifyStroke({
  drawW, drawH, radius, spacing, flow, onCommit,
}: {
  drawW: number;
  drawH: number;
  radius: number;
  /** Khoảng cách hai dấu, theo bán kính. */
  spacing: number;
  /** 0..100. 0 = tắt hẳn việc nhả dấu theo thời gian. */
  flow: number;
  onCommit: (points: number[]) => void;
}): LiquifyBrush {
  const longEdge = Math.max(drawW, drawH);
  const rPx = Math.max(4, radius * longEdge);

  const [stroke, setStroke] = React.useState<number[]>([]);
  /* Bản nháp đồng bộ của nét — `pointermove` bắn nhanh hơn chu kỳ render, đọc từ state sẽ mất
     chấm; ref là nguồn sự thật trong lúc kéo, state chỉ để vẽ. */
  const draft = React.useRef<number[]>([]);
  /* NEO của phép rải dấu, hệ THẬT (chưa chiếu). Bản cũ lấy dấu ĐÃ LƯU (đã kẹp về biên) làm neo —
     nguyên nhân R1 của bug «cọ giật ở rìa», xem `canvas/useNetVe.ts`. */
  const neo = React.useRef<{ x: number; y: number } | null>(null);
  /* Vị trí con trỏ mới nhất, pixel trong khung ảnh — đồng hồ `Flow` nhả dấu ở ĐÂY. Cập nhật ở
     MỌI cú `pointermove`, kể cả những cú chưa đủ xa để sinh dấu theo `Spacing`. */
  const at = React.useRef<{ x: number; y: number } | null>(null);
  /* Phần lẻ của số dấu tích luỹ giữa hai nhịp đồng hồ. Giữ phần lẻ thay vì làm tròn mỗi nhịp
     mới cho ra đúng `Flow` dấu/giây ở mọi mức — làm tròn thì `Flow` 10 thành 0 dấu/giây. */
  const owed = React.useRef(0);
  /** Mốc thời gian của nhịp `Flow` trước — xem `FLOW_MAX_TICK_S`. */
  const tick0 = React.useRef(0);
  const timer = React.useRef<number | null>(null);

  const live = React.useRef({ radius, drawW, drawH, rPx, spacing, flow, onCommit });
  live.current = { radius, drawW, drawH, rPx, spacing, flow, onCommit };

  /* KHỔ KHUNG CỦA NÉT ĐANG NẮN — chép từ `DiemNet.W/H` (hộp `useNetVe` đóng băng lúc bấm
     xuống). Đồng hồ `Flow` cũng nhả dấu qua `stamp`, và nó chạy giữa hai cú `pointermove` nên
     nó KHÔNG có `DiemNet` nào để đọc — ô này là chỗ duy nhất nó lấy được khổ đúng của nét. Xem
     R5 trong `canvas/useNetVe.ts`. */
  const khung = React.useRef({ W: 1, H: 1 });

  /* Khung hình đang chờ để vẽ lại nét nháp — xem khối TIẾT CHẾ trong `stamp`. */
  const rafRef = React.useRef<number | null>(null);

  /** Đặt một dấu tại (px, py) ĐÃ CHIẾU vào khung ảnh — KHÔNG hỏi khoảng cách. Đường của `Flow`. */
  const stamp = React.useCallback((px: number, py: number) => {
    const { W: w, H: h } = khung.current;
    if (w <= 0 || h <= 0) return;
    const d = draft.current;
    if (d.length >= MAX_STAMPS * 2) return;
    const p = chieuVaoKhung(px, py, w, h);
    d.push(Math.round((p.x / w) * 1e4) / 1e4, Math.round((p.y / h) * 1e4) / 1e4);
    /*
     * TIẾT CHẾ THEO NHỊP MÀN HÌNH (08/09) — bản trước gọi `setStroke([...d])` cho MỖI dấu, và
     * một cú `pointermove` rải được nhiều dấu (`raiDau`) nên tay nắn còn tốn hơn một-lượt-một-
     * sự-kiện. ĐO ĐƯỢC (`check:retouch:nhipve`): 100 cú `pointermove` giữa hai lần rAF ⇒ 100
     * lượt render cả cây lớp phủ; sau khi sửa ⇒ 0 lượt giữa hai khung. Màn hình chỉ vẽ được 60
     * khung/giây nên 2–3 lượt trong số đó bị vứt đi cho mỗi khung thật sự thấy được.
     *
     * `draft.current` VẪN nhận đủ mọi dấu ngay lập tức — nó là nguồn sự thật đi vào `onCommit`,
     * nên tiết chế ở đây KHÔNG làm mất một dấu nào của nét nắn; nó chỉ bỏ bớt lượt VẼ LẠI. Đó
     * đúng cái bẫy mà bất biến TRÙNG BIT của gate canh: đồng hồ `Flow` bên dưới cũng nhả dấu
     * qua chính hàm này, GIỮA hai cú `pointermove`, và nếu ai đó gom nhầm cả phần LƯU vào rAF
     * thì `Flow` mất dấu ⇒ nét nắn thưa đi mà không ai thấy trên màn.
     *
     * Cùng khuôn với `useBrushStroke.append` (`SpotOverlay.tsx`) và với vòng cọ ở
     * `canvas/useNetVe.ts` — ba đường nóng của cọ từ nay đi CHUNG một nhịp.
     */
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setStroke([...draft.current]);
      });
    }
  }, []);

  /* Huỷ khung đang chờ khi component chết giữa nét — `setState` sau unmount là cảnh báo React,
     và ở đây còn là một lượt vẽ cho một cái cây không còn trên màn. */
  React.useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  /**
   * Đặt dấu theo ĐƯỜNG ĐI: chỉ khi con trỏ đã đi xa hơn `Spacing` × bán kính, và NỘI SUY khi nó
   * nhảy xa. Không nội suy thì một cú kéo nhanh cho ra dấu cách nhau vài lần bán kính: UI vẽ
   * polyline nên trông liền, nhưng engine đắp đĩa theo từng dấu nên biến dạng thật bị ĐỨT QUÃNG.
   */
  const trail = React.useCallback((d: DiemNet) => {
    const { rPx: r, spacing: sp } = live.current;
    const w = d.W;
    const h = d.H;
    if (w <= 0 || h <= 0) return;
    khung.current = { W: w, H: h };
    /* Phép rải DÙNG CHUNG với cọ rà (`raiDau`): bước đúng `gap` pixel trong hệ THẬT rồi mới
       chiếu vào khung, và neo là vị trí THẬT của con trỏ. Bản cũ neo vào dấu đã kẹp và chia đều
       quãng cho `n` bước — hai lỗi R1/R2 làm nét bắn ngang qua ảnh khi rà ra ngoài rìa. */
    neo.current = raiDau(neo.current, { x: d.xThat, y: d.yThat }, r * sp, w, h, stamp);
  }, [stamp]);

  /* Ô nối cho vòng `batDau` ↔ `moDongHo` — xem ghi chú tại chỗ gọi, ngay dưới. Ghi vào ô ngay
     sau khi `moDongHo` có mặt (khai báo hàm nên nó được kéo lên đầu phạm vi). */
  const moDongHoRef = React.useRef<() => void>(() => {});

  const net = useNetVe({
    drawW,
    drawH,
    batDau: React.useCallback((d: DiemNet) => {
      draft.current = [];
      neo.current = null;
      owed.current = 0;
      /* CHỐT khổ khung TRƯỚC dấu đầu tiên — `stamp` đọc `khung.current`, và dấu đầu của nét đi
         qua `stamp` chứ không qua `trail`. */
      khung.current = { W: d.W, H: d.H };
      at.current = { x: d.x, y: d.y };
      stamp(d.xThat, d.yThat);
      neo.current = { x: d.xThat, y: d.yThat };
      /* GỌI QUA Ô REF, KHÔNG GỌI THẲNG. `moDongHo` đọc `net.dangVeRef`, mà `net` lại do
         `useNetVe({ batDau })` sinh ra — tức `batDau` và `moDongHo` ôm nhau thành vòng. Gọi
         thẳng thì `moDongHo` (khai báo hàm, danh tính mới mỗi lượt render) phải nằm trong mảng
         phụ thuộc của `batDau`, và `batDau` mất tác dụng ghi nhớ ở MỌI lượt render. Ô ref cắt
         vòng ấy mà không phải bịt miệng luật: ref là thứ luật hooks vốn không đòi kê. */
      moDongHoRef.current();
      return true;
    }, [stamp]),
    keo: React.useCallback((d: DiemNet) => {
      /* `at` là chỗ đồng hồ `Flow` nhả dấu — dùng toạ độ ĐÃ CHIẾU để `Flow` không bơm dấu ra
         ngoài tấm ảnh khi tay đứng yên ngoài rìa. */
      at.current = { x: d.x, y: d.y };
      trail(d);
    }, [trail]),
    ketThuc: React.useCallback(() => {
      if (timer.current !== null) {
        window.clearInterval(timer.current);
        timer.current = null;
      }
      /* MỘT commit cho cả nét — thành một bước undo duy nhất, và engine chỉ chạy lại một lần.
         `pointercancel`/`blur` cũng CHỐT nét thay vì vứt: hệ điều hành cướp con trỏ giữa chừng
         không phải lỗi của người dùng — công sức nắn đến đâu giữ đến đó. */
      if (draft.current.length) live.current.onCommit([...draft.current]);
      draft.current = [];
      neo.current = null;
      /* Huỷ khung nháp còn treo TRƯỚC khi dọn: nét đã chốt rồi thì một lượt vẽ lại bản nháp là
         một lượt render thừa — và nếu có ai đổi thứ tự dọn ở đây thì nó còn là nét ma nhấp nháy
         sau khi nhả tay. */
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      setStroke([]);
    }, []),
  });

  /* Đồng hồ dừng cùng component: `ketThuc` của `useNetVe` chạy khi unmount, nhưng nếu nét chưa
     mở thì nó thoát sớm — nên vẫn cần một cửa dọn riêng. */
  React.useEffect(() => () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
  }, []);

  function moDongHo() {
    /* ĐỒNG HỒ CỦA `Flow`. Đọc `flow` qua `live` chứ không đóng gói giá trị lúc bấm xuống — kéo
       thanh Flow giữa nét vẽ phải ăn ngay. Số dấu tính theo THỜI GIAN TRÔI QUA (xem
       `FLOW_MAX_TICK_S`), và phần lẻ được giữ lại nên `Flow` thấp cho ra "vài giây một dấu" thay
       vì cho ra 0. */
    tick0.current = performance.now();
    timer.current = window.setInterval(() => {
      /* `dangVeRef` là ref của đường con trỏ dùng chung — đọc đồng bộ được trong đồng hồ, và là
         MỘT nguồn sự thật với nét (bản cũ có `drawing` riêng, dễ lệch với trạng thái thật). */
      if (!net.dangVeRef.current) return;
      const now = performance.now();
      const dt = Math.min(FLOW_MAX_TICK_S, (now - tick0.current) / 1000);
      tick0.current = now;
      const f = live.current.flow;
      if (f <= 0) return;
      owed.current += (f / 100) * LIQUIFY_FLOW_HZ_AT_100 * dt;
      const p = at.current;
      if (!p) return;
      while (owed.current >= 1) {
        owed.current -= 1;
        stamp(p.x, p.y);
      }
    }, FLOW_TICK_MS);
  }
  moDongHoRef.current = moDongHo;

  return {
    svgRef: net.svgRef,
    stroke,
    cursor: net.conTro,
    rPx,
    pressed: net.dangVe,
    props: net.props,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LÕI CON TRỎ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * CHÍN KIỂU, CHÍN HÌNH CON TRỎ KHÁC NHAU (bảy kiểu nắn + hai kiểu canh của RS-02).
 *
 * Cả chín dùng chung một vòng cọ (cỡ cọ là thứ quan trọng nhất phải thấy), nhưng lõi vẽ khác
 * nhau. Không có dấu hiệu này thì bảy công cụ trông y hệt nhau và người dùng chỉ biết mình đang
 * cầm cái nào sau khi đã nắn hỏng một nhát. `dir` là hướng kéo gần nhất (đơn vị, có thể null).
 *
 * ĐẨY (`push`) LÀ NGOẠI LỆ, VÀ ĐÓ LÀ LỆNH 02/08
 * Nguyên văn Đại ca: *"chế độ push đang cho con trỏ hình mũi tên; chỉ muốn chấm tròn đơn giản,
 * bấm giữ chuột mới hiện mũi tên"*. Có lý do vật lý chứ không chỉ là thẩm mỹ: lúc CHƯA bấm thì
 * chưa có hướng kéo nào cả, nên mũi tên khi đó là một hướng BỊA (mặc định sang phải) — nó chỉ
 * sai một cách tự tin. Chấm tròn nói đúng thứ đang có: một cái tâm cọ. Bấm giữ xuống là có
 * hướng thật, và mũi tên hiện ra đúng lúc nó nói được sự thật.
 */
function ModeGlyph({
  x, y, rPx, mode, reverse, dir, pressed,
}: {
  x: number; y: number; rPx: number; mode: LiquifyStrokeMode; reverse: boolean;
  dir: { x: number; y: number } | null;
  /** Đang GIỮ chuột. Chỉ `push` đọc — xem khối ghi chú ở trên. */
  pressed: boolean;
}) {
  const k = Math.min(rPx * 0.55, 26);
  const stroke = { stroke: '#fff', strokeWidth: 1.6, fill: 'none' as const };
  const flip = reverse ? -1 : 1;

  if (mode === 'push') {
    if (!pressed) {
      /* CHẤM TRÒN ĐƠN GIẢN — ruột trắng, viền tối, để thấy được trên cả tóc đen lẫn phông
         trắng (cùng thủ pháp hai lớp với vòng cọ và với đường nét). */
      return (
        <g pointerEvents="none" data-push-glyph="dot">
          <circle cx={x} cy={y} r={2.6} fill="rgba(0,0,0,.55)" />
          <circle cx={x} cy={y} r={1.7} fill="#fff" />
        </g>
      );
    }
    const base = dir ?? { x: 1, y: 0 };
    const d = { x: base.x * flip, y: base.y * flip };
    const ax = x + d.x * k;
    const ay = y + d.y * k;
    /* Mũi tên vẽ bằng hai gạch chéo ở đầu — `marker-end` của SVG bị nhiều engine bỏ qua khi
       phần tử nằm trong lớp phủ có `pointer-events:none`. */
    const nx = -d.y;
    const ny = d.x;
    return (
      <g pointerEvents="none" data-push-glyph="arrow">
        <line x1={x - d.x * k} y1={y - d.y * k} x2={ax} y2={ay} {...stroke} />
        <line x1={ax} y1={ay} x2={ax - d.x * 7 + nx * 5} y2={ay - d.y * 7 + ny * 5} {...stroke} />
        <line x1={ax} y1={ay} x2={ax - d.x * 7 - nx * 5} y2={ay - d.y * 7 - ny * 5} {...stroke} />
      </g>
    );
  }

  if (mode === 'bloat' || mode === 'pucker') {
    /* Bốn mũi hướng RA (phồng) hoặc VÀO (co). */
    const out = (mode === 'bloat' ? 1 : -1) * flip > 0;
    const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    return (
      <g pointerEvents="none">
        {arms.map(([ux, uy], i) => (
          <line
            key={i}
            x1={x + ux * (out ? 4 : k)} y1={y + uy * (out ? 4 : k)}
            x2={x + ux * (out ? k : 4)} y2={y + uy * (out ? k : 4)}
            {...stroke}
          />
        ))}
      </g>
    );
  }

  if (mode === 'twirl' || mode === 'twirl_ccw') {
    /* Một cung 3/4 vòng, chiều theo kiểu đang cầm. */
    const cw = (mode === 'twirl' ? 1 : -1) * flip > 0;
    const r = Math.max(6, k);
    return (
      <g pointerEvents="none">
        <path d={`M ${x + r} ${y} A ${r} ${r} 0 1 ${cw ? 1 : 0} ${x} ${y - r}`} {...stroke} />
      </g>
    );
  }

  if (mode === 'smooth') {
    /* Một đường gợn sóng bên trên, một đường THẲNG bên dưới — "trước" và "sau". */
    const w = Math.max(8, k);
    return (
      <g pointerEvents="none">
        <path
          d={`M ${x - w} ${y - 5} q ${w / 3} -6 ${(w * 2) / 3} 0 t ${(w * 2) / 3} 0`}
          {...stroke}
        />
        <line x1={x - w} y1={y + 5} x2={x + w} y2={y + 5} {...stroke} />
      </g>
    );
  }

  if (mode === 'freeze') {
    /* Bông tuyết ba trục — cùng hình với nút «Freeze» trên bảng. */
    const r = Math.max(6, k * 0.8);
    const c = r * 0.866;
    return (
      <g pointerEvents="none" data-guard-glyph="freeze">
        <line x1={x} y1={y - r} x2={x} y2={y + r} {...stroke} />
        <line x1={x - c} y1={y - r / 2} x2={x + c} y2={y + r / 2} {...stroke} />
        <line x1={x - c} y1={y + r / 2} x2={x + c} y2={y - r / 2} {...stroke} />
      </g>
    );
  }

  if (mode === 'thaw') {
    /* Giọt nước — cùng hình với nút «Thaw». */
    const r = Math.max(6, k * 0.8);
    return (
      <g pointerEvents="none" data-guard-glyph="thaw">
        <path
          d={`M ${x} ${y - r} C ${x + r * 0.6} ${y - r * 0.25} ${x + r * 0.95} ${y + r * 0.2} ${x + r * 0.95} ${y + r * 0.45}`
            + ` A ${r * 0.95} ${r * 0.95} 0 0 1 ${x - r * 0.95} ${y + r * 0.45}`
            + ` C ${x - r * 0.95} ${y + r * 0.2} ${x - r * 0.6} ${y - r * 0.25} ${x} ${y - r} Z`}
          {...stroke}
        />
      </g>
    );
  }

  /* erase: một vòng tròn nhỏ bị gạch chéo — "bỏ cái đã nắn ở đây". */
  const r = Math.max(5, k * 0.7);
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={r} {...stroke} />
      <line x1={x - r * 0.75} y1={y + r * 0.75} x2={x + r * 0.75} y2={y - r * 0.75} {...stroke} />
    </g>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VÙNG ĐÓNG BĂNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Màu «băng». Cố ý KHÁC ba màu cọ đang có — tím (tô hiệu ứng), đỏ (tô bớt), lam (rà phông) —
 *  để vùng băng không bị đọc nhầm thành vùng của một cọ khác. */
const ICE_TINT = 'rgba(34,211,238,.30)';

/**
 * Vùng băng = phát lại các nét canh ĐÚNG THỨ TỰ vào một `<mask>`: `freeze` trắng, `thaw` đen.
 * `live` là nét canh ĐANG vẽ (chưa vào `strokes`) — nó đứng cuối danh sách, đúng chỗ nó sẽ đứng
 * sau khi nhả chuột, nên thứ đang thấy là thứ sẽ có.
 *
 * `id` của `<mask>` phải DUY NHẤT trên cả tài liệu (xem lời cảnh báo ở `KhungCatNet`) — lấy từ
 * `React.useId`, bỏ dấu `:` vì `url(#…)` không chịu nó ở mọi engine.
 */
function VungBang({
  strokes, live, drawW, drawH,
}: {
  strokes: readonly LiquifyStroke[];
  live: { mode: LiquifyStrokeMode; points: number[]; rPx: number } | null;
  drawW: number;
  drawH: number;
}) {
  const id = `lq-bang-${React.useId().replace(/:/g, '')}`;
  const longEdge = Math.max(drawW, drawH);
  const guards = React.useMemo(
    () => strokes.filter((s) => s.enabled && isGuardMode(s.mode) && isRealStroke(s.points)),
    [strokes],
  );
  if (guards.length === 0 && !live) return null;
  const ink = (mode: LiquifyStrokeMode) => (mode === 'freeze' ? '#fff' : '#000');
  return (
    <g pointerEvents="none" data-liquify-frozen={guards.length}>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={drawW} height={drawH}>
        <rect x={0} y={0} width={drawW} height={drawH} fill="#000" />
        {guards.map((s, i) => (
          <StrokeShape key={i} stroke={s.points} step={2} drawW={drawW} drawH={drawH}
            rPx={s.radius * longEdge} color={ink(s.mode)} />
        ))}
        {live && (
          <StrokeShape stroke={live.points} step={2} drawW={drawW} drawH={drawH}
            rPx={live.rPx} color={ink(live.mode)} />
        )}
      </mask>
      <rect x={0} y={0} width={drawW} height={drawH} fill={ICE_TINT} mask={`url(#${id})`} />
    </g>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỚP PHỦ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function LiquifyOverlay({
  left, top, drawW, drawH, mode, radius, strength, strokes, onChange,
}: LiquifyOverlayProps) {
  const t = useT();
  const spacing = useToolStore((s) => s.liquifySpacing);
  const flowRaw = useToolStore((s) => s.liquifyFlow);
  const reverse = useToolStore((s) => s.liquifyReverse);

  /* `push` KHÔNG tích luỹ khi giữ yên — miết ngón tay mà không di chuyển thì đất sét không đi
     đâu, và engine bỏ qua dấu trùng toạ độ của nó. Tắt hẳn đồng hồ ở đây thay vì để nó nhả ra
     hàng trăm chấm vô nghĩa vào preset. */
  const guard = isGuardMode(mode);
  /* Cọ băng / rã cũng vậy: vệt của nó bị chặn ở 1 (`liquify._guard_mask`), giữ yên không tô thêm
     được gì. */
  const flow = mode === 'push' || guard ? 0 : flowRaw;

  /* Xem ghi chú `live` bên `HealOverlay` — cùng lý do, cùng bài học. */
  const cur = React.useRef({ strokes, onChange, mode, radius, strength, spacing, flowRaw, reverse });
  cur.current = { strokes, onChange, mode, radius, strength, spacing, flowRaw, reverse };

  const brush = useLiquifyStroke({
    drawW,
    drawH,
    radius,
    spacing,
    flow,
    onCommit: React.useCallback((points: number[]) => {
      if (!isRealStroke(points)) return;
      const c = cur.current;
      /* NÉT CANH ghi `strength: 100 · reverse: false · flow: 0` thay vì chép ba thanh đang để:
         engine không đọc ba số ấy ở nét canh, và một dòng «Freeze 25» trong preset là một con số
         nói dối — người đọc sẽ tưởng có «đóng băng 25 %». */
      const canh = isGuardMode(c.mode);
      c.onChange([...c.strokes, {
        mode: c.mode,
        radius: c.radius,
        strength: canh ? 100 : c.strength,
        enabled: true,
        points,
        reverse: canh ? false : c.reverse,
        spacing: c.spacing,
        flow: c.mode === 'push' || canh ? 0 : c.flowRaw,
      }]);
    }, []),
  });

  /* Hướng kéo gần nhất, để mũi tên của `push` chỉ đúng chiều. Đọc từ nét đang vẽ chứ không từ
     con trỏ: hai dấu cuối của nét đã qua bộ lọc `Spacing` nên hướng ổn định, còn hiệu hai vị trí
     con trỏ liên tiếp rung theo từng pixel. */
  const dir = React.useMemo(() => {
    const n = brush.stroke.length;
    if (n < 4) return null;
    const dx = (brush.stroke[n - 2] - brush.stroke[n - 4]) * drawW;
    const dy = (brush.stroke[n - 1] - brush.stroke[n - 3]) * drawH;
    const len = Math.hypot(dx, dy);
    return len < 1e-6 ? null : { x: dx / len, y: dy / len };
  }, [brush.stroke, drawW, drawH]);

  let path = '';
  for (let i = 0; i + 1 < brush.stroke.length; i += 2) {
    path += `${i === 0 ? 'M' : 'L'}${(brush.stroke[i] * drawW).toFixed(1)} ${(brush.stroke[i + 1] * drawH).toFixed(1)}`;
  }

  return (
    <svg
      ref={brush.svgRef}
      className="absolute z-10 cursor-none"
      {...brush.props}
      style={{ ...brush.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      aria-label={mode === 'freeze'
        ? t('Brush over the area that must not move')
        : mode === 'thaw'
        ? t('Brush over a frozen area to release it')
        : t('Drag on the photo to reshape')}
      data-liquify-mode={mode}
    >
      {/* NỘI DUNG bị cắt trong lòng ảnh, VÒNG CỌ thì không — xem `KhungCatNet`. */}
      <KhungCatNet W={drawW} H={drawH}>
        <VungBang
          strokes={strokes}
          live={guard && isRealStroke(brush.stroke)
            ? { mode, points: brush.stroke, rPx: brush.rPx } : null}
          drawW={drawW}
          drawH={drawH}
        />
        {path && !guard && (
          /* Hai nét chồng nhau (tối dưới, sáng trên) — cùng thủ pháp với vòng cọ, để đường đi
             thấy được trên cả tóc đen lẫn phông trắng. */
          <>
            <path d={path} fill="none" stroke="rgba(0,0,0,.5)" strokeWidth={3}
              strokeLinecap="round" strokeLinejoin="round" />
            <path d={path} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth={1.25}
              strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
      </KhungCatNet>
      {brush.cursor && (
        <>
          <BrushCursor x={brush.cursor.x} y={brush.cursor.y} rPx={brush.rPx} />
          <ModeGlyph x={brush.cursor.x} y={brush.cursor.y} rPx={brush.rPx}
            mode={mode} reverse={reverse} dir={dir} pressed={brush.pressed} />
        </>
      )}
    </svg>
  );
}
