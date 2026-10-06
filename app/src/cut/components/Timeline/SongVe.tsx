/**
 * SÓNG ÂM — CHỖ VẼ, DÙNG CHUNG CHO CẢ HAI LANE (đợt F14, 31/08/2026; mở rộng mũi D, 08/09/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY RA ĐỜI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mũi F1 (dải nhạc) và mũi F13 (thẻ clip) mỗi mũi tự chép một vòng lặp vẽ `<span>` vào file của
 * mình. Hai bản chép ấy đã lệch nhau ngay từ ngày thứ hai: một bên `bg-brand-line` cứng, một bên
 * đổi sang `bg-ink-mute` khi clip câm. Đại ca chấm bản 4.3: «sóng nhìn ko đẹp, nó bị dày quá»,
 * và câu ấy nói về CẢ HAI chỗ — nên sửa hình mà còn hai bản chép thì lần sau lại lệch.
 *
 * Nay MỘT thân vẽ, hai kích cỡ: dải nhạc cao 48 px (lane 56 trừ `inset-y-1`), dải đáy thẻ clip
 * cao 20 px. Cùng `viewBox` cao 100 đơn vị nên hình giống hệt nhau, chỉ khác tỉ lệ ép dọc.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN QUYẾT ĐỊNH HÌNH, VÀ ĐO ĐƯỢC Ở ĐÂU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. `preserveAspectRatio="none"` + `viewBox` CÓ GỐC x LÀ `x0`. Trục x giữ tỉ lệ 1:1 với pixel
 *      thật, nên `mocTraiCot(k)` vẫn là pixel của cột k — cái bất biến «pixel x là âm thanh tại
 *      time(x)» không đi qua một phép co giãn nào. Trục y thì ép tự do (100 đơn vị → 20 px), và
 *      đó là chỗ DUY NHẤT được ép.
 *   2. SVG CHỈ RỘNG BẰNG CỬA SỔ NHÌN, không rộng bằng khối. Ở zoom kịch trần một bed 10 phút là
 *      khối rộng 2,1 TRIỆU px; một `<svg>` rộng chừng ấy là một mặt raster mà Chrome phải chia ô
 *      trong khi 99,8 % nằm ngoài màn hình. Đặt `left = x0` và `viewBox` bắt đầu từ `x0` cho ra
 *      cùng một hình mà mặt vẽ không bao giờ quá ~4 000 px.
 *   3. `vector-effect="non-scaling-stroke"`. Nét khai 1 đơn vị trong một hệ bị ép dọc 5 lần sẽ ra
 *      một nét MÉO (mỏng theo phương dọc). Thuộc tính này bắt trình duyệt vẽ nét SAU biến hình:
 *      1 px thật, mọi hướng, mọi mức zoom. Đây là điều kiện của chữ «mảnh» trong lời Đại ca.
 *      Đã đo ở Chrome thật (§I-bis 16) — jsdom không chạy layout nên không nói được gì về nó.
 *      Thân sóng vẫn tô, nhưng RẤT nhạt (`SONG_TO_MO`): tô đặc thì lại thành cái khối dày mà mũi
 *      này sinh ra để gỡ; không tô gì thì ở đoạn to hai mép rời nhau trông như hai sợi chỉ.
 *   4. TRỤC GIỮA LUÔN CÓ MẶT, kể cả khi chưa đọc xong sóng. Một dải trống hoàn toàn và một dải
 *      im lặng nhìn giống nhau; một đường trục mảnh nói «chỗ này có dải sóng, nó đang phẳng».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MŨI D (08/09) — HAI THỨ THÊM, VÀ CẢ HAI ĐỀU TẮT THEO MẶC ĐỊNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Luật: «waveform phải là NỘI DUNG CHÍNH của khối audio» — biên độ rõ, có
 * trục giữa, không quá mờ. Luật: fade phải thấy được TRÊN sóng.
 *
 *   ⓐ `kieu` — MỘT THÂN VẼ, HAI TRỌNG LƯỢNG THỊ GIÁC. Tới hôm nay cả hai chỗ gọi dùng chung
 *      đúng một độ mờ 18 %, và đó là một thoả hiệp thiệt cho lane: dải đáy thẻ clip cao 20 px
 *      nằm dưới BA hàng chữ nên nó PHẢI nhạt, còn khối trên lane Audio thì sóng là thứ duy nhất
 *      trong khối (chữ đã dời lên hàng đầu riêng) nên nó ĐƯỢC đậm hơn. Một hằng phục vụ hai
 *      nhu cầu ngược nhau thì nó phục vụ tồi cả hai. Mặc định `'the'` = ĐÚNG hình hôm nay, nên
 *      chỗ gọi nào chưa đổi thì không đổi một pixel nào.
 *
 *   ⓑ `fade` — HAI ĐƯỜNG, KHÔNG PHẢI MỘT LỚP PHỦ. Lane hiện vẽ fade bằng hai cái nêm gradient
 *      phủ LÊN khối (`bg-gradient-to-r`), tức nó che sóng chứ không nói gì về sóng. Nay:
 *        · đường BÓNG   = biên độ THẬT trong file, vẽ mảnh và nhạt («cái có sẵn»);
 *        · đường SỐNG   = biên độ ĐÃ NHÂN fade, vẽ đủ trọng lượng («cái sẽ nghe thấy»).
 *      Khe giữa hai đường CHÍNH LÀ cái fade — không cần thêm một hình trang trí nào, và không
 *      cần chữ (không cần text luôn hiện). Bao fade lấy từ `core/nhacMoc.baoFade`,
 *      cùng một hàm mà exporter và khung xem trước đang ăn — xem `songKhoi.ts` quyết định 1.
 *      Không có fade ⇒ `baoSongCoFade` trả `null` ⇒ KHÔNG có nút DOM thứ hai nào, hình y hệt cũ.
 *
 * TAY NẮM FADE không nằm ở đây: nó đã có sẵn trong `MusicClip` (`data-fade-handle`) và đã đúng
 * luật — `opacity-0 group-hover:opacity-100`, đục hẳn khi `isSelected`. Mũi này không đụng.
 */
import React from 'react';

import {
  type SongCoDau,
  cotSong,
  duongSong,
  mocTraiCot,
  SONG_COT_NET_PX,
  SONG_INSET_PX,
  SONG_NET_PX,
  SONG_PITCH_PX,
  SONG_TRAN_VE,
  SONG_TRUC_PCT,
} from '../../core/song';
import { baoSongCoFade, dichCuaSoPx, type FadeKhoi } from './songKhoi';

/**
 * Độ mờ của phần THÂN sóng trên DẢI ĐÁY THẺ CLIP.
 *
 * 0,18 → 0,10 (mũi SÓNG-BBC, 09/09) — CÙNG MỘT PHÉP CHIA VỚI LANE, xem `SONG_TO_MO_LANE` ngay
 * dưới cho lý lẽ đầy đủ và số đo. Ở đây con số nhỏ hơn nữa vì dải này chỉ cao 20 px và nằm dưới
 * ba hàng chữ: cùng một tỉ lệ tương phản, ít mực hơn.
 */
const SONG_TO_MO = 0.1;

/**
 * Độ mờ thân sóng trên KHỐI LANE AUDIO.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 0,32 → 0,14 (mũi SÓNG-BBC, 09/09) — THÂN LÙI HẲN VỀ VAI CÁI NỀN, VÀ ĐÂY LÀ SỐ ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Boss chấm bản 09/09 («vạch 2,5 px + thân 0,32»): «UI design chưa được. Tôi muốn nó như này»,
 * kèm https://github.com/bbc/audiowaveform. Đọc mã thật của họ thì chỗ lệch lộ ra ngay:
 * `GdImageRenderer` vẽ ĐÚNG MỘT MỰC — `drawRectangle`/`drawLine` bằng `waveform_color`, và
 * KHÔNG có một cái nền nào dưới nó. Hình của họ là vạch trên mặt phông, chấm hết.
 *
 * SKY thì chồng hai lớp, và đã đo lượng mực trên dải bằng tiếng thật (`pcm-that.raw`, khối
 * 583,65 px ở zoom 100, 141 cột — cùng bề rộng mà gate §6 đo được):
 *   · thân phủ 46,8 % diện tích dải ở độ đục 0,32; vạch phủ 29,2 % ở độ đục 1
 *     ⇒ MỰC TƯƠNG ĐƯƠNG 34,9 % toàn dải, và TƯƠNG PHẢN đỉnh/nền chỉ 1/0,32 = 3,13×.
 *   · bbc, cùng tiếng ấy, cùng bề rộng ấy: một mực, phủ 20,7 %, tương phản «vô cùng» (không nền).
 * 3,13× là quá thấp để mắt tách được hai lớp: hai thứ chênh nhau chưa tới một bậc rưỡi thì
 * chúng đọc thành MỘT mảng, và mảng ấy chính là «cái bọc trơn» mà mũi 09/09 sinh ra để gỡ. Cộng
 * thêm khe vạch bằng 0,02 px (xem `SONG_COT_NET_PX`), dải hôm nay là một khối mực liền.
 *
 * 0,14 cho TƯƠNG PHẢN 7,1× — hơn hai bậc, tức lớp vạch đọc ra là ĐỈNH và thân đọc ra là NỀN,
 * đúng nguyên văn lời Boss «các đỉnh nổi rõ hơn phần nền». Và thân KHÔNG bị gỡ hẳn về 0 dù bbc
 * không có nó: nó là thứ duy nhất còn nói ra HÌNH DÁNG CHUNG của đoạn tiếng ở mức zoom xa, khi
 * một khối 30 s chỉ rộng 20 px và không còn đủ chỗ cho một cái vạch nào ra hồn.
 * Bốn nấc 0,32 / 0,20 / 0,14 / 0,10 đã dựng cạnh nhau trên cùng tiếng ấy trước khi chọn.
 */
const SONG_TO_MO_LANE = 0.14;

/**
 * Độ đục của ĐƯỜNG BÓNG (biên độ chưa nhân fade). Đủ thấy để đọc ra «fade đang ăn mất chừng
 * này», nhạt đủ để mắt không nhầm nó với sóng thật — sóng thật là đường ĐẬM nằm bên trong.
 */
const SONG_MO_BONG = 0.3;

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MŨI SÓNG-HÀNG (09/09) — VÌ SAO THÂN SÓNG THÔI ĐEO VIỀN ĐỤC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Boss, nguyên văn: sóng «cần được design lại, chi tiết hơn như hình demo» — ảnh demo là một
 * hàng VẠCH DỌC dày đặc quanh một đường tâm, «các đỉnh nổi rõ hơn phần nền».
 *
 * Câu ấy đòi HAI lớp, không phải một: một cái NỀN đọc ra hình dáng chung của đoạn tiếng, và một
 * lớp ĐỈNH đục hơn nền để mắt đọc được từng nhịp. Nên hình nay là:
 *   · THÂN (`duongSong`)  = cái nền — tô nhạt, VÀ THÔI VẼ VIỀN.
 *   · VẠCH (`cotSong`)    = cái đỉnh — nét đục 2,5 px, một vạch mỗi ô lưới 4 px.
 *
 * VIỀN PHẢI ĐI, KHÔNG PHẢI ĐỂ CHO GỌN. Viền cũ là một nét 1 px ĐỤC chạy dọc đúng cái đường mà
 * các đầu vạch vừa chạm tới. Giữ cả hai thì thứ đọc rõ nhất trên dải lại là cái ĐƯỜNG BAO, tức
 * hình vẫn là «một khối bọc trơn» — đúng cái Boss vừa bác — chỉ khác là bên trong có thêm gạch.
 * Bỏ viền đi thì phần đục duy nhất trên dải là các vạch, và «đỉnh nổi rõ hơn nền» thành đúng
 * nghĩa đen. Thân vẫn tô (0,18 / 0,32) nên hình dáng chung KHÔNG mất: nó lùi xuống làm nền.
 *
 * ĐƯỜNG BÓNG CỦA FADE KHÔNG ĐỔI MỘT CHỮ: nó vốn đã `fill-opacity 0` + viền 0,3, tức nó SỐNG
 * BẰNG cái viền — nó là «biên độ có trong file mà fade sắp ăn mất», và nó không có vạch nào vì
 * nó không phải cái sẽ nghe thấy. Khe giữa nó và lớp vạch chính là cái fade.
 */
const SONG_MO_VIEN_THAN = 0;

/**
 * Độ đục của TRỤC GIỮA trên khối lane khi ĐÃ có sóng.
 *
 * `stroke-hairline` là token của một đường KẺ Ô, và trên khối audio nó mờ tới mức yêu cầu gốc gọi tên
 * («cần center line, không bị quá mờ»). Ở đây trục dùng CHÍNH màu sóng, chỉ hạ đục: nó thành một
 * bộ phận của hình sóng chứ không phải một đường kẻ lạc vào. Nhánh CHƯA có sóng thì vẫn
 * `stroke-hairline` + nét đứt + nhấp nháy — đó là ngôn ngữ «chỗ này rỗng có chủ ý», không được
 * lẫn với ngôn ngữ của sóng.
 */
const SONG_TRUC_MO_LANE = 0.45;

type Props = {
  /** Bao hình CÓ DẤU (`min`/`max` mỗi cột, chuẩn hoá theo đỉnh nguồn). `null` = chưa đọc xong. */
  bh: SongCoDau | null;
  /** Dải cột đang nằm trong cửa sổ nhìn, nửa mở `[k0, k1)` — do `latCot` cắt. */
  k0: number;
  k1: number;
  /** Clip/bed đang TẮT TIẾNG ⇒ vẽ xám, xem chú thích ở chỗ gọi. */
  cam?: boolean;
  /** Đọc sóng HỎNG ⇒ đứng yên, không nhấp nháy: nhấp nháy là lời hứa «sắp có». */
  hong?: boolean;
  /**
   * `'the'` (mặc định) = dải đáy thẻ clip, nằm dưới ba hàng chữ ⇒ nhạt.
   * `'lane'` = khối trên lane Audio, sóng là nội dung chính của khối ⇒ đậm hơn, trục giữa
   * đọc được. Xem ⓐ ở đầu file.
   */
  kieu?: 'the' | 'lane';
  /**
   * Fade của khối, để vẽ TRỰC QUAN lên sóng. Vắng / không có giây fade nào ⇒ không vẽ
   * thêm gì. Chỗ gọi phải đưa `music.fadeInSec ?? 0` — KHÔNG BAO GIỜ `?? 1` (lỗi ③, 04/09).
   */
  fade?: FadeKhoi | null;
};

export function SongVe({
  bh,
  k0,
  k1,
  cam = false,
  hong = false,
  kieu = 'the',
  fade = null,
}: Props): React.ReactElement | null {
  /* Trần `SONG_TRAN_VE` áp Ở ĐÂY cho cả hai nhánh (có sóng và chưa có). `latCot` đã cắt theo cửa
     sổ rồi, nhưng chỗ vẽ là chỗ cuối cùng trước DOM nên nó phải tự đứng vững kể cả khi ai đó gọi
     nó với một dải cột chưa cắt. */
  const soDiem = Math.max(0, Math.min(k1 - k0, SONG_TRAN_VE));
  const x0 = mocTraiCot(k0) - SONG_INSET_PX / 2;
  const rong = Math.max(1, soDiem * SONG_PITCH_PX);

  /* Chuỗi `d` dài tới ~14 KB ở cửa sổ rộng nhất. Nhớ lại theo (bao hình, dải cột) để một lượt vẽ
     lại vì lý do khác — kéo clip, đổi chọn — không phải dựng lại chuỗi ấy. */
  const d = React.useMemo(() => duongSong(bh, k0, k0 + soDiem), [bh, k0, soDiem]);

  /* VẠCH DỌC — lớp «đỉnh» của mũi SÓNG-HÀNG. Nhớ lại theo ĐÚNG ba phụ thuộc của `d`: hai hình
     đọc CÙNG một mảng, cùng một cửa sổ cột và cùng một thang, nên chúng phải dựng lại cùng lúc
     hoặc không cái nào dựng lại. Tách hai bộ phụ thuộc ra là mở cửa cho một khung hình mà vạch
     đã đổi còn nền thì chưa. */
  const dCot = React.useMemo(() => cotSong(bh, k0, k0 + soDiem), [bh, k0, soDiem]);

  /* ĐƯỜNG SỐNG (đã nhân fade). Nhớ lại theo bốn con số của fade nữa: kéo tay nắm fade là bốn con
     số ấy đổi, còn kéo/chọn/cuộn/đổi zoom thì không — nên một cú kéo clip KHÔNG dựng lại chuỗi
     này.

     ĐO THẬT ở cửa sổ RỘNG NHẤT `latCot` cho phép (1 200 cột, chuỗi `d` ra 22 980 ký tự), Node
     trên máy Boss, trung bình 300 lượt với `vaoSec` đổi mỗi lượt để không lượt nào ăn cache:
       · `duongSong` một mình                    0,148 ms
       · `baoSongCoFade` + `duongSong`           0,153 ms   ⇒ phần fade tốn thêm ~0,005 ms
     Tức một lần nhích tay nắm fade tiêu 0,9 % ngân sách một khung 60 fps. Đó là toàn bộ cái giá
     của luật «fade vẽ lên sóng», và nó chỉ phải trả khi Boss ĐANG kéo tay nắm. */
  const fVao = fade?.vaoSec ?? 0;
  const fRa = fade?.raSec ?? 0;
  const fDai = fade?.daiGiay ?? 0;
  const fRong = fade?.rongPx ?? 0;
  const hinhFade = React.useMemo(() => {
    const bhFade = baoSongCoFade(bh, k0, soDiem, {
      vaoSec: fVao,
      raSec: fRa,
      daiGiay: fDai,
      rongPx: fRong,
    });
    // Mảng cửa sổ đánh số TỪ 0 ⇒ gọi hai hàm hình với [0, soDiem) rồi tịnh tiến ở chỗ vẽ.
    // MỘT `useMemo` cho CẢ HAI lớp (nền + vạch) chứ không hai: chúng ăn cùng một `bhFade`, và
    // tính nó hai lần là trả giá `baoSongCoFade` hai lần cho đúng một kết quả.
    return bhFade
      ? { than: duongSong(bhFade, 0, soDiem), cot: cotSong(bhFade, 0, soDiem) }
      : null;
  }, [bh, k0, soDiem, fVao, fRa, fDai, fRong]);

  if (soDiem <= 0) return null;

  /*
   * MÀU: `brand-ink`, KHÔNG PHẢI `brand-line` (đo ở Chrome thật, 31/08 — ảnh chụp ba phương án trên
   * hai nền).
   *
   * Bản cột cũ vẽ bằng `brand-line`, mà ở NỀN TỐI token ấy là `rgba(132,197,255,0.3)` — chỉ 30 %
   * đục. Một cột rộng 4 px ở 30 % còn đọc được vì nó có DIỆN TÍCH; một nét 1 px ở 30 % thì gần
   * như biến mất. Giữ nguyên màu khi bóp mỏng hình chính là cách biến «sóng mỏng» thành «không
   * có sóng» — và đó sẽ là một lỗi TỆ HƠN cái Đại ca đang chê.
   * `brand-ink` là token «mực đọc trên một mảng tint», nên nó đục ở CẢ HAI nền: #175cd3 trên
   * nền sáng, #84c5ff trên nền tối. Đúng vai: nét sóng là thứ phải ĐỌC ĐƯỢC trên nền khối.
   */
  const mau = cam ? 'stroke-ink-mute fill-ink-mute' : 'stroke-brand-ink fill-brand-ink';
  const laLane = kieu === 'lane';
  const toMo = laLane ? SONG_TO_MO_LANE : SONG_TO_MO;
  const coFadeVe = hinhFade !== null && hinhFade.than !== '';

  return (
    <svg
      aria-hidden="true"
      /*
       * ═══ `h-full` KHÔNG PHẢI MỘT CLASS THỪA — NÓ LÀ NỬA HÌNH BỊ MẤT (đo 08/09, mũi UI-AUDIO)
       * ═════════════════════════════════════════════════════════════════════════════════════
       * `absolute inset-y-0` KHÔNG ép được chiều cao của một `<svg>`: SVG là REPLACED ELEMENT có
       * kích thước NỘI TẠI, nên `height: auto` lấy chiều cao nội tại (chính là số 100 của
       * `viewBox`) chứ không lấy khoảng cách top→bottom. Trình duyệt bỏ qua `bottom` và vẽ một
       * mặt cao 100 px, rồi `overflow-hidden` của hộp bọc xén phần thừa.
       *
       * ĐO Ở CHROME THẬT (không phải suy luận, và jsdom không nói được — §I-bis 16): hộp bọc cao
       * 40 px, `getBoundingClientRect().height` của `<svg>` = **100**, `getComputedStyle().height`
       * = **"100px"**. Tức mắt chỉ thấy 40 % TRÊN của hình: cái nhìn thấy là mép trên của sóng và
       * một mảng tô chạy thẳng xuống đáy — KHÔNG BAO GIỜ có trục giữa (nó ở 50 %, tức 50 px, nằm
       * ngoài hộp), KHÔNG BAO GIỜ có mép dưới, và vì thế hình mất hẳn tính đối xứng mà cả
       * `duongSong` lẫn luật «có center line» dựng ra.
       *
       * Lỗi này CÓ TỪ TRƯỚC mũi này và ăn CẢ HAI chỗ vẽ — dải đáy thẻ clip (hộp 20 px thấy 20 %
       * của hình) lẫn khối lane. Nó không bị bắt vì mọi gate của vùng sóng đều đo TOÁN hoặc đếm
       * NÚT; không cái nào hỏi một câu chỉ trình duyệt trả lời được. Nay `check:cut:songfade §4`
       * ghim chuỗi này, còn bằng chứng thị giác nằm ở ảnh chụp của BÁO CÁO.
       *
       * `h-full` (height: 100%) thắng vì nó là một giá trị TƯỜNG MINH: over-constrained thì
       * `bottom` bị bỏ, và 100 % được tính theo hộp chứa — đúng cái hộp `inset-y-0` đang trỏ tới.
       */
      className="pointer-events-none absolute inset-y-0 h-full"
      style={{ left: `${x0}px`, width: `${rong}px` }}
      viewBox={`${x0} 0 ${rong} 100`}
      preserveAspectRatio="none"
    >
      {/* TRỤC GIỮA. Khi chưa có sóng thì nó đứt nét và nhấp nháy — cố tình KHÔNG có hình dạng
          nào của một bài nhạc: «sóng giả trông như sóng thật» chính là thứ mũi F1 gỡ đi. */}
      <line
        x1={x0}
        y1={SONG_TRUC_PCT}
        x2={x0 + rong}
        y2={SONG_TRUC_PCT}
        strokeWidth={SONG_NET_PX}
        vectorEffect="non-scaling-stroke"
        strokeDasharray={d ? undefined : '2 4'}
        strokeOpacity={d && laLane ? SONG_TRUC_MO_LANE : undefined}
        className={`${d && laLane ? mau : 'stroke-hairline'} ${d || hong ? '' : 'animate-pulse'}`}
      />
      {d ? (
        <path
          data-song-than=""
          d={d}
          strokeWidth={SONG_NET_PX}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          /* CÓ FADE ⇒ đường này lùi về vai ĐƯỜNG BÓNG: chỉ còn viền nhạt, thân nhường cho đường
             sống bên dưới. Không có fade ⇒ nó là cái NỀN của hình (lớp vạch mới là đỉnh), nên
             nó giữ nguyên mảng tô cũ và THÔI đeo viền — lý lẽ đầy đủ ở `SONG_MO_VIEN_THAN`. */
          fillOpacity={coFadeVe ? 0 : toMo}
          strokeOpacity={coFadeVe ? SONG_MO_BONG : SONG_MO_VIEN_THAN}
          className={mau}
        />
      ) : null}
      {/* VẠCH DỌC — lớp ĐỈNH, và là thứ đục nhất trên dải (lời Boss: «các đỉnh nổi rõ hơn phần
          nền»). Chỉ vẽ khi KHÔNG có fade: có fade thì cái sẽ nghe thấy là đường SỐNG, nên lớp
          vạch đi theo nó xuống dưới, bên trong nhóm tịnh tiến. Vẽ cả hai là vẽ hai lần cùng một
          tiếng ở hai biên độ khác nhau — đúng cái nói dối yêu cầu gốc sinh ra để chống.
          `fillOpacity={0}`: `d` là N đoạn thẳng rời, tô chúng không ra hình gì, nhưng class `mau`
          khai `fill-*` nên phải tắt tường minh — và tắt bằng THUỘC TÍNH `fill-opacity` chứ không
          bằng `fill="none"`, vì một class Tailwind (CSS) luôn thắng thuộc tính `fill`. */}
      {dCot && !coFadeVe ? (
        <path
          data-song-cot=""
          d={dCot}
          strokeWidth={SONG_COT_NET_PX}
          strokeLinecap="butt"
          vectorEffect="non-scaling-stroke"
          fillOpacity={0}
          className={mau}
        />
      ) : null}
      {coFadeVe ? (
        <g transform={`translate(${dichCuaSoPx(k0)} 0)`}>
          <path
            data-song-than=""
            d={hinhFade.than}
            strokeWidth={SONG_NET_PX}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            fillOpacity={toMo}
            strokeOpacity={SONG_MO_VIEN_THAN}
            className={mau}
          />
          {hinhFade.cot ? (
            <path
              data-song-cot=""
              d={hinhFade.cot}
              strokeWidth={SONG_COT_NET_PX}
              strokeLinecap="butt"
              vectorEffect="non-scaling-stroke"
              fillOpacity={0}
              className={mau}
            />
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}
