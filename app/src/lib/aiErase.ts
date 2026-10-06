/**
 * TAB AI · VIỆC ① — XOÁ VẬT THỂ / NGƯỜI LẠ. LỐI VÀO + ĐƯỜNG KẾT QUẢ VỀ ĐĨA (mũi A1, 31/08).
 *
 * ==========================================================================================
 * ĐỌC BA ĐIỀU NÀY TRƯỚC KHI SỬA MỘT DÒNG
 * ==========================================================================================
 *
 * **1 · BỘ VÁ KHÔNG NẰM Ở ĐÂY, VÀ NÓ ĐÃ CHẠY TỪ ĐỢT 6 · V4.** File này KHÔNG dựng lại LaMa,
 * KHÔNG «mở lại» gì cả. App đã đóng gói LaMa ONNX 208 044 816 byte (Apache-2.0,
 * `engine/models/lama_fp32.onnx`), engine đã có `mode:'nen'` + `mode:'ai'`, đã tự đi đường Ô cho
 * vùng lớn (`inpaint_lama.inpaint_lon_vao`), đã công bố cờ năng lực `healNen`, và đã có bộ kiểm
 * riêng (`engine/tests/test_lama_nen.py`). Một hồ sơ trước đọc nhầm chú thích
 * `engine/bootstrap.py:129-130` — câu «HIỆN ĐANG TREO» ở đó nói về **`wrinkle.reduce`** (thanh
 * nếp nhăn), KHÔNG nói về LaMa.
 * ⇒ Việc của file này đúng hai thứ: **mở LỐI VÀO** (cọ + một cái nút) và **ĐƯỜNG GHI KẾT QUẢ
 * RA ĐĨA** (`src-tauri/src/aive.rs`). Không có việc thứ ba.
 *
 * **2 · VÌ SAO `mode: 'ai'` CHỨ KHÔNG PHẢI `'nen'`, DÙ VIỆC NÀY TÊN LÀ «XOÁ VẬT THỂ NỀN».**
 * Hai `mode` ấy **cùng một thuật toán LaMa**, khác nhau đúng ở HÌNH DẠNG MẶT NẠ mà chúng đọc:
 *   · `nen`  → `_patch_mask` — `points` là **ĐA GIÁC KÍN** (bộ heal, `HealOverlay`, khoanh đỉnh);
 *   · `ai`   → `_stroke_mask` — `points` là **ĐƯỜNG RÀ** của một nét cọ.
 * Lối vào này dùng **cọ** (lệnh của §4.1: *«quét cọ lên người khách lạ… tô thêm / tô bớt»*), nên
 * hình dạng nét là đường rà, nên `mode` đúng là `'ai'`. Chọn `'nen'` cho một đường rà thì
 * `_patch_mask` sẽ `fillPoly` cái đường ấy thành một đa giác méo — mặt nạ sai, im lặng.
 * Và vùng lớn vẫn đi đường Ô: `healing.apply` xét `mode in ("ai","nen")` **rồi mới** hỏi
 * `_hop_mot_luot(soft)`, và chú thích `healing.py:77-79` khai thẳng *«`ai` nét cọ khổ lớn cũng
 * tự đi đường Ô — người dùng không phải biết chữ tile nghĩa là gì»*.
 *
 * **3 · VẪN GATE BẰNG CỜ `healNen`, DÙ TA GỬI `'ai'`.** Nghe như lệch, nhưng nó là câu hỏi đúng:
 * cờ ấy trả lời *«engine này có ĐƯỜNG Ô của V4 chưa»*, chứ không phải *«có nhận chữ nen không»*.
 * Engine TRƯỚC V4 nhận `mode:'ai'` vui vẻ rồi chạy đường một-lượt cũ, và đường ấy trên một nét
 * dây 5114 px chỉ vá được 1401 px giữa — **~70 % còn nguyên, không một lỗi nào ném ra**
 * (`healing.py` khối `_hop_mot_luot` ghi số đo 26/08). Nút mờ kèm câu nói lý do thì trung thực
 * hơn một kết quả sai. Cùng `HEAL_OBJECT_FEATURE` mà bộ heal đang dùng — MỘT dòng hợp đồng.
 *
 * ==========================================================================================
 * CỌ: DÙNG LẠI `MaskOverlay.tsx`, KHÔNG MANG THƯ VIỆN CANVAS NÀO VỀ
 * ==========================================================================================
 * Nét cọ ở đây là `LocalMaskStroke` — đúng hình dạng `MaskOverlay` đã đẻ ra hằng ngày cho cọ tô
 * hiệu ứng cục bộ (một nét = một phần tử = một bước hoàn tác; Alt = tô bớt; `[` `]` đổi cỡ).
 * Vỏ app cho lớp phủ ấy mượn một `group` DÀNH RIÊNG (`AI_ERASE_GROUP`) và cất nét vào **sổ
 * phiên của chính file này**, KHÔNG vào `params.local.strokes`.
 *
 * Vì sao không vào cây params — hai lý do, cả hai đã trả giá ở chỗ khác:
 *   · `params.local.strokes` là mặt nạ hiệu ứng cục bộ, và mỗi nét mang `group` trỏ vào một
 *     `GroupDef.id` có thật. Một nét mang nhóm ma sẽ theo ảnh vào preset, vào lô xuất, và bay
 *     sang engine trong mọi lượt render sau đó;
 *   · nét ở đây là **bản nháp của MỘT lượt bấm**, không phải một việc đã làm thuộc về ảnh. Đúng
 *     lý do `App.tsx` giữ `aiPreview` ngoài store (chú thích ở đó: undo sẽ vừa đổi thanh trượt
 *     vừa đổi ảnh).
 *
 * ==========================================================================================
 * TÔ BỚT: GỌT ĐIỂM, VÀ ĐÂY LÀ MỘT PHÉP XẤP XỈ ĐƯỢC KHAI BÁO
 * ==========================================================================================
 * Hợp đồng nét vá của engine (`HealStrokeAny`) **không có trường `erase`** — nó không biết khái
 * niệm tô bớt. Ba lối, và lối thứ ba là lối được chọn:
 *   (a) thêm `erase` vào hợp đồng heal ⇒ sửa engine, mà **payload engine đang cũ hơn mã** nên
 *       bản đóng gói sẽ không có nó ⇒ tính năng chết câm trên máy Đại ca;
 *   (b) rasterise mặt nạ thành PNG rồi thêm một route engine ⇒ cùng vấn đề (a), cộng một hợp
 *       đồng mới phải nuôi;
 *   (c) **gọt ngay trong app**: nét tô bớt xoá những CHẤM của nét tô thêm nằm trong lòng nó, và
 *       thứ gửi đi là một danh sách nét CHỈ-TÔ-THÊM. Không đụng engine, không hợp đồng mới.
 * Giá phải khai của (c): gọt theo TÂM chấm, nên mép vùng vá có thể còn thừa tới ~một bán kính
 * cọ tô thêm. Tô bớt thêm một lượt là hết. Đây là xấp xỉ có chủ ý, không phải lỗi — và đó cũng
 * đúng thứ lớp phủ đang vẽ cho mắt nhìn (nó vẽ hai màu chồng nhau, không hợp thành một mặt nạ).
 *
 * ==========================================================================================
 * ẢNH CƯỚI 45–60 MP CÓ CHỊU NỔI KHÔNG — ĐÃ ĐỌC MÃ, VÀ CÂU TRẢ LỜI KHÔNG PHẢI «RAM»
 * ==========================================================================================
 * Đọc `engine/retouch/inpaint_lama.py`: đường vùng lớn **đã chia ô sẵn** — lõi `TILE_LOI = 512`
 * px xếp khít phủ hộp bao mặt nạ, lề ngữ cảnh `TILE_LE = 128`, ô «ngập mask» nới lề ×4 (cửa sổ
 * tối đa 1536 px). Nó làm việc THẲNG TRÊN VIEW của bản copy mà `healing.apply` sở hữu và chỉ
 * cấp phát từng cửa sổ một. ⇒ **Bộ nhớ của bước vá KHÔNG phụ thuộc khổ ảnh** — 60 MP không làm
 * nó to hơn 24 MP. Không có ngưỡng RAM nào để rào.
 *
 * Thứ **thật sự** lớn theo khổ ảnh là **THỜI GIAN**, và nó tỉ lệ với **số Ô**, tức với DIỆN TÍCH
 * MẶT NẠ tính bằng pixel thật — không phải với số MP của ảnh. Nên cái phải nói ra màn hình là
 * **số Ô và số giây**, và phải nói TRƯỚC cú bấm — `uocLuong()` dưới đây tính đúng con số đó, lấy
 * đơn giá từ chính `GET /heal/cost` của engine (`lib/healCost.ts`), không chép hằng số vào UI.
 *
 * **ĐO THẬT, 31/08, máy này** (script đo một lượt lúc dựng tính năng — không còn bàn đo trong
 * kho; chạy thẳng `healing.apply` với đúng payload lối vào này gửi — nét rà `mode:'ai'`, `radius` 0,02):
 *
 * | khổ ảnh | mặt nạ | thời gian | Ô | đỉnh RSS | RSS bước vá cộng thêm |
 * |---|---|---|---|---|---|
 * | 12,0 MP  (4000×3000) | 20 % ngang | 3,43 s | 2  | 1,32 GB | +0,97 GB *(nạp model, lượt đầu)* |
 * | 44,8 MP  (8192×5464) | 20 % ngang | 4,24 s | 4  | 2,14 GB | **+0,06 GB** |
 * | 60,2 MP  (9504×6336) | 20 % ngang | 5,37 s | 5  | 3,15 GB | **+0,00 GB** |
 * | 60,2 MP  (9504×6336) | 50 % ngang | 11,97 s | 11 | 3,90 GB | **+0,00 GB** |
 *
 * Ba điều đọc ra được, và cả ba đều là câu trả lời cho «45–60 MP có chịu nổi không»:
 *   · **CHỊU ĐƯỢC.** Bước vá cộng thêm **0 GB** ở 44,8 và 60,2 MP — đúng như đường Ô hứa. Đỉnh
 *     RSS tăng theo khổ là do **khung ảnh** (60 MP float32 = 722 MB một bản, `apply` copy một
 *     bản), không do bộ vá. **Không phải chia ô thêm gì cả — engine đã chia sẵn.**
 *   · thời gian đi theo **số Ô**, không theo MP: 60,2 MP mà quét hẹp còn nhanh hơn nhiều so với
 *     cùng ảnh quét rộng (5,37 s / 5 Ô so với 11,97 s / 11 Ô) ⇒ **~1,1 s một Ô trên máy này**;
 *   · **công thức Ô của `uocLuong()` khớp ĐÚNG số Ô engine chạy**: phép đo cuối cùng ra 11 Ô,
 *     `ceil(5132/512) × ceil(380/512)` = 11 × 1 = 11. Đây là đối chứng cho cái đồng hồ.
 *
 * ⚠️ Một lệch phải khai: đơn giá `/heal/cost` là giá **một NÉT** (`TYPICAL_MS = 2082`), còn đo
 * được ở trên là **~1 100 ms một Ô**. Nhân đơn giá nét với số Ô nên **đoán DƯ khoảng 2 lần**.
 * Giữ nguyên vì lệch theo chiều an toàn: hứa lâu rồi xong sớm thì không ai mất gì, hứa nhanh rồi
 * bắt ngồi đợi gấp đôi mới là lời nói dối. Ngày muốn chính xác thì engine phải trả một đơn giá
 * THEO Ô — đó là một dòng trong `cost_estimate`, không phải một mũi.
 *
 * ==========================================================================================
 * HUỶ GIỮA CHỪNG — §N6, VÀ VÌ SAO BẢN THỨ NĂM CỦA LỖI ẤY KHÔNG ĐẺ RA ĐƯỢC Ở ĐÂY
 * ==========================================================================================
 * Hình dạng của lỗi: có một khoảnh giữa «người dùng bấm Chạy» và «việc có id trong sổ», và mọi
 * cú Huỷ rơi vào khoảnh ấy **biến mất không dấu vết**. Hôm 30/08 đã đóng BỐN bản sao của nó.
 *
 * Ở đây khoảnh ấy **không tồn tại**, và đó là một tính chất của mã chứ không phải một lời hứa:
 *   · **Luật 1 (thứ tự)** — `_luot` được cấp và `_dangChay` được ghi **đồng bộ, trong cùng nhịp
 *     với cú bấm**, TRƯỚC mọi `await`. JavaScript một luồng ⇒ không có cú Huỷ nào chen được vào
 *     giữa hai dòng ấy.
 *   · **Luật 7 (bia mộ là SỐ ĐÁNH DẤU LƯỢT, không phải cờ boolean)** — `_biaMo` giữ số lượt bị
 *     huỷ mới nhất. Huỷ lô A rồi chạy lô B thì B mang số lớn hơn nên không dính bia mộ của A.
 *     Một `boolean` trả lời được «có đang chạy không» nhưng không trả lời được «CỦA AI».
 *   · **Luật 2 (hai đường huỷ, một bia mộ)** — `huy()` cắm bia mộ **kể cả khi `_dangChay` đang
 *     `null`** (`_luot + 1`): một cú Huỷ đến trước cả lượt chạy vẫn giết đúng lượt kế. Đây là
 *     «chỗ cắm bia mộ khi việc chưa kịp có id» mà §N6-quater đòi.
 *   · **Luật 9 (khoảnh chưa có id phải CÔNG BỐ RA NGOÀI)** — `dangChay()` bật ngay từ nhịp bấm,
 *     nên nút Huỷ hiện ra từ đó, không phải từ lúc engine trả dòng đầu tiên.
 *   · Sau **MỖI** `await` là một cửa `_biBo(myLuot)`. Cửa cuối cùng đứng SAU khi file tạm đã hạ
 *     cánh — huỷ ở đúng khe đó thì file tạm bị **xoá ngay**, không để lại rác không ai biết.
 *
 * MỘT ĐIỀU PHẢI NÓI THẲNG, KHÔNG GIẤU: `/preview` của engine là một request ĐỒNG BỘ. Cắt
 * `AbortSignal` làm app thôi chờ **ngay lập tức**, nhưng luồng request bên engine vẫn chạy nốt
 * lượt vá đang dở rồi mới rảnh. Không có cờ huỷ nào trong hợp đồng ấy để bấm. Nên câu trên màn
 * hình phải nói đúng chừng đó — xem khoá `huyNoiGi` bên `AiPanel`. Bịa ra «đã dừng engine» là
 * một lời nói dối mà người dùng sẽ đo được bằng quạt máy.
 */
import React from 'react';

import type { HealStrokeAny } from './healTools';
import type { LocalMaskStroke } from './types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HẰNG SỐ CỦA HỢP ĐỒNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `group` DÀNH RIÊNG cho cọ của tab AI.
 *
 * Không phải một `GroupDef.id` có thật, và đó là cả điểm: `MaskOverlay` chỉ dùng `group` để lọc
 * «nét nào của nhóm đang cầm» và để chốt vào nét lúc nhả tay. Vỏ app cắt đường ghi sang sổ của
 * file này TRƯỚC khi nét chạm `params.local.strokes`, nên chuỗi này không bao giờ rời khỏi phiên.
 * Tiền tố `ai:` để một `GroupDef.id` mai sau không thể tình cờ trùng.
 */
export const AI_ERASE_GROUP = 'ai:erase';

/**
 * Cạnh Ô LÕI của đường vá vùng lớn, pixel ảnh thật — **gương của `inpaint_lama.TILE_LOI`**.
 *
 * Chép một hằng số của engine sang app luôn là một món nợ, nên nó được khai ở đây kèm chủ nợ:
 * số này CHỈ dùng để ước lượng «bao nhiêu Ô, bao nhiêu giây» cho người dùng đọc trước khi bấm.
 * Nó KHÔNG điều khiển gì bên engine. Engine đổi 512 mà quên chỗ này thì hậu quả lớn nhất là
 * đồng hồ đoán lệch — không phải một tấm ảnh sai.
 */
export const O_LOI_PX = 512;

/**
 * Trên bao nhiêu Ô thì màn hình phải nói trước một câu cảnh báo.
 *
 * 12 Ô ≈ 25 giây theo đơn giá điển hình của engine (`inpaint_lama.TYPICAL_MS = 2082`). Dưới mức
 * đó là một khoảng chờ người ta ngồi đợi được; trên mức đó mà không báo trước thì đúng là «bấm
 * rồi chờ vô vọng». Ngưỡng này là một lựa chọn về giao diện, không phải một giới hạn kỹ thuật —
 * KHÔNG có ngưỡng kỹ thuật nào ở đây (xem khối 45–60 MP đầu file).
 */
export const NGUONG_CANH_BAO_O = 12;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHẦN THUẦN — gọt mặt nạ, ước lượng. Không `fetch`, không `invoke`, không DOM.
   Gate `check:ai:vedia` chạy thẳng bốn hàm dưới đây.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Khổ khung ở ĐỘ PHÂN GIẢI THẬT. Cần cả hai cạnh vì `radius` tỉ lệ theo CẠNH DÀI còn `points`
 *  tỉ lệ theo cạnh tương ứng — trộn hai quy ước là lệch mặt nạ theo tỉ lệ khung. */
export interface KhoKhung {
  w: number;
  h: number;
}

/** Hộp bao của một mặt nạ, pixel ảnh thật. `null` = không có gì để vá. */
export interface HopBao {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Gọt nét TÔ BỚT khỏi nét TÔ THÊM, trả danh sách CHỈ-TÔ-THÊM.
 *
 * Một chấm của nét tô thêm bị bỏ khi tâm nó nằm trong lòng một nét tô bớt (khoảng cách tới một
 * chấm của nét bớt ≤ bán kính nét bớt). Đoạn còn lại bị cắt rời thì tách thành nhiều nét — nếu
 * nối thẳng hai đầu qua chỗ vừa gọt thì cái gạch nối ấy chính là phần vừa bị xoá, vẽ lại.
 *
 * Chấm lẻ (một chấm sống sót giữa hai chấm bị gọt) vẫn giữ: `healing.usable` nhận «hai toạ độ»,
 * tức MỘT chấm, là một nét hợp lệ — một cú bấm vá đúng một chấm.
 *
 * Làm việc trong PIXEL ẢNH THẬT: `points` tỉ lệ theo cạnh tương ứng nên chúng méo theo khung,
 * còn `radius` tỉ lệ theo cạnh dài. So trong hệ tỉ lệ là so hai đơn vị khác nhau.
 */
export function gotMatNa(
  strokes: readonly LocalMaskStroke[],
  kho: KhoKhung,
): LocalMaskStroke[] {
  const canhDai = Math.max(kho.w, kho.h);
  const bat = strokes.filter((s) => s.enabled !== false);
  const them = bat.filter((s) => !s.erase);
  const bot = bat.filter((s) => s.erase);
  if (bot.length === 0) return [...them];

  /* Chấm tẩy, đã đổi sang pixel, kèm bán kính bình phương — tránh `sqrt` trong vòng trong. */
  const tay: Array<{ x: number; y: number; r2: number }> = [];
  for (const s of bot) {
    const r = s.radius * canhDai;
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      tay.push({ x: s.points[i] * kho.w, y: s.points[i + 1] * kho.h, r2: r * r });
    }
  }

  const ra: LocalMaskStroke[] = [];
  for (const s of them) {
    let dang: number[] = [];
    const chot = (): void => {
      if (dang.length >= 2) ra.push({ ...s, points: dang });
      dang = [];
    };
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      const px = s.points[i] * kho.w;
      const py = s.points[i + 1] * kho.h;
      const biTay = tay.some((t) => {
        const dx = px - t.x;
        const dy = py - t.y;
        return dx * dx + dy * dy <= t.r2;
      });
      if (biTay) chot();
      else dang.push(s.points[i], s.points[i + 1]);
    }
    chot();
  }
  return ra;
}

/**
 * Nét cọ (đã gọt) → nét vá của hợp đồng engine.
 *
 * `mode: 'ai'` — lý do đầy đủ ở điều 2 của khối đầu file. `group`/`erase` bị bỏ lại: hợp đồng
 * `HealStrokeAny` không có hai trường ấy, và nhét thừa vào một payload engine đọc bằng
 * `getattr` là gieo một trường không ai đọc mà ai cũng phải đoán nghĩa.
 */
export function thanhNetVa(strokes: readonly LocalMaskStroke[]): HealStrokeAny[] {
  return strokes
    .filter((s) => s.points.length >= 2 && s.radius > 0)
    .map((s) => ({ mode: 'ai' as const, radius: s.radius, points: [...s.points], enabled: true }));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỘP DÒ ĐƯỢC → NÉT CỌ (04/09, mũi DÒ VẬT THỂ)
   ══════════════════════════════════════════════════════════════════════════════════════════
   VÌ SAO ĐỔ VÀO ĐÚNG SỔ NÉT NÀY chứ không dựng một đường xoá thứ hai: cú bấm «Xoá vật thể»,
   phép gọt tô-bớt, đồng hồ ước lượng, bia mộ huỷ, đường ghi kết quả ra đĩa — cả sáu thứ ấy đã
   có và đã được canh bằng gate. Một hộp YOLOX chỉ là một cách ĐIỀN SẴN thứ mà cây cọ vẫn điền
   bằng tay, nên nó phải kết thúc ở cùng chỗ: `datNet()`. Sau khi điền, mọi thứ phía sau không
   biết — và không cần biết — nét ấy do tay hay do máy vẽ ra.

   VÌ SAO KHÔNG THÊM MỘT `mode` MẶT NẠ HÌNH CHỮ NHẬT CHO ENGINE: hợp đồng `HealStrokeAny` hôm
   nay có `ai` (đường rà) và `nen` (đa giác kín). Thêm dạng thứ ba là sửa engine, mà **payload
   engine đóng gói cũ hơn mã** — đúng lối (a) mà khối «TÔ BỚT» ở trên đã loại một lần: tính năng
   sẽ chết câm trên máy Đại ca. Lấp hộp bằng những nét ngang là làm cùng một việc với hợp đồng
   ĐANG CHẠY.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * NỞ hộp trước khi lấp, tính theo cạnh NGẮN của hộp, kẹp trong `[2 px, 48 px]`.
 *
 * Không phải một con số cho đẹp: hộp của một bộ dò ôm lấy VẬT, còn thứ phải xoá là vật CỘNG cái
 * bóng và cái viền nhoè của nó. Vá đúng khít hộp để lại một đường viền ma quanh chỗ vừa vá —
 * đúng loại lỗi mà mắt thấy ngay còn phép đo thì không. Kẹp trần 48 px để trên ảnh 45 MP nó
 * không nuốt luôn nửa mét nền quanh người.
 */
export const NO_HOP = 0.04;
export const NO_HOP_TOI_THIEU_PX = 2;
export const NO_HOP_TOI_DA_PX = 48;

/** Bề rộng dải mục tiêu của mỗi nét lấp, px. Cạnh nào cao hơn thì chia thành nhiều nét. */
export const DAI_LAP_PX = 128;
/** Trần số nét cho MỘT hộp — một người choán khung trên ảnh 45 MP không được đẻ ra 60 nét. */
export const SO_NET_TOI_DA = 24;
/**
 * Trần số CHẤM trên một nét lấp. Xem khối ngay dưới về việc vì sao nét máy sinh phải có nhiều
 * chấm chứ không phải hai. Trần để một hộp rộng 8000 px với cọ nhỏ không đẻ ra vài nghìn chấm
 * phải đi qua JSON mỗi lượt `/preview`.
 */
export const SO_CHAM_TOI_DA = 256;

/**
 * Một hộp dò được (tỉ lệ `[x, y, w, h]` 0..1) → những nét cọ lấp kín nó.
 *
 * LẤP BẰNG NHỮNG NÉT NGANG, không phải một nét viền: engine vẽ một DẢI bề rộng `2r` dọc theo
 * đường đi (`healing._stroke_mask` dùng `cv2.polylines`), nên một nét chạy vòng quanh hộp chỉ vá
 * đúng cái vòng ấy và để nguyên ruột — đúng cái bẫy mà `_patch_mask` ở engine đã ghi lại.
 *
 * Bán kính chọn để `2r × số nét` phủ vừa đúng chiều cao hộp — không chồng thừa (chồng thừa không
 * sai kết quả, nhưng làm hộp bao lớn hơn cần và đội số Ô LaMa lên). Hai đầu mỗi nét THỤT VÀO
 * đúng `r` để đầu tròn của nét dừng ở mép hộp thay vì lòi ra thêm một bán kính.
 *
 * Hệ quả hình học phải khai: mặt nạ ra là một hình chữ nhật **BO GÓC** (bốn góc hụt đi ~`r`),
 * không phải hình chữ nhật sắc cạnh. Đó là phía đúng — góc hộp của một bộ dò gần như luôn là
 * nền, và vá thừa nền là vá thừa thật.
 *
 * Trả mảng RỖNG khi hộp mỏng hơn 2 px sau khi kẹp vào khung: không có gì để vá, và một nét rỗng
 * đi tiếp sẽ bị `healing.usable` loại trong im lặng ở tận engine.
 */
export function netTuHop(
  hopTyLe: readonly [number, number, number, number],
  kho: KhoKhung,
): LocalMaskStroke[] {
  const canhDai = Math.max(kho.w, kho.h);
  if (canhDai <= 0) return [];

  /* Sang pixel, nở, rồi kẹp vào khung — theo đúng thứ tự ấy: nở trước rồi kẹp thì phần nở tràn
     ra ngoài ảnh bị cắt gọn; kẹp trước rồi nở lại đẩy mặt nạ ra ngoài khung. */
  const le = Math.max(NO_HOP_TOI_THIEU_PX,
    Math.min(NO_HOP_TOI_DA_PX, NO_HOP * Math.min(hopTyLe[2] * kho.w, hopTyLe[3] * kho.h)));
  const x0 = Math.max(0, hopTyLe[0] * kho.w - le);
  const y0 = Math.max(0, hopTyLe[1] * kho.h - le);
  const x1 = Math.min(kho.w, (hopTyLe[0] + hopTyLe[2]) * kho.w + le);
  const y1 = Math.min(kho.h, (hopTyLe[1] + hopTyLe[3]) * kho.h + le);
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw < 2 || bh < 2) return [];

  const soNet = Math.max(1, Math.min(SO_NET_TOI_DA, Math.ceil(bh / DAI_LAP_PX)));
  const r = bh / (2 * soNet);
  const banKinh = r / canhDai;

  /* Hộp hẹp hơn một đường kính cọ ⇒ không còn chỗ thụt vào; nét co về một CHẤM giữa hộp.
     `healing.usable` nhận một chấm là nét hợp lệ (một cú bấm vá đúng một chấm), nên đây là ca
     hợp lệ chứ không phải ca phải chặn. */
  const traiPx = bw > 2 * r ? x0 + r : (x0 + x1) / 2;
  const phaiPx = bw > 2 * r ? x1 - r : (x0 + x1) / 2;

  /**
   * RẢI CHẤM DỌC NÉT, KHÔNG PHẢI HAI ĐẦU — và đây là một lỗi ĐÃ ĐO ĐƯỢC, không phải một phòng xa.
   *
   * Bản đầu của hàm này trả đúng hai chấm mỗi nét (đầu và cuối). Engine vẫn vá đúng — nó nối
   * `cv2.polylines` qua hai chấm ấy thành một dải liền. Nhưng `gotMatNa` ở trên gọt TÔ BỚT theo
   * **tâm từng chấm**, nên một nét cọ tô bớt quét vào GIỮA vùng vừa điền không tìm thấy chấm nào
   * để xoá: đo ngay bằng hộp `[0,4 0,4 0,2 0,2]` trên khung 4000×3000 — 6 nét vào, tô bớt đúng
   * tâm hộp, **6 nét ra, không suy suyển**. Mắt thấy lớp phủ có vệt tẩy, engine vá y nguyên.
   * Đúng loại hỏng im lặng tệ nhất: người dùng làm đúng, màn hình gật đầu, kết quả cãi lại.
   *
   * Rải chấm cách nhau đúng `r` px trả cho nét máy sinh cùng MẬT ĐỘ mà một nét tay có (`MaskOverlay`
   * lấy mẫu theo đường kéo), nên phép gọt làm việc như nhau trên cả hai. Chấm thẳng hàng nên
   * `polylines` vẽ ra đúng cái dải cũ — không đổi một pixel nào của kết quả vá.
   */
  const dai = phaiPx - traiPx;
  const soDoan = Math.max(1, Math.min(SO_CHAM_TOI_DA - 1, Math.ceil(dai / Math.max(1, r))));

  const net: LocalMaskStroke[] = [];
  for (let i = 0; i < soNet; i += 1) {
    const y = (y0 + r + i * 2 * r) / kho.h;
    const cham: number[] = [];
    for (let j = 0; j <= soDoan; j += 1) {
      cham.push((traiPx + (dai * j) / soDoan) / kho.w, y);
    }
    net.push({
      group: AI_ERASE_GROUP,
      radius: banKinh,
      points: cham,
      enabled: true,
      erase: false,
    });
  }
  return net;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẶT NẠ SAM → NÉT CỌ (04/09 chiều, mũi CHỌN VÙNG)
   ══════════════════════════════════════════════════════════════════════════════════════════
   CÙNG CỬA, KHÁC HÌNH. `netTuHop` ở trên lấp một hình chữ nhật; hàm dưới lấp một mặt nạ ôm sát
   vật mà engine trả về dưới dạng **những dải ngang** (`retouch/segment_anything.py`, khối «MẶT
   NẠ → DẢI NGANG»). Cả hai kết thúc ở đúng một chỗ — `datNet()` — và mọi thứ phía sau (gọt tô
   bớt, đồng hồ ước lượng, cú bấm «Xoá vật thể», đường ghi kết quả) không biết, và không cần
   biết, nét ấy do tay, do hộp, hay do mặt nạ vẽ ra.

   VÌ SAO ENGINE TRẢ DẢI NGANG chứ không trả đa giác viền: engine vá vẽ một DẢI bề rộng `2r` dọc
   đường đi (`cv2.polylines`), nên một đường viền chạy quanh vật chỉ vá đúng cái viền và để
   nguyên ruột. Dải ngang là hình đúng của thứ đang có.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một dải ngang từ engine: `[y tâm, x trái, x phải]`, chuẩn hoá 0..1 theo khung ảnh. */
export type DaiNgang = readonly [number, number, number];

/**
 * Dải ngang của engine → nét cọ.
 *
 * `cao` là chiều cao MỘT LÀN, chuẩn hoá theo **cạnh dài** — cùng đơn vị `LocalMaskStroke.radius`,
 * nên bán kính nét là đúng `cao / 2` và không có phép đổi hệ nào ở đây để mà sai.
 *
 * BA THỨ CHÉP NGUYÊN TỪ `netTuHop`, mỗi thứ một lý do đã trả giá:
 *   · **thụt hai đầu vào đúng `r`** để đầu tròn của nét dừng ở mép dải thay vì lòi ra thêm một
 *     bán kính — nếu không, mặt nạ ôm sát vừa nhận được lại phình ra ở mọi mép trái/phải;
 *   · **rải chấm cách nhau `r` px**, không phải hai chấm đầu–cuối: `gotMatNa` gọt tô bớt theo
 *     TÂM TỪNG CHẤM, nên nét hai chấm là nét mà cọ tô bớt quét vào giữa **không xoá được gì**
 *     (đo được, xem khối `netTuHop`). Mặt nạ máy sinh phải có cùng mật độ chấm với nét tay;
 *   · **trần `SO_CHAM_TOI_DA` chấm/nét** để một dải dài 8000 px với làn mỏng không đẻ ra vài
 *     nghìn chấm phải đi qua JSON mỗi lượt.
 *
 * Dải hẹp hơn một đường kính cọ ⇒ nét co về MỘT chấm giữa dải — `healing.usable` nhận một chấm
 * là nét hợp lệ, nên đây là ca hợp lệ chứ không phải ca phải chặn.
 */
export function netTuDai(
  dai: readonly DaiNgang[],
  cao: number,
  kho: KhoKhung,
): LocalMaskStroke[] {
  const canhDai = Math.max(kho.w, kho.h);
  if (canhDai <= 0 || cao <= 0) return [];
  const banKinh = cao / 2;
  const r = banKinh * canhDai;
  if (r < 0.5) return [];

  const net: LocalMaskStroke[] = [];
  for (const [y, x0, x1] of dai) {
    const traiGoc = Math.max(0, Math.min(kho.w, x0 * kho.w));
    const phaiGoc = Math.max(0, Math.min(kho.w, x1 * kho.w));
    const rong = phaiGoc - traiGoc;
    if (rong < 1) continue;
    const trai = rong > 2 * r ? traiGoc + r : (traiGoc + phaiGoc) / 2;
    const phai = rong > 2 * r ? phaiGoc - r : (traiGoc + phaiGoc) / 2;
    const dong = y * kho.h;
    const soDoan = Math.max(1, Math.min(SO_CHAM_TOI_DA - 1, Math.ceil((phai - trai) / r)));
    const cham: number[] = [];
    for (let j = 0; j <= soDoan; j += 1) {
      cham.push((trai + ((phai - trai) * j) / soDoan) / kho.w, dong / kho.h);
    }
    net.push({
      group: AI_ERASE_GROUP,
      radius: banKinh,
      points: cham,
      enabled: true,
      erase: false,
    });
  }
  return net;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHIÊN «CHỈ ĐỂ CHỌN» — sổ ở TẦNG MODULE, không ở trong React
   ══════════════════════════════════════════════════════════════════════════════════════════
   CÙNG LÝ DO `_anhCuaNet`: panel bị gỡ khỏi cây mỗi lần Đại ca rời tab AI, nên một `useState`
   sẽ quên mất «những chấm đã chỉ» và «phần nét nào là do SAM lấp» ngay giữa lúc đang tinh chỉnh
   — rồi cú bấm kế tiếp sẽ đem chính đám nét lấp ấy ra làm gợi ý mới, tức là một mặt nạ tự ăn
   chính nó.

   HAI SỔ, VÀ CHÚNG TRẢ LỜI HAI CÂU KHÁC NHAU:
     `_chamSam` — những chấm ĐÃ CHỈ (dương/âm). Gửi lại NGUYÊN CỤM cho engine mỗi lượt vì SAM
                  không có trạng thái: nó nhận cả cụm gợi ý và trả một mặt nạ, không nhận «thêm
                  một chấm nữa vào cái vừa rồi».
     `_lapSam`  — đúng những đối tượng nét mà lượt lấp gần nhất sinh ra. Giữ theo THAM CHIẾU chứ
                  không theo chỉ số: cây cọ chèn nét vào cuối mảng, và một chỉ số sẽ trượt ngay
                  lần Đại ca vẽ thêm.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một chấm gợi ý. `duong = false` là chấm ÂM — «không phải cái này». */
export interface ChamSam {
  readonly x: number;
  readonly y: number;
  readonly duong: boolean;
}

/** Trần số chấm gửi đi. Quá 12 chấm thì vấn đề không còn là gợi ý nữa mà là cây cọ. */
export const SO_CHAM_SAM_TOI_DA = 12;

let _chamSam: ChamSam[] = [];
let _lapSam: readonly LocalMaskStroke[] = [];

/** Tâm một nét, chuẩn hoá 0..1. Một cú chấm là một nét hai toạ độ, nên tâm CHÍNH LÀ chỗ bấm. */
function _tamNet(s: LocalMaskStroke): ChamSam | null {
  const n = Math.floor(s.points.length / 2);
  if (n < 1) return null;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i += 1) {
    sx += s.points[i * 2];
    sy += s.points[i * 2 + 1];
  }
  return { x: sx / n, y: sy / n, duong: !s.erase };
}

/**
 * NUỐT những nét VỪA VẼ thành chấm gợi ý, trả cả cụm chấm đã tích luỹ.
 *
 * «Vừa vẽ» = mọi nét KHÔNG thuộc lượt lấp gần nhất. Nét tô thêm thành chấm DƯƠNG, nét tô bớt
 * thành chấm ÂM — đúng nghĩa mà cây cọ vốn đã mang, nên không phải dạy Đại ca một quy ước thứ hai.
 *
 * Nét chỉ là NGÓN TAY CHỈ, không phải mặt nạ: chúng bị xoá khỏi sổ nét ngay ở `datLapSam` bên
 * dưới. Để lại một chấm cọ trong mặt nạ là vá thừa đúng chỗ vừa chỉ.
 */
export function hutCham(strokes: readonly LocalMaskStroke[]): ChamSam[] {
  const cu = new Set(_lapSam);
  /* Nét của VẬT THỂ ĐANG CHỌN cũng không phải ngón tay chỉ (05/09, §1.4): chúng là mặt nạ máy
     sinh (9–24 nét ngang cho một hộp), và rút tâm chúng thành chấm là gửi SAM một cột chấm dọc
     giữa điện thoại — đo được: phương án «to nhất» khi ấy là thân người (23,7 % khung). */
  for (const v of _vatThe) for (const s of v.net) cu.add(s);
  for (const s of strokes) {
    if (cu.has(s)) continue;
    const c = _tamNet(s);
    if (c) _chamSam.push(c);
  }
  if (_chamSam.length > SO_CHAM_SAM_TOI_DA) {
    // Giữ chấm MỚI NHẤT: chấm cũ là ý cũ, và một cụm quá dài thì chấm đầu tiên gần như chắc
    // chắn đã bị chính những chấm sau phủ định.
    _chamSam = _chamSam.slice(-SO_CHAM_SAM_TOI_DA);
  }
  return [..._chamSam];
}

export function docChamSam(): ChamSam[] {
  return [..._chamSam];
}

/**
 * Đặt phần lấp mới, XOÁ sạch nét cũ. Sổ nét sau lời gọi này chỉ còn mặt nạ SAM vừa trả.
 *
 * VÌ SAO THAY CHỨ KHÔNG CỘNG DỒN (ngược `netTuHop` của mũi YOLOX): ở đấy mỗi cú bấm là một VẬT
 * KHÁC (ba người lạ thì bấm ba lần, cộng dồn là đúng); ở đây mỗi cú bấm là **cùng một vật, nói
 * rõ hơn** — cộng dồn là chồng mặt nạ cũ lên mặt nạ vừa gọt và làm cả phép tinh chỉnh thành vô
 * nghĩa.
 */
export function datLapSam(net: LocalMaskStroke[]): void {
  _lapSam = net;
  /* GIỮ nét của vật thể đang chọn (05/09): chúng không phải chấm chỉ, và xoá chúng ở đây là
     danh sách vẫn tích «đã chọn» trong khi mặt nạ trên canvas đã mất — đúng lỗi lệch ba nơi mà
     §1.4 kể. Chỉ đám chấm tay và phần lấp SAM cũ mới bị thay. */
  const giu = new Set<LocalMaskStroke>();
  for (const v of _vatThe) for (const s of v.net) giu.add(s);
  _banNet([..._net.filter((s) => giu.has(s)), ...net]);
}

/** Kết thúc phiên chỉ-chọn: quên chấm và quên phần lấp, GIỮ NGUYÊN nét đang có. */
export function xongPhienSam(): void {
  _chamSam = [];
  _lapSam = [];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ VẬT THỂ ĐANG CHỌN (05/09 — FEEDBACK §1.4 «chọn điện thoại, xoá cả người»)
   ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT NGUỒN SỰ THẬT cho ba thứ trước đây là ba phép tính: dòng đang tích trong danh sách ·
   vùng đang phủ trên canvas · mặt nạ gửi sang «Xoá vật thể». Trước 05/09 danh sách hộp là
   những nút ghost KHÔNG có trạng thái — mỗi cú bấm đổ thêm nét vào sổ, bấm «person» rồi bấm
   «cell phone» là mặt nạ hợp của cả hai mà màn hình không nói. Nay mỗi vật thể đang chọn giữ
   ĐÚNG những đối tượng nét của nó (theo THAM CHIẾU, cùng lẽ `_lapSam`): bỏ chọn là rút đúng
   những nét ấy ra, canvas và nút Xoá đọc cùng một sổ nét, nên không thể lệch nhau.

   Sống ở tầng module, không trong React, cùng lý do `_chamSam`: panel bị gỡ khỏi cây mỗi lần
   rời tab AI, và một vật thể «đang chọn» quên mất mình sau một cú đổi tab là một mặt nạ mồ côi.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một hộp bộ dò trả về — bản sao CẤU TRÚC của `DetectBox` (`lib/api.ts`), khai tại chỗ vì file
 * này cố ý KHÔNG import `./api` (lý do ở đầu `aiEraseCua.ts`: gate nạp thẳng file này bằng `tsx`).
 */
export interface HopDo {
  readonly lopId: number;
  readonly lop: string;
  readonly lopVi: string;
  readonly diem: number;
  readonly hopTyLe: readonly [number, number, number, number];
  readonly dienTich: number;
  /** Có = hộp đến từ đường DÒ THEO MÔ TẢ (`/ground`, 05/09): cụm chữ Đại ca đã gõ. Vắng = hộp
   *  YOLOX 80 lớp. Hai nguồn đổ vào CÙNG một danh sách và cùng một sổ chọn — trường này chỉ để
   *  mỗi nút «Dò» thay ĐÚNG phần của mình, không xoá phần của nút kia. */
  readonly moTa?: string;
}

/**
 * Trộn kết quả của MỘT nguồn vào danh sách hộp đang có: hộp cũ cùng nguồn rút ra, hộp mới đổ
 * vào, rồi sắp lại theo diện tích giảm dần (cùng thứ tự engine trả). `theoMoTa=false` = lượt
 * YOLOX vừa về ⇒ giữ hộp theo mô tả; `true` = lượt theo mô tả vừa về ⇒ giữ hộp YOLOX.
 */
export function tronHopDo(
  cu: readonly HopDo[] | null,
  moi: readonly HopDo[],
  theoMoTa: boolean,
): HopDo[] {
  const giu = (cu ?? []).filter((b) => (b.moTa !== undefined) !== theoMoTa);
  return [...giu, ...moi].sort((a, b) => b.dienTich - a.dienTich);
}

/** Khoá ổn định của một hộp trong MỘT lượt dò: lớp + toạ độ. Chỉ số mảng thì trượt khi sắp lại. */
export function idVatThe(b: HopDo): string {
  return `${b.lopId}:${b.hopTyLe.map((v) => v.toFixed(4)).join(',')}`;
}

export interface VatTheChon {
  readonly id: string;
  readonly hop: HopDo;
  /** ĐÚNG những đối tượng nét của vật này đang nằm trong sổ nét — giữ theo THAM CHIẾU. */
  readonly net: readonly LocalMaskStroke[];
  /** `'sam'` = mặt nạ ôm sát vật (SAM nhận HỘP làm gợi ý) · `'hop'` = lấp cả hộp chữ nhật. */
  readonly nguon: 'sam' | 'hop';
}

let _vatThe: readonly VatTheChon[] = [];
let _hoverVatThe: string | null = null;
/** Kết quả dò gần nhất, khoá theo ẢNH — đổi ảnh là danh sách tự thành `null`, không cần dọn. */
let _hopDo: { readonly anh: string; readonly hop: readonly HopDo[] } | null = null;
const _vatTheNghe = new Set<() => void>();

function _baoVatThe(): void {
  for (const l of _vatTheNghe) l();
}
function _ngheVatThe(l: () => void): () => void {
  _vatTheNghe.add(l);
  return () => _vatTheNghe.delete(l);
}

/** Chọn (hoặc THAY mặt nạ của) một vật thể: nét cũ của cùng id rút ra, nét mới đổ vào. */
export function chonVatThe(vt: VatTheChon): void {
  const cu = _vatThe.find((v) => v.id === vt.id);
  const bo = new Set(cu?.net ?? []);
  _vatThe = [..._vatThe.filter((v) => v.id !== vt.id), vt];
  _banNet([..._net.filter((s) => !bo.has(s)), ...vt.net]);
  _baoVatThe();
}

/** Bỏ chọn: rút ĐÚNG những nét của vật ấy, để nguyên nét tay và vật khác. */
export function boVatThe(id: string): void {
  const vt = _vatThe.find((v) => v.id === id);
  if (!vt) return;
  const bo = new Set(vt.net);
  _vatThe = _vatThe.filter((v) => v.id !== id);
  _banNet(_net.filter((s) => !bo.has(s)));
  _baoVatThe();
}

export function docVatTheChon(): readonly VatTheChon[] {
  return _vatThe;
}

export function useVatTheChon(): readonly VatTheChon[] {
  return React.useSyncExternalStore(_ngheVatThe, docVatTheChon, docVatTheChon);
}

/** Dòng đang rê chuột trong danh sách — canvas nhấn hộp ấy. `null` = không dòng nào. */
export function datHoverVatThe(id: string | null): void {
  if (_hoverVatThe === id) return;
  _hoverVatThe = id;
  _baoVatThe();
}

export function docHoverVatThe(): string | null {
  return _hoverVatThe;
}

export function useHoverVatThe(): string | null {
  return React.useSyncExternalStore(_ngheVatThe, docHoverVatThe, docHoverVatThe);
}

/** Ghi kết quả dò cho MỘT ảnh. `null` = xoá. */
export function datHopDo(anh: string, hop: readonly HopDo[] | null): void {
  _hopDo = hop ? { anh, hop } : null;
  _baoVatThe();
}

export function docHopDo(anh: string | null): readonly HopDo[] | null {
  return _hopDo !== null && anh !== null && _hopDo.anh === anh ? _hopDo.hop : null;
}

export function useHopDo(anh: string | null): readonly HopDo[] | null {
  const doc = React.useCallback(() => docHopDo(anh), [anh]);
  return React.useSyncExternalStore(_ngheVatThe, doc, doc);
}

/**
 * Đếm nét TAY — nét không thuộc vật thể nào và không do SAM lấp. Mặc định chỉ đếm nét TÔ THÊM
 * (thứ sẽ bị xoá); `keCaBot = true` đếm cả nét tô bớt (với «Chỉ để chọn», chấm âm cũng là chỉ).
 */
export function demNetTay(strokes: readonly LocalMaskStroke[], keCaBot = false): number {
  const may = new Set<LocalMaskStroke>(_lapSam);
  for (const v of _vatThe) for (const s of v.net) may.add(s);
  let n = 0;
  for (const s of strokes) {
    if (may.has(s) || s.points.length < 2) continue;
    if (s.erase && !keCaBot) continue;
    n += 1;
  }
  return n;
}

/** Quên mọi vật thể đang chọn (KHÔNG chạm sổ nét — người gọi quyết chuyện ấy). */
function _quenVatThe(): void {
  if (_vatThe.length === 0 && _hoverVatThe === null) return;
  _vatThe = [];
  _hoverVatThe = null;
  _baoVatThe();
}

/**
 * Hộp bao mặt nạ ở pixel ảnh thật — nở ra theo bán kính cọ, vì mặt nạ là ĐƯỜNG RÀ NỞ chứ không
 * phải đường mảnh. Kẹp vào khung.
 */
export function hopBao(
  strokes: readonly LocalMaskStroke[],
  kho: KhoKhung,
): HopBao | null {
  const canhDai = Math.max(kho.w, kho.h);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of strokes) {
    if (s.points.length < 2) continue;
    const r = s.radius * canhDai;
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      const px = s.points[i] * kho.w;
      const py = s.points[i + 1] * kho.h;
      x0 = Math.min(x0, px - r);
      y0 = Math.min(y0, py - r);
      x1 = Math.max(x1, px + r);
      y1 = Math.max(y1, py + r);
    }
  }
  if (!Number.isFinite(x0)) return null;
  const cx0 = Math.max(0, Math.floor(x0));
  const cy0 = Math.max(0, Math.floor(y0));
  const cx1 = Math.min(kho.w, Math.ceil(x1));
  const cy1 = Math.min(kho.h, Math.ceil(y1));
  const w = Math.max(0, cx1 - cx0);
  const h = Math.max(0, cy1 - cy0);
  if (w === 0 || h === 0) return null;
  return { x: cx0, y: cy0, w, h };
}

/**
 * Đơn giá MỘT lượt LaMa + phí nạp, moi ra từ câu trả lời của `GET /heal/cost`.
 *
 * `cost_estimate` bên engine trả `next_ai_ms = phí_nạp + một_lượt` và một cờ `model_loaded` —
 * KHÔNG trả hai số ấy tách rời. Nên:
 *   · model đã nạp  ⇒ `next_ai_ms` CHÍNH LÀ giá một lượt, phí nạp bằng 0;
 *   · chưa nạp      ⇒ chỉ tách được khi phiên đã chạy ít nhất một lượt (`last_ai_ms > 0`);
 *     chưa chạy lần nào thì **không đoán** — trả `null` và màn hình bỏ phần giây, chỉ hiện số Ô.
 * Bịa một con số ở nhánh cuối là dựng lại đúng cái nút hứa 2,1 giây trên một máy chạy 5 giây mà
 * `lib/healCost.ts` đã gỡ đi một lần.
 */
export function donGiaTu(c: HealCostLike | null): { gia: number | null; nap: number } {
  if (!c || !c.model_available) return { gia: null, nap: 0 };
  if (c.model_loaded) return { gia: c.next_ai_ms, nap: 0 };
  if (c.last_ai_ms > 0) {
    return { gia: c.last_ai_ms, nap: Math.max(0, c.next_ai_ms - c.last_ai_ms) };
  }
  return { gia: null, nap: 0 };
}

/** Bốn trường của `HealCost` mà `donGiaTu` cần. Khai tại chỗ để file này KHÔNG import `./api`
 *  (lý do ở đầu `aiEraseCua.ts`: gate nạp thẳng file này bằng `tsx`). */
export interface HealCostLike {
  model_available: boolean;
  model_loaded: boolean;
  next_ai_ms: number;
  last_ai_ms: number;
}

/** Con số để nói ra màn hình TRƯỚC cú bấm. `ms === null` = engine chưa cho đơn giá nào. */
export interface UocLuong {
  /** Số Ô lõi 512 px phủ hộp bao — gương của cách `inpaint_lon_vao` xếp Ô. */
  o: number;
  /** Diện tích hộp bao, megapixel ảnh thật. Con số Đại ca đọc được bằng mắt. */
  mp: number;
  /** Dự báo mili giây, hoặc `null` khi engine không trả `/heal/cost`. */
  ms: number | null;
  /** Trên `NGUONG_CANH_BAO_O` — màn hình phải nói một câu trước. */
  lau: boolean;
}

/**
 * `donGiaMs` = giá MỘT lượt LaMa, lấy từ `/heal/cost`; `phiNapMs` = phí nạp model của lượt đầu
 * phiên (engine trả `model_loaded` để biết còn phải trả hay không).
 *
 * Đây là một **ước lượng thô và nó tự khai là thô**: `cost_estimate` bên engine đếm theo NÉT,
 * còn đường Ô chạy theo Ô, nên con số của engine là CẬN DƯỚI (chính chú thích của nó nói vậy).
 * Nhân theo số Ô là cách gần nhất còn lại mà không phải đo lại toàn bộ.
 */
export function uocLuong(
  box: HopBao | null,
  donGiaMs: number | null,
  phiNapMs = 0,
): UocLuong {
  if (!box) return { o: 0, mp: 0, ms: null, lau: false };
  const o = Math.max(1, Math.ceil(box.w / O_LOI_PX) * Math.ceil(box.h / O_LOI_PX));
  const mp = (box.w * box.h) / 1_000_000;
  const ms = donGiaMs === null ? null : Math.round(phiNapMs + o * donGiaMs);
  return { o, mp, ms, lau: o > NGUONG_CANH_BAO_O };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ NÉT CỌ CỦA PHIÊN — ngoài React, ngoài cây params (lý do ở khối đầu file)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

let _net: LocalMaskStroke[] = [];
const _netNghe = new Set<() => void>();

function _banNet(next: LocalMaskStroke[]): void {
  _net = next;
  for (const l of _netNghe) l();
}

export function datNet(next: LocalMaskStroke[]): void {
  _banNet(next);
  /* Cây cọ (undo một nét, tô bớt…) thay cả mảng. Vật thể nào KHÔNG CÒN một nét nào trong sổ thì
     coi như đã bỏ chọn — để dòng trong danh sách không tích một thứ canvas không còn. Còn một
     phần nét (Đại ca gọt bớt) thì vẫn là vật ấy, chỉ hẹp hơn. */
  if (_vatThe.length === 0) return;
  const con = new Set(next);
  const giu = _vatThe.filter((v) => v.net.some((s) => con.has(s)));
  if (giu.length !== _vatThe.length) {
    _vatThe = giu;
    _baoVatThe();
  }
}

export function xoaNet(): void {
  // Phiên chỉ-chọn đi theo: giữ lại đám chấm cũ sau khi Đại ca vừa xoá sạch nét là để cú bấm
  // «Chỉ để chọn» kế tiếp dựng lại đúng cái mặt nạ vừa bị xoá.
  xongPhienSam();
  // Vật thể đang chọn cũng đi theo (05/09): sổ nét rỗng mà danh sách còn tích là ba nơi lệch nhau.
  _quenVatThe();
  _banNet([]);
}

export function docNet(): LocalMaskStroke[] {
  return _net;
}

function _ngheNet(l: () => void): () => void {
  _netNghe.add(l);
  return () => _netNghe.delete(l);
}

/** Nét cọ đang có, đọc từ bất kỳ component nào. Sống sót qua đổi tab vì nó không ở trong React. */
export function useAiEraseStrokes(): LocalMaskStroke[] {
  return React.useSyncExternalStore(_ngheNet, docNet, docNet);
}

/**
 * Ảnh mà đám nét hiện tại được vẽ LÊN. Sống ở tầng module chứ không phải trong React, và đó là
 * cả điểm: panel bị gỡ khỏi cây mỗi lần Đại ca rời tab AI, nên một `useRef` sẽ quên mất ảnh cũ
 * và không cách nào biết mình vừa đổi ảnh trong lúc đang bị gỡ.
 */
let _anhCuaNet: string | null = null;

/**
 * Đổi ảnh thì nét cọ và kết quả cũ phải đi theo. Trả `true` nếu vừa dọn.
 *
 * BỆNH NÓ CHẶN: `points` chuẩn hoá 0..1, nên một mặt nạ vẽ cho cô dâu ảnh A **vẫn hợp lệ** trên
 * ảnh B — không có gì ném ra, không có gì đỏ lên; chỉ có một vùng giữa ảnh B bị LaMa vá đi vì
 * người lạ đứng ở đó trong ảnh A. Đây đúng kiểu hỏng im lặng mà không ai truy ngược được.
 *
 * Bản tạm của ảnh cũ cũng bị xoá luôn: nó chỉ có nghĩa cạnh ảnh sinh ra nó, và giữ lại là đẻ rác
 * (luật 2 ở đầu `aive.rs`: file tạm phải có chủ).
 */
export function doiAnh(path: string | null, cua: Pick<CuaGhi, 'discard' | 'thuHoiUrl'>): boolean {
  if (path === _anhCuaNet) return false;
  _anhCuaNet = path;
  // Chấm gợi ý cũng chuẩn hoá 0..1 nên chúng «vẫn hợp lệ» trên ảnh mới — đúng bệnh mà cả hàm
  // này sinh ra để chặn, chỉ ở một sổ khác.
  xongPhienSam();
  // Vật thể đang chọn và danh sách dò cũng thuộc về ảnh cũ — `hopTyLe` chuẩn hoá 0..1 nên chúng
  // «vẫn hợp lệ» trên ảnh mới, cùng bệnh với nét cọ.
  _quenVatThe();
  if (_hopDo !== null) { _hopDo = null; _baoVatThe(); }
  const co = _net.length > 0 || _tt.ketQua !== null;
  void boKetQua(cua);
  if (_net.length > 0) _banNet([]);
  if (_tt.pha !== 'roi') _dat({ pha: 'roi', loi: null, daGiu: null });
  return co;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ LƯỢT CHẠY — bia mộ theo SỐ LƯỢT (luật 7 ở đầu `sdcpp/soChay.ts`), không phải cờ boolean
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Sáu pha, và chúng được phơi ra ngoài **vì luật 9**: cờ «đang chạy» phải bật từ khoảnh [A]
 * (dựng mặt nạ) chứ không phải từ khoảnh [E] (engine trả dòng đầu). Không thế thì đổi ảnh giữa
 * chừng là một lượt render mồ côi vẫn ăn CPU mà không cửa nào khoá.
 */
export type PhaXoa = 'roi' | 'dungmask' | 'dangve' | 'hacanh' | 'xong' | 'loi' | 'huy';

export interface KetQuaXoa {
  /** Lượt sinh ra nó — để giao diện không hiện lại kết quả của một lượt đã bị bỏ. */
  luot: number;
  /** File tạm trên đĩa. `ai_keep_result` đọc; `ai_discard_result` xoá. */
  duongTam: string;
  /** `blob:` để khung xem chiếu. Thu hồi khi bỏ hoặc khi có bản mới. */
  url: string;
  /** Ảnh gốc đã sinh ra nó — `ai_keep_result` ghi kết quả CẠNH file này. */
  duongGoc: string;
  msChay: number;
}

export interface TrangThaiXoa {
  pha: PhaXoa;
  luot: number;
  loi: string | null;
  ketQua: KetQuaXoa | null;
  /** Đường dẫn file THẬT sau khi bấm «Giữ bản này». Giao diện đọc để báo và để nạp vào dải phim. */
  daGiu: string | null;
}

let _tt: TrangThaiXoa = { pha: 'roi', luot: 0, loi: null, ketQua: null, daGiu: null };
const _ttNghe = new Set<() => void>();

function _dat(patch: Partial<TrangThaiXoa>): void {
  _tt = { ..._tt, ...patch };
  for (const l of _ttNghe) l();
}

function _ngheTt(l: () => void): () => void {
  _ttNghe.add(l);
  return () => _ttNghe.delete(l);
}

function _docTt(): TrangThaiXoa {
  return _tt;
}

export function useAiEraseState(): TrangThaiXoa {
  return React.useSyncExternalStore(_ngheTt, _docTt, _docTt);
}

/** Số lượt đã phát. Cấp đồng bộ trong nhịp bấm ⇒ không có khoảnh «chạy mà chưa có id». */
let _luot = 0;
/** Lượt đang chạy, `null` khi rảnh. */
let _dangChay: number | null = null;
/** BIA MỘ: số lượt bị huỷ mới nhất. Xem luật 2 + 7 ở khối đầu file. */
let _biaMo = 0;
/** Cửa cắt request đang bay. */
let _cat: AbortController | null = null;

/** Lượt này đã bị bỏ chưa. Gọi sau MỖI `await`. */
function _biBo(luot: number): boolean {
  return _biaMo >= luot;
}

export function dangChay(): boolean {
  return _dangChay !== null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CỬA RA THẾ GIỚI — tiêm vào để gate diễn được từng khoảnh («soi mock», §N6 Rule 3)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Năm cửa, và hai cửa CHẬM (`render`, `stage`) đều **treo được** trong bộ kiểm — đúng khuôn `check-huy-xuat-hop.ts` với
 * bốn van treo của nó. Một `async () => null` chép cho tiện là chỗ một nhánh chết trốn cả gate.
 */
export interface CuaXoa {
  /** `POST /preview` — trả JPEG bytes của khung ĐÃ VÁ. */
  render(path: string, params: Record<string, unknown>, maxSize: number, signal: AbortSignal): Promise<Blob>;
  /** `ai_stage_result` — hạ cánh xuống sân tạm, trả đường dẫn. */
  stage(bytes: Uint8Array): Promise<string>;
  /** `ai_discard_result` — xoá NGAY. */
  discard(duong: string): Promise<boolean>;
  /** Tạo `blob:` cho khung xem. Tách ra vì bộ kiểm không có `URL.createObjectURL` thật. */
  taoUrl(b: Blob): string;
  thuHoiUrl(u: string): void;
}

export interface YeuCauXoa {
  /** `Photo.path` — đường dẫn thật trên máy engine. */
  duongGoc: string;
  strokes: readonly LocalMaskStroke[];
  kho: KhoKhung;
  /** Cạnh dài của lượt render. Xem `canhRender`. */
  maxSize: number;
}

/**
 * Cạnh dài phải xin engine render.
 *
 * Xin ĐÚNG cạnh dài thật của ảnh: `pipeline._load` không phóng to bao giờ, nên số này là «render
 * ở khổ gốc», và đó là điều kiện để file ghi ra đĩa là một tấm ảnh dùng được chứ không phải một
 * bản proxy 1600 px đội lốt. Không có trần nào ở đây — lý do ở khối 45–60 MP đầu file.
 */
export function canhRender(kho: KhoKhung): number {
  return Math.max(1, Math.round(Math.max(kho.w, kho.h)));
}

/**
 * Params gửi engine cho lượt vá: **CHỈ có nét vá**, không một thanh trượt nào khác.
 *
 * Đó là hợp đồng của cả tab AI với §4.5 phép 1: *«ảnh ra khác ảnh vào, và CHỈ khác trong vùng
 * mặt nạ»*. Kéo theo cả cây params của ảnh vào đây là ảnh ra khác ảnh vào ở mọi pixel, và phép
 * nghiệm thu ấy hết đo được.
 */
export function paramsXoa(net: readonly HealStrokeAny[]): Record<string, unknown> {
  return { heal: { strokes: net } };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY · HUỶ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Chạy một lượt xoá. Trả lượt vừa phát (để bộ kiểm bám vào), hoặc `null` khi từ chối ngay.
 *
 * TỪ CHỐI CÓ CHỮ, KHÔNG GỬI VIỆC (§4.5 phép 2): không quét gì mà bấm thì `pha` về `'loi'` với
 * một câu đọc được — không tạo lượt, không chạm engine.
 */
export async function chayXoa(yc: YeuCauXoa, cua: CuaXoa): Promise<number | null> {
  /* ── [A] BẮT ĐẦU. Ba dòng dưới đây ĐỒNG BỘ với cú bấm, trước mọi `await` ─────────────────
     Đây là chỗ luật 1 + luật 9 được thi hành: id có ngay, cờ «đang chạy» bật ngay. */
  const net = thanhNetVa(gotMatNa(yc.strokes, yc.kho));
  if (net.length === 0) {
    _dat({ pha: 'loi', loi: 'chua-quet' });
    return null;
  }
  _luot += 1;
  const luot = _luot;
  _dangChay = luot;
  _cat = new AbortController();
  const t0 = Date.now();
  /* Bản cũ hết chủ ngay khi lượt mới bắt đầu — không để hai kết quả cùng sống. */
  void boKetQua(cua);
  _dat({ pha: 'dungmask', luot, loi: null, ketQua: null, daGiu: null });

  const dungLai = (): void => {
    if (_dangChay === luot) {
      _dangChay = null;
      _cat = null;
    }
  };

  try {
    /* Cửa huỷ NGAY SAU khoảnh dựng mặt nạ — `gotMatNa` trên một ảnh 60 MP với hàng nghìn chấm
       là việc thật, và một cú Huỷ rơi vào đó phải chặn được lượt render chứ không chỉ được ghi
       nhận rồi bỏ qua. */
    await Promise.resolve();
    if (_biBo(luot)) {
      _dat({ pha: 'huy' });
      dungLai();
      return luot;
    }

    _dat({ pha: 'dangve' });
    const blob = await cua.render(
      yc.duongGoc,
      paramsXoa(net),
      yc.maxSize,
      _cat.signal,
    );
    /* Cửa huỷ SAU khi engine trả về: bytes đã về tay mà bia mộ đã cắm thì vứt, đừng hạ cánh
       xuống đĩa một tấm không ai muốn. */
    if (_biBo(luot)) {
      _dat({ pha: 'huy' });
      dungLai();
      return luot;
    }

    _dat({ pha: 'hacanh' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const duongTam = await cua.stage(bytes);
    /* Cửa huỷ CUỐI CÙNG, và nó đứng SAU cú hạ cánh vì đây đúng là khe đẻ ra rác: file đã nằm
       trên đĩa, người dùng thì đã bấm Huỷ. Xoá NGAY. (Luật 2 ở đầu `aive.rs`.) */
    if (_biBo(luot)) {
      await cua.discard(duongTam).catch(() => false);
      _dat({ pha: 'huy' });
      dungLai();
      return luot;
    }

    const url = cua.taoUrl(blob);
    _dat({
      pha: 'xong',
      ketQua: { luot, duongTam, url, duongGoc: yc.duongGoc, msChay: Date.now() - t0 },
    });
    dungLai();
    return luot;
  } catch (e) {
    /* Cú cắt của chính ta ném `AbortError` — đó là một lượt HUỶ, không phải một lượt LỖI. Trộn
       hai thứ vào một là màn hình đỏ lên vì đúng cái nút người dùng vừa bấm. */
    if (_biBo(luot) || (e instanceof DOMException && e.name === 'AbortError')) {
      _dat({ pha: 'huy' });
    } else {
      _dat({ pha: 'loi', loi: e instanceof Error ? e.message : String(e) });
    }
    dungLai();
    return luot;
  }
}

/**
 * Huỷ lượt đang chạy — hoặc cắm bia mộ cho lượt SẮP chạy nếu chưa có lượt nào.
 *
 * Nhánh `?? _luot + 1` là chỗ cắm bia mộ «khi việc chưa kịp có id» của §N6-quater. Trong mã hôm
 * nay nhánh ấy không với tới được (id cấp đồng bộ), nhưng nó ở lại vì nó là **hình dạng đúng**:
 * ngày ai đó thêm một `await` vào giữa cú bấm và dòng `_luot += 1`, cú Huỷ vẫn không rơi vào
 * hư không. Bốn bản sao của lỗi này đã đóng hôm 30/08 — bản thứ năm không sinh ra từ đây.
 */
export function huyXoa(): void {
  _biaMo = _dangChay ?? _luot + 1;
  _cat?.abort();
}

/** Sổ lượt về vạch — CHỈ cho bộ kiểm, để mỗi phép chạy trên một sổ sạch. */
export function _resetSoLuot(): void {
  _luot = 0;
  _dangChay = null;
  _biaMo = 0;
  _cat = null;
  _anhCuaNet = null;
  _net = [];
  _vatThe = [];
  _hoverVatThe = null;
  _hopDo = null;
  _tt = { pha: 'roi', luot: 0, loi: null, ketQua: null, daGiu: null };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GIỮ · BỎ — `aive.rs`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Cửa ghi đĩa. Tách khỏi `CuaXoa` vì hai nút này sống ở hai nhịp khác nhau của màn hình. */
export interface CuaGhi {
  /** `ai_keep_result` — ĐÚNG MỘT lệnh ghi file kết quả ra đĩa. Trả đường dẫn file thật. */
  keep(duongTam: string, duongGoc: string): Promise<string>;
  discard(duongTam: string): Promise<boolean>;
  thuHoiUrl(u: string): void;
}

/**
 * «Giữ bản này» → file THẬT cạnh ảnh gốc. Trả đường dẫn, hoặc `null` khi không có gì để giữ.
 *
 * KHÔNG thu hồi `blob:` ở đây: khung xem đang chiếu đúng cái url ấy, và thu hồi nó là ảnh trên
 * màn hình biến thành ô vuông vỡ ngay lúc người dùng vừa được báo «đã lưu».
 */
export async function giuKetQua(cua: CuaGhi): Promise<string | null> {
  const kq = _tt.ketQua;
  if (!kq) return null;
  const duong = await cua.keep(kq.duongTam, kq.duongGoc);
  _dat({ daGiu: duong });
  return duong;
}

/** «Bỏ» → xoá file tạm NGAY và thu hồi `blob:`. Không chờ lúc thoát app. */
export async function boKetQua(cua: Pick<CuaGhi, 'discard' | 'thuHoiUrl'>): Promise<void> {
  const kq = _tt.ketQua;
  if (!kq) return;
  _dat({ ketQua: null, daGiu: null, pha: 'roi' });
  cua.thuHoiUrl(kq.url);
  await cua.discard(kq.duongTam).catch(() => false);
}
