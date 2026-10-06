import { dauBienDoi, type BienDoiClip } from './core/bienDoiClip';
import type { ChinhMau, ChuyenCanh, MinDa, MucChongRung, MucKhuOn } from './engine/types';
import { laTocDoThuong, type TocDoClip } from './core/tocDo';
import { coGiuKhung, type GiuKhung } from './core/giuKhung';
import { exactTimelineDuration } from './core/segmentQueries';
import { matNaCuaClip, type MatNa } from './core/matNa';
import type { DuongCong } from './core/duongCong';
import type { ChuyenDongLop } from './core/chuyenDongMau';
import type { BangPhuDe } from './services/phuDeService';
/* Sổ hiệu ứng video MỚI (HM-KT-07): `hieuUng/index.ts` chỉ `import type` từ file này — không vòng. */
import { hieuUngCuaClip, type HieuUngClip } from './hieuUng';
/* Import CHẠY THẬT (không phải `import type`) và nó KHÔNG tạo vòng: `core/fingerprint.ts` chỉ
   `import type` từ file này, còn hai module chạy thật mà nó kéo theo (`core/addInCoverage.ts`,
   `services/phuDeService.ts`) cũng vậy. Đổi một trong ba dòng ấy thành import chạy thật là mở
   một vòng — kiểm lại trước khi làm. Ở đây cần bản THẬT chứ không một phép chép tay «có núm nào
   khác 0 không»: hai phép là hai chỗ để `segmentNeedsReencode` và con dấu ô 18 cãi nhau. */
import { chinhMauCuaClip, minDaCuaClip } from './core/fingerprint';
import { daiMauHopLe } from './engine/mauNguon';

export type VideoAspectRatio = '9:16' | '16:9' | '1:1' | '4:5';
export type VideoFitMode = 'contain' | 'cover';

/**
 * KHUNG XEM TRƯỚC của tab Cut — «source» là giữ nguyên tỉ lệ file, còn lại là bốn khung chuẩn.
 *
 * Ở đây (types dùng chung) chứ không ở trong `VideoPlayer.tsx` như trước, vì từ 31/08 giá trị này
 * sống trong store và đi vào file dự án: store và `projectSchema` đều phải gọi tên được nó.
 */
export type PreviewFraming = 'source' | VideoAspectRatio;

/** Khung mặc định của một dự án TRỐNG — studio quay dọc. Xem `previewFraming` trong store. */
export const DEFAULT_PREVIEW_FRAMING: PreviewFraming = '9:16';

export interface VideoSegment {
  bienDoi?: BienDoiClip;
  id: string;

  /**
   * Where this clip lives in the SOURCE file, in seconds. This is what FFmpeg cuts on, and it is
   * the only pair the exporter ever reads.
   *
   * These used to double as the clip's position on the timeline, which is why Main Track Magnet
   * destroyed the log: packing the clips together rewrote the very numbers that say where to cut,
   * so one cosmetic edit silently repointed all 31 cuts at the wrong footage. Timeline layout now
   * lives in `timelineStart` and cannot touch these.
   */
  startTime: number;
  endTime: number;

  /**
   * Where the clip is drawn on the edit timeline. Defaults to `startTime` so the timeline mirrors
   * the source, and only Magnet / drag change it. Purely visual — never exported.
   */
  timelineStart: number;

  /**
   * NGUỒN của clip (Mũi M, 20/08): id của một `SourceEntry` trong `store.sources`. `undefined`
   * nghĩa là NGUỒN CHÍNH (sources[0]) — quy ước tương thích ngược để mọi clip sinh trước
   * multi-source, và mọi file dự án v1, tiếp tục trỏ đúng master duy nhất của chúng mà không
   * cần một lượt migrate ghi đè. Đọc qua `sourceOf` (store/sources.ts), đừng tự so id.
   */
  sourceId?: string;

  tag: string; // Column C — the step name, e.g. "Close-up: Nền"
  notes?: string; // Column E — the detail line
  product?: string; // Column D — the product used, feeds manifest.json
  /** Column F, verbatim. Sanitised into a real filename at export time. */
  rawFileName?: string;
  /** 1-based row in the CSV, so every message can point at the spreadsheet row to fix. */
  csvRow?: number;

  /**
   * A section header that fully contains other rows (e.g. "Close-up Makeup 0:01:30–0:25:00").
   * Excluded from export by default: keeping it would duplicate its children's footage and nearly
   * double the output.
   */
  isGroup?: boolean;
  childRows?: number[];

  /**
   * The whole master, sitting on the track as one bar before any log has been imported.
   *
   * Loading a video puts this on the timeline so the operator can see and scrub what they just
   * opened — the same thing importing media into CapCut does. It is never exported: importing the
   * shooting log replaces it with the log's clips, which is step two of the pipeline.
   */
  isSource?: boolean;

  isRetained: boolean; // Keep or discard for bulk render
  color?: string;
  isMuted?: boolean; // Mute video original audio

  /**
   * ═══ WHICH LANE THIS CLIP'S AUDIO WAS MOVED TO (`docs/BAY-FAST-CUT.md` §C-48) ═══════════
   *
   * Set = id of the `MusicTrack` that HOLDS this clip's source audio. Absent = the clip still has it.
   *
   * WHY THIS FIELD WHEN `isMuted` EXISTS. They answer TWO DIFFERENT QUESTIONS, and merging them into
   * one flag is exactly the bug Boss reported four times:
   *   · `isMuted` = «the editor CHOSE not to let this audio out» — a choice, toggleable, and it must
   *     stay toggleable.
   *   · `tiengTachSang` = «this audio is NO LONGER HERE» — a structural fact. No click may flip it,
   *     because flipping it means two objects carry one sound.
   *
   * Expressing detach as `{ ...s, isMuted: true, musicIds: [...] }` (a choice standing in for a fact)
   * let unmute in the right-hand properties panel (the Mute button of `BangThuocTinhClip.tsx`, the
   * third door) bring the source audio BACK, playing at the VIDEO's position — even where no audio
   * block exists (Mute OFF, playhead 0:01:39, `Clip 01 · AUDIO` block at 0:02:10, and still sound).
   *
   * BOSS'S RULE, verbatim: «nếu detach, thì detach hẳn audio ra video, ko cần giữ lại data ở video,
   * nếu muốn gắn lại thì sẽ 1 là undo, 2 là có nút để link lại» (detach fully; reattach = undo or a
   * Link button).
   *
   * WHY A `string`, NOT A `boolean`. It must also answer «reattach to what»: the Link button reads this
   * id to find the lane to take back, and `deleteMusicTrack` reads it to know whether deleting a lane
   * RETURNS the audio. With a boolean both answers would be re-derived from `musicIds` — a second
   * object carrying the same fact, the very trap this field closes.
   *
   * BACKWARD COMPATIBILITY: project files saved before the field existed lack it. `projectSchema`
   * derives it on load (an `isMuted` clip with a lane that `laTiengTachRa` recognises as project-source
   * audio — core/tiengTach.ts), so there is no separate migration and nothing for the user to do.
   */
  tiengTachSang?: string;

  /**
   * FADE TIẾNG GỐC vào / ra của clip này, tính bằng giây. Vắng / null / 0 =
   * không fade — mặc định, để mọi dự án cũ cắt ra đúng byte cũ.
   *
   * Đi vào `SourceAudioFx.fadeInSec/fadeOutSec` → `afade` trên nhánh tiếng gốc, nên clip có fade
   * KHÔNG copy được: nó bị ép `precise` như khử ồn. Tắt tiếng thắng fade (không có tiếng để fade).
   *
   * ⚠️ HAI TRƯỜNG NÀY ĐỔI BYTE FILE RA ⇒ chúng nằm trong con dấu clip (ô 15 của
   * `core/fingerprint.ts`) bằng NỘI DUNG, rỗng khi vắng — luật K15. Quên là Đại ca kéo tay nắm
   * fade, bấm render, app bảo «file cũ còn khớp» rồi giao lại băng cụt tiếng ở mối nối.
   */
  tiengVao?: number | null;
  tiengRa?: number | null;

  /**
   * ÂM LƯỢNG tiếng gốc của clip, 0…2 (P7). Vắng / null / 1 = giữ nguyên — mặc định.
   *
   * Cùng lẽ với fade: `volume=` là một mắt lọc thật, nên khác 1 là clip phải nén lại; ô 16 của
   * con dấu digest hai chữ số thập phân, rỗng khi vắng hoặc bằng 1 (1 không dựng mắt lọc nào,
   * nên phải cho đúng chuỗi mà «vắng» cho — không thì kéo về 100 % làm clip stale oan).
   */
  amLuong?: number | null;
  /**
   * TỐC ĐỘ CLIP (FC-1, 10/09) — rate cố định 0,25…4 + giữ cao độ. VẮNG = 1×. Không đụng
   * `startTime/endTime` (nguồn): độ dài trên timeline = (end − start) / rate — xem `core/tocDo.ts`
   * và `segmentDuration`. Khác 1× ⇒ clip re-encode (setpts + atempo), có ô 21 trong con dấu.
   */
  tocDo?: TocDoClip | null;
  /**
   * GIỮ KHUNG ĐẦU / CUỐI (HM-FC-07) — giây đứng hình ở khung đầu trước khi clip chạy / ở khung
   * cuối sau khi chạy xong; phần giữ im tiếng. VẮNG / 0 = không giữ — mọi dự án cũ ra đúng byte cũ.
   * Không đụng `startTime/endTime` (nguồn): bề dài trên thước = đoạn nguồn / rate + dau + cuoi
   * (`segmentQueries.exactTimelineDuration`). Chuẩn hoá qua `chuanGiuKhung` (`core/giuKhung.ts`).
   *
   * ⚠️ ĐỔI BYTE FILE RA ⇒ chung ô 21 (tốc độ) của con dấu clip (`~giu…`), rỗng khi vắng — luật K15.
   */
  giuKhung?: GiuKhung | null;

  /**
   * MẶT NẠ CỦA CLIP (FC-4 nửa hai, 11/09). Vắng / null = không che gì.
   *
   * Toạ độ CHUẨN HOÁ 0…1 theo khung MEDIA, không theo viewport: khung xem co giãn theo cửa sổ,
   * file ra thì không. Hình học và mọi phép kẹp ở `core/matNa.ts` — MỘT phép cho cả `geq` lúc
   * xuất, lớp vẽ 2D lúc xem thử, và gate; ba bản chép tay là ba chỗ để xem thử và file ra nói
   * hai điều khác nhau.
   *
   * ⚠️ ĐỔI BYTE FILE RA ⇒ ô 22 của con dấu clip, bằng NỘI DUNG, rỗng khi vắng — luật K15.
   */
  matNa?: MatNa | null;

  /**
   * FADE HÌNH (dip-to-black) vào / ra của clip, giây (lệnh 04/09 «làm hết transition»). Vắng /
   * null / 0 = không fade — mặc định. Đi vào `ClipAddIns.moHinh` → `fade=t=in/out` ở CUỐI nhánh
   * hình, nên clip có nó KHÔNG copy được. Không đổi thời lượng.
   *
   * ⚠️ ĐỔI BYTE FILE RA ⇒ ô 17 của con dấu clip, bằng NỘI DUNG, rỗng khi vắng — luật K15.
   */
  hinhVao?: number | null;
  hinhRa?: number | null;

  /**
   * CHUYỂN CẢNH từ clip này SANG clip kế tiếp — CHỈ hợp lệ khi clip kế cùng `mergeGroupId`
   * (store `setSegmentTransition` từ chối ca khác; kế hoạch bỏ qua + ghi note nếu file dự án
   * sửa tay). xfade/acrossfade rút tổng thời lượng nhóm đúng `giay`.
   *
   * ⚠️ ĐỔI BYTE FILE GỘP ⇒ vào roster của `mergeOrderOf` (con dấu nhóm) cho MỌI thành viên.
   */
  chuyenCanhRa?: ChuyenCanh | null;

  /**
   * KHỬ ỒN cho tiếng gốc của clip này (mũi F4, 31/08). Vắng / null = TẮT — mặc định.
   *
   * ĐÂY LÀ THỨ ĐẦU DANH SÁCH Đại ca nêu: tiếng gió, ồn sân lễ. Ba nấc (`MucKhuOn`) chứ không
   * một công tắc, vì khử quá tay làm giọng méo và nghe rõ hơn cả tiếng ồn — xem `THAM_SO_KHU_ON`
   * (engine/ffmpegArgs.ts) cho từng con số và vì sao nấc «vừa» cố ý không đẩy cao.
   *
   * ⚠️ TRƯỜNG NÀY ĐỔI BYTE FILE RA, nên nó BẮT BUỘC nằm trong con dấu clip — ô 11 của
   * `core/fingerprint.ts`, và ô ấy digest cả NẤC chứ không chỉ bật/tắt. (Tên hàm cố ý KHÔNG
   * viết ra ở đây: máy đếm «bao nhiêu file đọc con dấu» của `check:cut:condau` quét văn bản và
   * không phân biệt lời gọi với lời kể — một chú thích nhắc tên hàm đã từng làm con số ấy nhảy
   * oan một lần.)
   * Quên là Đại ca bật khử ồn, bấm render, app bảo «file cũ còn khớp» rồi giao lại đúng file
   * còn nguyên tiếng ồn. Gate `check:cut:condau` canh; `check:cut:nenlai` canh nốt nửa kia
   * (bật nấc ⇒ clip thật sự được nén lại chứ không lặng lẽ đi đường `-c copy`).
   */
  khuOn?: MucKhuOn | null;

  /**
   * LUT MÀU của clip này (mũi F6, 31/08) — id trong kho `.cube` (`vendor/luts`), ví dụ `seoul/Peach 01`.
   * Vắng / null = KHÔNG áp màu, mặc định.
   *
   * LƯU ID CHỨ KHÔNG LƯU ĐƯỜNG DẪN, và đây là điều kiện sống của file dự án: đường tuyệt đối tới
   * `vendor/luts` khác nhau giữa bản dev và bản cài, và khác nhau giữa hai máy. Một dự án lưu
   * đường dẫn là một dự án mở trên máy khác thì `lut3d=file=` trỏ vào hư không — mà hư không ở
   * đây KHÔNG im lặng như bên Retouch: ffmpeg bỏ cả clip và đỏ nguyên dòng render. Gốc kho được
   * hỏi lại mỗi lần app dậy (`src/lib/khoLut.ts` → lệnh Rust `cut::lut_root`).
   *
   * ⚠️ TRƯỜNG NÀY ĐỔI BYTE FILE RA ⇒ nó BẮT BUỘC nằm trong con dấu clip (ô 10 của
   * `core/fingerprint.ts`), CÙNG với `lutCuong` — hai clip khác cường độ là hai file khác nhau.
   * Quên là Đại ca đổi màu, bấm render, app bảo «file cũ còn khớp» rồi giao lại băng màu cũ.
   */
  lutId?: string | null;
  /**
   * Cường độ LUT, 0…1. Vắng = 1 (áp trọn) — xem `lutCuongCuaClip` ở `core/fingerprint.ts`.
   *
   * CÓ MẶT NGAY TỪ BẢN ĐẦU chứ không «để sau»: LUT trong kho được dựng cho ẢNH TĨNH 8-bit, và
   * trên video chúng thường gắt hơn hẳn — nhất là nhóm `seoul`. Không có thanh này thì lựa chọn
   * duy nhất là bật/tắt, và Đại ca sẽ tắt.
   */
  lutCuong?: number | null;

  /**
   * CHÍN NÚM CHỈNH MÀU CƠ BẢN của clip này (mũi MÀU, 04/09). Vắng / null / mọi núm 0 = KHÔNG
   * chỉnh gì — và «không chỉnh» phải cho ra ĐÚNG argv của hôm qua, tới từng byte.
   *
   * VÌ SAO ĐỨNG CẠNH `lutId` MÀ KHÔNG GỘP VÀO NÓ: LUT là một CÁI NHÌN chọn từ kho `vendor/luts`, chín
   * núm là phép nắn của người dựng trên chính cảnh này. Đại ca thường dùng cả hai trên một clip
   * («màu này, nhưng cảnh hơi tối»), nên chúng không thể loại trừ nhau. Trong filtergraph chín
   * núm đi TRƯỚC `lut3d` — lý do ở `planAddIns`.
   *
   * ⚠️ TRƯỜNG NÀY ĐỔI BYTE FILE RA ⇒ nó BẮT BUỘC nằm trong con dấu clip (ô 18 của
   * `core/fingerprint.ts`), và phải cho chuỗi RỖNG khi mọi núm bằng 0 — không thì riêng việc cập
   * nhật app đã làm cả kho clip đã cắt stale một lượt (WS-FAST-CUT §4.4 luật 4).
   *
   * Đọc qua `chinhMauCuaClip` (core/fingerprint.ts), ĐỪNG đọc thẳng từng núm: một bản chép tay
   * thứ hai của phép kẹp là một chỗ để con dấu và argv nói hai số khác nhau.
   */
  mau?: ChinhMau | null;

  /**
   * HAI NÚM MỊN DA của clip này (mũi DA, 04/09 — lệnh «beauty da cho người … TỰ NHIÊN như
   * CapCut»). Vắng / null / cả hai núm 0 = KHÔNG làm mịn gì, và «không làm mịn» phải cho ra ĐÚNG
   * argv của hôm qua, tới từng byte.
   *
   * VÌ SAO ĐỨNG RIÊNG, KHÔNG NHÉT THÀNH NÚM THỨ MƯỜI CỦA `mau`: chín núm màu nắn TOÀN KHUNG bằng
   * những mắt lọc không cần biết trong hình có ai; hai núm này chỉ chạm vùng DA, qua một mặt nạ
   * Cb/Cr dựng từ chính khung hình, và chúng phải chạy TRƯỚC mọi phép dịch màu (ngưỡng da đo trên
   * hình gốc). Gộp vào một object là gộp hai vòng đời khác nhau vào một phép chuẩn hoá.
   *
   * ⚠️ TRƯỜNG NÀY ĐỔI BYTE FILE RA ⇒ nó BẮT BUỘC nằm trong con dấu clip (ô 19 của
   * `core/fingerprint.ts`), và phải cho chuỗi RỖNG khi cả hai núm bằng 0 — không thì riêng việc
   * cập nhật app đã làm cả kho clip đã cắt stale một lượt (luật K15 — WS-FAST-CUT §4.4).
   *
   * Đọc qua `minDaCuaClip` (core/fingerprint.ts), ĐỪNG đọc thẳng từng núm — cùng lẽ với `mau`.
   */
  da?: MinDa | null;

  /**
   * HIỆU ỨNG HÌNH MỚI của clip (HM-KT-07): id hiệu ứng → CHỈ những núm khác mặc định. Vắng / null /
   * `{}` = không hiệu ứng nào, và đó phải cho ra ĐÚNG argv của hôm qua, tới từng byte.
   *
   * MỘT trường cho CẢ HỌ hiệu ứng khai qua sổ `hieuUng/` (tối góc, hạt, glow… — HM-FC-12 trở đi), không
   * một trường mỗi hiệu ứng: thêm hiệu ứng là thêm một bản khai, không sửa kiểu này, bảng
   * `SEGMENT_TRUONG_CON_DAU`, bộ đọc dự án hay `resolveClipAddIns`. Hiệu ứng CŨ (màu, da, LUT…) KHÔNG dời vào.
   *
   * ⚠️ ĐỔI BYTE FILE RA ⇒ ô 23 của con dấu (`conDauHieuUng`), rỗng khi không hiệu ứng nào. Đọc qua
   * `hieuUngCuaClip` (sổ `hieuUng/`), ĐỪNG đọc thẳng object này: id lạ (bản cài mới hơn) và núm ở mặc
   * định nằm trong nó mà không dựng mắt lọc nào.
   */
  hieuUng?: HieuUngClip | null;
  /**
   * GHI ĐÈ DẢI MÀU NGUỒN (HM-FC-36) — `'tv'` đọc như dải hẹp 16–235, `'pc'` đọc như dải đủ 0–255, thay cho cờ
   * file khai sai. Vắng / null = đọc cờ file (hành vi cũ, argv trùng byte). Có ⇒ một mắt `zscale=rin=…` đầu chuỗi
   * hình và clip nén lại. Theo CLIP như mọi hiệu ứng hình, nhưng giao diện ghi cho MỌI clip cùng nguồn trong một
   * bước hoàn tác (`setDaiMauNguon`) — dải màu là tính chất của FILE. TUỲ CHỌN, không nâng `PROJECT_VERSION`.
   */
  daiMau?: import('./core/types').DaiMau | null;

  /**
   * CHỐNG RUNG HAI LƯỢT của clip này (mũi F10, 31/08). Vắng / null = TẮT — mặc định.
   *
   * BA NẤC CHỨ KHÔNG MỘT CÔNG TẮC, cùng lẽ với `khuOn` nhưng đánh đổi khác: chống rung mạnh làm
   * hình «trôi như trên ray» — đẹp cho một cú lia, nhưng trên một cú cầm tay có chủ ý thì nó
   * giết mất cái nhịp thở của tay máy, và nó ĂN MÉP nhiều hơn (3 % ở nấc mạnh, xem
   * `PHAN_TRAM_CAT_MEP` ở engine/ffmpegArgs.ts). Một nút bật/tắt buộc chọn giữa «rung» và
   * «trôi + mất mép»; đúng cái người dựng cần là điểm giữa.
   *
   * ⚠️ TRƯỜNG NÀY ĐỔI BYTE FILE RA ⇒ nó BẮT BUỘC nằm trong con dấu clip (ô 12), và ô ấy digest
   * cả NẤC chứ không chỉ bật/tắt: `smoothing=10` và `smoothing=25` là hai file ra khác nhau.
   * Quên là Đại ca đổi nấc, bấm render, app bảo «file cũ còn khớp» rồi giao lại băng nắn theo
   * nấc cũ. (Tên hàm con dấu cố ý KHÔNG viết ra ở đây — xem lý do ở khối `khuOn` phía trên.)
   *
   * ⚠️ VÀ NÓ ĐẮT: clip bật chống rung tốn ≈ 4,6 lần thời gian của cùng clip cắt thường, vì phải
   * chạy MỘT LƯỢT FFMPEG NỮA chỉ để đọc và ghi ra đường đi của máy quay. Số đo thật ở khối
   * `THAM_SO_CHONG_RUNG`.
   */
  chongRung?: MucChongRung | null;

  /**
   * PHỤ ĐỀ của clip này (mũi F11/F12, 31/08). Vắng / null = clip chưa nghe ra chữ.
   *
   * ⚠️ PHỤ ĐỀ LÀ THUỘC TÍNH CỦA CLIP, KHÔNG PHẢI ADD-IN NỔI TRÊN TIMELINE — và đây là quyết định
   * kiến trúc, không phải sở thích. `OverlayItem` sống trong danh sách PHẲNG `store.overlays`,
   * câu «clip nào nhận cái này» được tính bằng phép GIAO NHAU (`core/addInCoverage.ts`) chứ không
   * bằng quyền sở hữu. Phụ đề thì đi liền chính TIẾNG của clip — nó không trôi, không đè sang clip
   * khác, và mốc thời gian của nó tính từ đầu clip. Ép nó vào khuôn `OverlayItem` là (a) mở lại
   * đúng cái bẫy mà `addInCoverage.ts` sinh ra để bịt, và (b) một băng 5 phút đẻ 400 khối rời trên
   * lane overlay — timeline chết.
   *
   * Kiểu đặt ở `services/phuDeService.ts` cùng chỗ với hàm đọc/ghi/nung, không đặt ở đây: nó là
   * một cấu trúc có luật riêng (lọc rác, sinh ASS, con dấu ô 13), không phải một trường phẳng.
   */
  subtitles?: BangPhuDe | null;

  /**
   * Forces this clip's cut mode. `null` follows the global setting.
   *
   * Set per clip so a row whose measured keyframe drift is unacceptable can be cut frame-exact
   * while the other thirty still copy at disk speed — one demanding clip does not cost the batch
   * its 36-second render.
   */
  cutMode?: 'copy' | 'precise' | null;
  /**
   * Add-ins GẮN vào clip này — id của overlay và nhạc nền được coi là «của» nó.
   *
   * GẮN LÀ LINKAGE, KHÔNG CÒN LÀ QUYỀN QUYẾT ĐỊNH NUNG (đổi 21/08, Mũi O). Nay:
   *
   *   · NUNG đi theo GIAO NHAU: `resolveClipAddIns` nung một add-in vào MỌI clip xuất được mà nó
   *     ĐÈ LÊN trên timeline — trường này không nói clip nào được nung;
   *   · GẮN quyết định hai việc còn lại: add-in nào ĐI THEO khi clip bị kéo/xếp lại (xem
   *     `moveSegment`), và cái cửa MỒ CÔI — add-in không gắn vào clip nào thì không được nung vào
   *     đâu cả (badge NO_CLIP), nên trường này vẫn gián tiếp quyết định clip có phải re-encode hay
   *     không.
   *
   * VÌ SAO ĐỔI, giữ lại vì nó giải thích cả hai bản: bản cũ để `overlayIds` quyết định nung, nên
   * một overlay phủ 10 clip mà chỉ gắn clip #1 thì file ra chỉ có overlay ở đúng clip #1 trong
   * khi preview vẽ nó suốt cả khoảng — đúng ca Đại ca báo «render kèm layer chỉ ra đúng một đoạn
   * ngắn dù để full timeline». Luật giao nhau và bốn khách hàng cùng đọc nó nằm ở
   * `core/addInCoverage.ts`; đừng suy hợp đồng nung từ trường này nữa.
   *
   * (Chỗ đoán VỊ TRÍ thay cho việc gắn từng được thử cho phần kéo-theo, và đó là thứ làm linkage
   * trên track có cảm giác ngẫu nhiên — nên phần LINKAGE vẫn phải là danh sách id tường minh.)
   */
  overlayIds?: string[];
  musicIds?: string[];
  /**
   * Nhóm GỘP (19/08): các clip cùng `mergeGroupId` được render thành MỘT file — cắt từng mảnh
   * rồi nối bằng concat demuxer (engine/native.ts). Thứ tự mảnh trong file = thứ tự
   * `timelineStart` lúc build plan, nên split → đảo chỗ → merge cho đúng cái người dựng thấy
   * trên timeline. undefined = clip thường, một mình một file. Tên nhóm không lưu ở đây mà
   * SUY từ tag của mảnh đầu lúc build plan («<tag>_GOP») — ít trạng thái hơn một Record tên
   * nhóm phải serialize/khôi phục, và chưa có UI đặt tên riêng để cần nó.
   *
   * BẤT BIẾN TỪ 20/08: một nhóm là MỘT KHỐI LIỀN KỀ trên timeline — không clip lạ nào được nằm
   * giữa hai thành viên (khe RỖNG thì được, concat bỏ qua khoảng trống). Bốn chỗ cùng giữ bất
   * biến này: `mergeSelectedSegments` gom vùng chọn rời rạc sát lại; `hopMergeGroup` bắt clip lạ
   * nhảy qua trọn cụm khi magnet bật; cầm một thành viên là kéo TRỌN nhóm (`SegmentCard`); và
   * phép kẹp «nhóm chắn như một thân» ở nhánh magnet tắt. Bỏ một trong bốn là hở lại đúng lỗ
   * Đại ca bắt được: «merge clip 1 vs clip 2 mà vẫn move clip 3 chèn vào giữa».
   */
  mergeGroupId?: string;
}

/**
 * True when a clip cannot be written with a lossless stream copy.
 *
 * Three things force an encode, and all three are now real: the explicit frame-exact mode, an
 * attached overlay, and an attached music bed. Overlays and music used to be excluded because
 * nothing composited them — the cut arguments carried no filter chain, so re-encoding for them
 * would have cost quality and time to produce a file indistinguishable from the copy. `buildCutArgs`
 * builds that chain now (images through `overlay`, captions through a rasterised PNG, beds through
 * `amix`), so excluding them would mean the opposite lie: a clip promised an overlay and stream-
 * copied without one.
 *
 * This is the answer for a caller that has only the segment. `resolveCutMode` in
 * `mediaExportService` is the sharper one, because it also holds the add-in library and can see
 * that, say, an overlay with no path on disk burns nothing in after all — a clip is only worth
 * re-encoding for an add-in that will actually reach the file.
 *
 * Mũi O 21/08: exporter nung theo GIAO NHAU, nên câu-trả-lời-khi-mù này giờ có thể sai theo CẢ
 * HAI chiều — clip mang overlayIds nhưng overlay đã kéo đi nơi khác (nói «re-encode» thừa), hay
 * clip trắng overlayIds nhưng bị một overlay gắn-nơi-khác đè lên (nói «copy» thiếu). Badge ENC
 * của SegmentCard vì thế đã chuyển sang `countOverlaysCoveringSegment` (core/addInCoverage.ts);
 * người dùng còn lại duy nhất là `resolveCutMode` cho caller KHÔNG đưa thư viện — chỗ đó mù thật
 * và trả lời chặt tay là đúng phía an toàn.
 */
/**
 * Clip này có đặt fade hay đổi âm lượng lên tiếng gốc không — KHÔNG hỏi tắt tiếng (người gọi hỏi).
 *
 * Một phép cho ba khách (con dấu ô 15/16, `segmentNeedsReencode`, `resolveClipAddIns`): «0 là
 * không fade» và «1 là không đổi âm lượng» phải được quyết ở đúng một chỗ, không thì một chỗ coi
 * `amLuong: 1` là hiệu ứng và ép nén lại một clip mà file ra y hệt đường copy.
 */
export function tiengGocCoHieuUng(
  segment: Pick<VideoSegment, 'tiengVao' | 'tiengRa' | 'amLuong'>,
): boolean {
  return (
    (segment.tiengVao ?? 0) > 0 ||
    (segment.tiengRa ?? 0) > 0 ||
    ((segment.amLuong ?? 1) !== 1 && Number.isFinite(segment.amLuong ?? 1))
  );
}

/**
 * Clip có fade HÌNH không (vào hoặc ra > 0). Một phép cho ba khách (con dấu ô 17,
 * `segmentNeedsReencode`, preview) — «0 là không fade» quyết ở đúng một chỗ.
 */
export function hinhCoFade(segment: Pick<VideoSegment, 'hinhVao' | 'hinhRa'>): boolean {
  return (segment.hinhVao ?? 0) > 0 || (segment.hinhRa ?? 0) > 0;
}

/**
 * ĐỘ TỐI của lớp phủ đen ở giây `t` TRONG clip (0 = sáng hết, 1 = đen), dốc TUYẾN TÍNH — cùng
 * đường cong mà `fade=t=in/out` của ffmpeg vẽ, cùng phép kẹp với `planAddIns` (fade ra kẹp vào
 * phần còn lại sau fade vào). Preview đọc hàm này để cái Đại ca thấy là cái file ra sẽ có.
 *
 * `t` và `dai` đều là GIÂY RA = giây thước tính từ đầu clip. `dai` từng là đoạn NGUỒN:
 * clip 0,5× nguồn 10 s (20 s trên thước) fade-ra 2 s thì khung xem đen từ giây 10 tới hết — và
 * file ra cũng đen y vậy, vì mắt `fade=` đứng sau `setpts` mà argv lại nhân `rate`. Hai bên cùng sai
 * một kiểu nên không phép so nào kêu. Nay cả hai đọc giờ RA; gate `check:cut:tocdo` khối J so khung
 * xem với khung ffmpeg thật trên 1× · 0,5× · 2×.
 */
export function doToiFadeHinh(
  segment: Pick<VideoSegment, 'hinhVao' | 'hinhRa' | 'startTime' | 'endTime' | 'tocDo' | 'giuKhung'>,
  t: number,
): number {
  // HM-FC-07: `dai` gồm cả phần giữ khung — `fade=` đứng sau `tpad` trong `planAddIns`, nên file ra tối dần trên khung đứng.
  const dai = exactTimelineDuration(segment);
  const vao = Math.min(Math.max(0, segment.hinhVao ?? 0), dai);
  const ra = Math.min(Math.max(0, segment.hinhRa ?? 0), Math.max(0, dai - vao));
  if (vao > 0 && t < vao) return Math.min(1, Math.max(0, 1 - Math.max(0, t) / vao));
  if (ra > 0 && t > dai - ra) return Math.min(1, Math.max(0, (t - (dai - ra)) / ra));
  return 0;
}

/**
 * DOES THIS CLIP STILL HAVE SOURCE AUDIO TO PROCESS — ONE question, one place that answers it
 * (`docs/BAY-FAST-CUT.md` §C-48).
 *
 * Two conditions, order irrelevant since both mean «no»:
 *   · `tiengTachSang` — the audio MOVED to the Audio lane; the clip has nothing left to play or filter.
 *   · `isMuted` — the audio is there but the editor chose not to let it out.
 *
 * Every place that would write `!segment.isMuted` must call this instead. The bug was never one line:
 * the QUESTION was asked by half in SIX places (preview ×2, export, re-encode decision ×2, seal).
 * Fixing six places one by one means forgetting the seventh — hence one named function.
 */
export function clipConTiengGoc(
  segment: Pick<VideoSegment, 'isMuted' | 'tiengTachSang'>,
): boolean {
  return !segment.tiengTachSang && segment.isMuted !== true;
}

export function segmentNeedsReencode(segment: VideoSegment): boolean {
  return (
    segment.cutMode === 'precise' ||
    !laTocDoThuong(segment.tocDo) ||
    // Giữ khung (HM-FC-07): `tpad` là mắt lọc thật trên nhánh hình — cùng hàng với tốc độ.
    coGiuKhung(segment) ||
    // Fade hình (04/09): `fade=` là mắt lọc thật trên nhánh hình, không cần thư viện, không cần
    // probe, và tắt tiếng không thắng được nó — cùng hàng với LUT.
    hinhCoFade(segment) ||
    (segment.overlayIds?.length ?? 0) > 0 ||
    (segment.musicIds?.length ?? 0) > 0 ||
    // Khử ồn (F4): KHÔNG mù như hai dòng trên — nó không phụ thuộc thư viện add-in nào, nên câu
    // trả lời ở đây trùng khít với câu của `planAddIns`, trừ đúng một ca: nguồn không có luồng
    // tiếng. Ca ấy chỉ probe biết, và `planAddIns` là nơi cầm probe.
    (!!segment.khuOn && clipConTiengGoc(segment)) ||
    // Fade / âm lượng tiếng gốc (04/09): cùng lẽ với khử ồn — `afade`/`volume=` là mắt lọc thật
    // trên nhánh tiếng, không cần thư viện, và tắt tiếng thắng nó (không có tiếng để fade).
    (clipConTiengGoc(segment) && tiengGocCoHieuUng(segment)) ||
    // LUT (F6): cũng KHÔNG mù — `lut3d` chỉ cần một file trên đĩa, không cần thư viện add-in nào
    // và không cần probe. Clip có màu là clip phải nén lại, không có ngoại lệ nào.
    !!segment.lutId ||
    // Chỉnh màu (mũi MÀU 04/09): cũng KHÔNG mù — `eq`/`curves`/`vibrance`… là mắt lọc thật trên
    // nhánh hình, không cần thư viện add-in, không cần probe, không cần file nào trên đĩa. Hỏi
    // qua `chinhMauCuaClip` chứ không `!!segment.mau`: một object toàn số 0 (đọc từ file dự án cũ,
    // hay còn lại sau khi Đại ca kéo mọi núm về giữa) KHÔNG dựng mắt lọc nào, và bắt nén lại vì
    // một object rỗng là phiền vô cớ — đúng cái cửa mà phụ đề đã phải mở khi đếm cue.
    /* Mặt nạ (FC-4 nửa hai, 11/09; chuỗi «tấm che» HM-FC-24): `geq`/PNG + `overlay` là mắt lọc thật trên nhánh hình,
       không cần thư viện add-in, không cần probe. Hỏi qua `matNaCuaClip` chứ không `!!segment.matNa`,
       cùng lẽ với chỉnh màu ngay trên: một mặt nạ phủ trọn khung và không đảo KHÔNG che gì. */
    matNaCuaClip(segment.matNa) !== null ||
    dauBienDoi(segment.bienDoi) !== '' ||
    chinhMauCuaClip(segment) !== null ||
    // Mịn da (mũi DA 04/09): cũng KHÔNG mù — `gblur`/`blend`/`maskedmerge` là mắt lọc thật trên
    // nhánh hình, không cần thư viện add-in, không cần file nào trên đĩa, và probe chỉ định CỠ
    // chứ không định CÓ HAY KHÔNG. Hỏi qua `minDaCuaClip` chứ không `!!segment.da`, đúng lẽ của
    // dòng ngay trên: một object toàn số 0 KHÔNG dựng mắt lọc nào, và bắt nén lại vì nó là phiền
    // vô cớ.
    minDaCuaClip(segment) !== null ||
    // Hiệu ứng hình mới (HM-KT-07): cùng phép với ô 23 và `resolveClipAddIns` — núm ở mặc định không tính.
    hieuUngCuaClip(segment).length > 0 ||
    // Ghi đè dải màu nguồn (HM-FC-36): `zscale=rin=…` là mắt lọc thật trên nhánh hình — cùng phép với ô 24.
    daiMauHopLe(segment.daiMau) !== null ||
    // Chống rung (F10): cũng KHÔNG mù, và là ca CHẶT NHẤT trong ba — `vidstabtransform` nắn từng
    // pixel của từng khung, nên không có đường `-c copy` nào biểu diễn được nó. Luật:
    // «chống rung LUÔN re-encode, không có ngoại lệ».
    !!segment.chongRung ||
    // Phụ đề (F12): cũng KHÔNG mù — `ass=` vẽ chữ lên từng khung, không có đường `-c copy` nào
    // biểu diễn được. Đếm cue chứ không chỉ hỏi trường có mặt: một băng phụ đề RỖNG (nghe xong
    // rồi Đại ca xoá hết dòng) không nung gì cả, và bắt nén lại vì một mảng rỗng là phiền vô cớ.
    (segment.subtitles?.cues.length ?? 0) > 0
  );
}

/** Ba họ chữ caption (FC-11): sans / serif / script — map sang font stack hệ thống ở overlayStage.ts. */
export type CaptionFontFamily = 'sans' | 'serif' | 'script';

/** Canh lề caption NHIỀU DÒNG (FC-11 lát 3). Vắng = 'center' — hành vi của mọi caption cũ. */
export type CaptionAlign = 'left' | 'center' | 'right';

/**
 * MỘT HÀNG TRÊN THƯỚC (FC-2 mũi B2, 11/09) — luật đầy đủ ở `core/track.ts`, đọc ở đó trước khi
 * thêm một trường nào vào đây.
 *
 * Hai điều KHÔNG có mặt, và cả hai là quyết định chứ không phải thiếu sót:
 *   · KHÔNG mảng nội dung — `state.segments` vừa là track chính vừa là danh sách sinh FILE RA,
 *     nên mọi thứ lọt vào nó đẻ thêm một file, im lặng.
 *   · KHÔNG trường `z` — thứ tự chồng xưa nay LÀ thứ tự mảng `state.overlays`, ở cả hai đầu.
 */
export interface Track {
  id: string;
  kind: 'main' | 'overlay' | 'audio';
  /** Tên người dựng đặt. Vắng = nhãn mặc định theo loại + số thứ tự. */
  name?: string;
  /** Khoá: không sửa, không kéo, không thả vào. Chặn ở CỬA STORE, không chỉ ở giao diện. */
  locked?: boolean;
  /** Ẩn khỏi khung xem trước VÀ khỏi file ra — ẩn mà vẫn nung là màn hình nói dối. */
  hidden?: boolean;
  /** Câm (chỉ track tiếng). Cùng lẽ với `hidden`: câm mà vẫn trộn là tai nghe nói dối. */
  muted?: boolean;
}

export interface OverlayItem {
  id: string;
  /**
   * BỐN HỌ LỚP PHỦ. `adjust` thêm 11/09 (FC-4 — «adjustment layer»).
   *
   * VÌ SAO LỚP HIỆU CHỈNH LÀ MỘT `OverlayItem` CHỨ KHÔNG PHẢI MỘT MẢNG CẤP CAO MỚI: nó cần đúng
   * tám thứ mà họ overlay đã trả giá xong — z-order LÀ thứ tự mảng `state.overlays` (không có
   * trường `z`, xem `useStore` khối «thứ tự mảng»), in/out + tỉa + kéo trên lane, LUẬT GIAO NHAU
   * khi nung (`resolveClipAddIns`), con dấu qua `addInsDigestOf`, undo/redo (HistoryEntry đã chụp
   * `overlays`), tự lưu phiên, và cửa mồ côi. Đẻ mảng thứ tư là phải nối lại cả tám cửa ấy.
   *
   * Nó KHÔNG mang nội dung: không `contentUrl`, không `sourcePath`, không `text`. «Không mang
   * source» là chuyện của KIỂU, không phải một quy ước ai đó phải nhớ.
   */
  type: 'image' | 'video' | 'text' | 'adjust';
  contentUrl?: string;
  /**
   * B-ROLL ĐỌC TỪ GIÂY NÀO trong file của nó (FC-2 mũi B7, 11/09). Chỉ có nghĩa với `type:'video'`.
   *
   * Đây là mép trái CỦA ĐOẠN, không phải vị trí trên thước: `startTime` nói «đặt ở đâu», trường
   * này nói «phát từ đâu». Cùng cặp câu hỏi mà `MusicTrack.sourceOffsetSec` đã tách ra một lần —
   * và cùng lý do: một đoạn trải qua ba clip thì clip thứ hai phải đọc TIẾP, không phát lại từ
   * đầu (xem nhánh `type === 'video'` trong `resolveClipAddIns`).
   *
   * Vắng = 0. Dự án cũ không có trường này mở ra y nguyên.
   */
  sourceInSec?: number;
  matNa?: MatNa;
  /** Tốc độ riêng của B-roll; vắng = 1×. */
  tocDo?: TocDoClip;
  /**
   * ĐỘ DÀI FILE B-ROLL, giây FILE (HM-FC-31) — chỉ có nghĩa với `type:'video'`. CÙNG TÊN, CÙNG
   * hợp đồng với `MusicTrack.sourceDurationSec`: số > 0 = đo được · 0 = đã thử mà không đọc được (không
   * kẹp) · vắng = chưa đo (dự án cũ ⇒ hàng đo lười đo khi mở). Là thứ DUY NHẤT chặn được mép phải đòi
   * khung sau hết file — thiếu nó, FFmpeg và thẻ <video> cùng giữ khung cuối đứng im mà không ai báo.
   * Không vào argv, không vào con dấu. Luật: `core/doDaiBroll.ts`.
   */
  sourceDurationSec?: number;
  /**
   * TIẾNG CỦA B-ROLL (HM-FC-27) — chỉ có nghĩa với `type:'video'`. Âm lượng tuyến tính 0…1 của
   * luồng tiếng CHÍNH FILE B-roll, trộn vào file ra cùng cửa sổ với hình. VẮNG = CÂM (hành vi cũ), và 0
   * KHÔNG BAO GIỜ được ghi (`banVaTiengBroll` gỡ khoá) ⇒ lớp chưa ai đụng tới: argv trùng từng byte, con
   * dấu y nguyên. Luật + phép chuẩn hoá: `core/tiengBroll.ts`. ⚠️ ĐỔI BYTE FILE RA ⇒ ô `tieng=` trong con
   * dấu overlay (`addInCoverage`).
   */
  tiengBroll?: number;
  /**
   * CHẾ ĐỘ HOÀ TRỘN (HM-FC-11) — chỉ có nghĩa với `type:'image' | 'video'`. Tên = chữ CSS
   * `mix-blend-mode` (cùng nếp tab Thiết kế). VẮNG = Normal, và Normal KHÔNG BAO GIỜ được ghi: lớp chưa
   * ai đụng tới giữ đúng hình dạng cũ ⇒ argv trùng từng byte, con dấu y nguyên. Khung xem, file ra và
   * con dấu cùng hỏi `hoaTronCua` (core/hoaTron.ts). ⚠️ ĐỔI BYTE FILE RA ⇒ có ô trong con dấu overlay.
   */
  hoaTron?: import('./core/hoaTron').HoaTron;
  /**
   * HÀNG nào trên thước (FC-2 mũi B2, 11/09). TUỲ CHỌN — vắng = track mặc định của họ lớp phủ,
   * đúng khuôn `VideoSegment.sourceId`. Dự án cũ mở ra không đổi một phần tử nào.
   *
   * Nó CHỈ NHÓM. Thứ tự chồng vẫn là thứ tự mảng `state.overlays`; `trackId` thêm đúng một bất
   * biến lên mảng ấy (lớp của track dưới đứng trước), do `sapLaiTheoTrack` giữ.
   */
  trackId?: string;
  /**
   * ĐƯỜNG CONG THAM SỐ của lớp phủ này (FC-2 mũi B8/B9, 11/09) — bốn kênh: `x` · `y` · `xoay` ·
   * `mo`. Vắng / phẳng = KHÔNG một mắt lọc nào và không một pixel nào đổi.
   *
   * Mốc tính TỪ ĐẦU LỚP PHỦ, không từ đầu thước — kéo lớp sang phải không phải sửa một con số
   * nào. Luật ở `core/duongCong.ts`, và chữ «keyframe» KHÔNG được dùng ở đây (nó đã là khung I
   * của bộ nén trong kho này).
   */
  duongCong?: DuongCong;
  /**
   * BIÊN BẢN CHUYỂN ĐỘNG DỰNG SẴN Vào · Ra · Lặp (HM-FC-10) — «đã áp preset nào, bao nhiêu giây,
   * cho lớp dài bao nhiêu». KHÔNG phải sự thật của khung xem hay file ra: áp preset là GHI MỐC vào
   * `duongCong` ngay trên (quyết định 12 · C14); biên bản chỉ để ô chọn hiện đúng, hỏi «áp lại» khi lớp
   * đổi độ dài, và phân biệt mốc máy dựng với mốc tay. Không vào con dấu. Vắng = chưa từng áp.
   * Luật ở `core/chuyenDongMau.ts`.
   */
  chuyenDong?: ChuyenDongLop;
  text?: string;
  /**
   * TÊN ĐỌC ĐƯỢC do người dựng đặt (05/09, feedback R2 mục 1 — luật 2.7 «danh tính nói một lần,
   * tên đọc được»). Vắng = tiêu đề inspector rơi về «Ảnh n» (ảnh) hoặc chính câu chữ (chữ). Chỉ là
   * nhãn trong app: không đi vào argv/ffmpeg, không đổi hình ra; dự án cũ không có trường này mở
   * ra y nguyên. `text` của overlay ảnh VẪN là tên file (hiện ở nhóm Nội dung + tooltip thẻ).
   */
  name?: string;
  startTime: number; // relative to project timeline (seconds)
  duration: number; // in seconds
  positionX: number; // % 0-100
  positionY: number; // % 0-100
  fontSize?: number;
  /**
   * Cỡ ẢNH: chiều cao overlay ảnh tính theo % chiều cao khung hình. `undefined` = 18 (mặc định
   * lịch sử — hằng OVERLAY_HEIGHT_PERCENT của VideoPlayer và DEFAULT_OVERLAY_HEIGHT_PERCENT của
   * ffmpegArgs vốn đã cùng khai 18). Trước 21/08 model KHÔNG có trường này nên «layer ảnh không
   * đổi được kích thước» — preview đóng cứng 18%, còn khe `ImageAddIn.heightPercent` phía export
   * đã tồn tại sẵn mà không ai truyền. Trần bề ngang theo ĐỜI LUẬT (`luatCo` ngay dưới) — GIỐNG
   * NHAU ở preview lẫn export, hai đầu cùng một luật để preview không nói dối.
   */
  heightPercent?: number;
  /**
   * ĐỜI LUẬT CỠ của khung hình phủ (ảnh · B-roll) — 13/09, Boss: «ko thể kéo to hết cỡ canvas».
   * Vắng = đời 1: trần bề ngang 35 % khung (luật logo lịch sử) — dự án cũ mở ra y từng pixel.
   * `2` = đời 2: trần 400 % khung mỗi chiều, đủ phủ kín khung. Lớp mới sinh ra ở đời 2; lớp cũ
   * lên đời ở cú chỉnh cỡ đầu tiên, từ cỡ nhìn thấy. Luật và lý do: `core/coKhungHinh.ts`.
   * ⚠️ ĐỔI BYTE FILE RA (trần của `scale`) ⇒ có ô trong con dấu overlay (`addInCoverage`).
   */
  luatCo?: 2;
  /** Màu chữ caption `#rrggbb`; vắng = trắng. Từ FC-11 (22/08) có UI ghi (OverlayInspector). */
  color?: string;
  opacity: number;

  /**
   * ═══ LỚP HIỆU CHỈNH (`type: 'adjust'`, FC-4 11/09) — bốn trường, tất cả TUỲ CHỌN ═══════════
   *
   * BA TRƯỜNG ĐẦU MANG ĐÚNG TÊN CỦA CLIP (`mau` · `lutId` · `lutCuong`), và đó là cố ý: nhờ vậy
   * `chinhMauCuaClip` và `lutCuongCuaClip` (core/fingerprint.ts) — hai phép chuẩn hoá đã có gate
   * canh — nhận thẳng một lớp hiệu chỉnh mà không cần một bản chép thứ hai. Một phép chuẩn hoá
   * thứ hai cho cùng chín núm là chỗ để hai đường lệch nhau về sau.
   *
   * `opacity` (trường chung ngay trên) là ĐỘ MẠNH của cả lớp: 0 = KHÔNG mắt lọc nào được dựng
   * (identity), 1 = áp trọn. Cửa ấy cài ở `resolveClipAddIns` chứ không ở
   * ffmpeg — bỏ ở biên đọc thì argv trùng từng byte với clip chưa từng có lớp nào.
   */
  /** Chín núm chỉnh màu của LỚP (cùng miền, cùng phép kẹp với `VideoSegment.mau`). */
  mau?: ChinhMau;
  /**
   * Ba núm DA của LỚP — mịn · đều màu · trắng (13/09, Boss: «layer adjustment cũng cần có thêm chức
   * năng smooth skin»). Cùng tên, cùng miền, cùng phép chuẩn hoá (`minDaCuaClip`) với
   * `VideoSegment.da`; đi TRƯỚC chín núm màu và LUT của chính lớp, cùng lý do như ở clip: mặt nạ da
   * đọc Cb/Cr của hình CHƯA bị lớp nhuộm. Luật chung ở `core/lopDieuChinh.ts`.
   */
  da?: MinDa;
  /** LUT của LỚP — id trong kho, không phải đường dẫn (cùng luật với `VideoSegment.lutId`). */
  lutId?: string;
  /** Cường độ LUT của lớp, 0…1. Vắng = 1. */
  lutCuong?: number;
  /** Công tắc tắt tạm lớp mà không xoá nó. `true` = bỏ qua hẳn khi nung và khi xem thử. */
  tat?: boolean;
  /**
   * HIỆU ỨNG HÌNH của LỚP (HM-FC-12 lát 3) — CÙNG trường, cùng sổ `hieuUng/`, cùng phép chuẩn hoá
   * (`hieuUngCuaClip`) với `VideoSegment.hieuUng`. Chạy SAU màu + LUT của chính lớp, rồi cả nhánh trộn theo
   * độ mạnh của lớp (`chuoiLopCoDa`, engine/ffmpegArgs.ts). Vắng / mọi hiệu ứng ở mặc định ⇒ lớp y hệt trước (argv, con dấu).
   */
  hieuUng?: HieuUngClip | null;

  /**
   * KIỂU CHỮ CAPTION (FC-11, 22/08) — bốn trường TUỲ CHỌN, vắng mặt = hành vi lịch sử (pill
   * slate-900 75%, sans 600), nên dự án cũ/fixture argv không đổi một byte. Preview (VideoPlayer)
   * và file ra (textRender) cùng đọc qua `captionStyleOf`/`captionFontCss` của overlayStage.ts.
   */
  /** Có vẽ nền pill sau chữ không. Vắng = có. */
  pill?: boolean;
  /** Màu nền pill `#rrggbb`. Vắng = DEFAULT_PILL_COLOR. */
  pillColor?: string;
  /** Độ mờ nền pill 0..1 (riêng với `opacity` của cả overlay). Vắng = DEFAULT_PILL_OPACITY. */
  pillOpacity?: number;
  /** Họ chữ — font HỆ THỐNG qua generic family (luật §G2: không chép font vào app). Vắng = sans. */
  fontFamily?: CaptionFontFamily;

  /**
   * XOAY · VIỀN · BÓNG · CANH LỀ (FC-11 lát 3 + FC-12 xoay, 22/08) — năm trường TUỲ CHỌN nữa,
   * cùng một hợp đồng với bốn trường FC-11 ngay trên: VẮNG MẶT = y hệt hôm nay, nên dự án cũ mở
   * ra không đổi một pixel và argv của clip không mang chúng không đổi một byte.
   */
  /**
   * Góc xoay, ĐỘ, thuận chiều kim đồng hồ, quanh TÂM overlay (`positionX/Y`). Vắng = 0.
   *
   * Xoay quanh tâm là điều kiện để `centreExpr` của exporter khỏi phải biết gì về góc: hộp bao
   * nở ra đối xứng nên tâm vẫn là tâm. Chữ thì xoay ngay lúc vẽ PNG (trình duyệt đã cầm bút);
   * ảnh thì bộ lọc `rotate` của FFmpeg xoay (xem ffmpegArgs.ts) — hai đường khác nhau vì hai
   * đầu vào khác nhau, nhưng cùng một công thức hộp bao `rotatedSize`.
   */
  rotationDeg?: number;
  /** Bề dày viền chữ, px trên khung chuẩn 720 (cùng đơn vị `fontSize`). Vắng/0 = không viền. */
  strokeWidth?: number;
  /** Màu viền chữ `#rrggbb`. Vắng = đen. Chỉ có nghĩa khi `strokeWidth > 0`. */
  strokeColor?: string;
  /** Bóng đổ mềm sau chữ — CÔNG TẮC, thông số cố định theo tỉ lệ cỡ chữ. Vắng = không bóng. */
  shadow?: boolean;
  /** Canh lề caption nhiều dòng. Vắng = 'center'. */
  align?: CaptionAlign;
  /**
   * HỘP CHỮ (HM-FC-19) — bề rộng vùng chữ, px trên KHUNG CHUẨN 720 (cùng đơn vị `fontSize`).
   * Có ⇒ chữ tự xuống dòng ở ranh giới từ trong bề rộng ấy, canh lề trong hộp; vắng = chỉ xuống dòng ở
   * chỗ người dựng gõ Enter (hành vi lịch sử, PNG trùng byte). Luật ở `core/chuHop.ts`.
   * ⚠️ ĐỔI PIXEL FILE RA ⇒ có ô nhãn `hop=` trong con dấu lớp phủ (`addInCoverage`).
   */
  hopRong?: number;
  /** TỰ CO cho vừa 1 · 2 · 3 dòng trong hộp (chỉ có nghĩa khi có `hopRong`). Vắng = không co. */
  tuCo?: 1 | 2 | 3;

  /**
   * Where the picked file really is on disk, for FFmpeg.
   *
   * `contentUrl` is what an `<img>` loads, and it is never a path: `blob:` in the browser and
   * `asset://` inside the Tauri webview, neither of which FFmpeg can open. Only
   * `engine.pickMedia` knows the real one, so if it is not carried here the operator can position
   * an overlay, preview it, and have it silently dropped from the render — the exporter reports
   * "the app does not know where that file is on disk" and copies the clip untouched.
   *
   * Optional because a text overlay has no file, and because the browser build has no path to give
   * (its `web:` sentinel is refused by `burnablePath` and falls back to the exported script).
   */
  sourcePath?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  audioUrl: string;
  startTime: number; // offset on timeline in seconds
  duration: number;
  volume: number; // 0 to 1
  isMuted: boolean;
  /** HÀNG nào trên thước (FC-2 mũi B2). Vắng = track tiếng mặc định. Xem `OverlayItem.trackId`. */
  trackId?: string;
  /**
   * ĐƯỜNG CONG của dải nhạc (FC-2 mũi B9, 11/09) — MỘT kênh: `amLuong`. Vắng / phẳng = núm
   * `volume` tĩnh, argv không đổi một byte.
   *
   * Đây là thứ trả lời câu «nhỏ nhạc xuống lúc người ta nói» mà `fadeInSec`/`fadeOutSec` không
   * trả lời được: hai núm ấy chỉ có hai dốc, ở hai đầu dải. Mốc tính từ ĐẦU DẢI.
   */
  duongCong?: DuongCong;
  fadeInSec?: number; // Fade in volume duration in seconds
  fadeOutSec?: number; // Fade out volume duration in seconds

  /** The audio file's real path on disk. Same story as `OverlayItem.sourcePath`. */
  sourcePath?: string;

  /**
   * How far INTO the audio file this clip starts, in seconds.
   *
   * The audio half of the cardinal rule. `startTime` says where the bed is drawn; this says where
   * inside the file playback begins, and only a left trim writes it. Without it, dragging a music
   * clip's left handle shortens the block on screen while the export still plays the file from
   * 0:00 — the timeline showing a trim that the rendered clip does not have.
   */
  sourceOffsetSec?: number;

  /**
   * The file's measured length, or absent/0 when it could not be read.
   *
   * The only thing that can stop a right trim claiming audio the file does not contain. Zero means
   * "no upper bound" rather than "empty file", for the same reason `isProvisionalSource` exists:
   * a guessed ceiling that silently shortens the operator's clip is worse than none.
   */
  sourceDurationSec?: number;

  /**
   * TỐC ĐỘ CỦA DẢI (Boss chọn «dải tiếng mang tốc độ»). CHỈ dải tách từ một clip đổi
   * tốc độ mới có: `tachAmThanh` chép `tocDo` của clip sang, để lời thoại vẫn đi cùng hình 2× / 0,5×
   * sau khi tách. Nhạc người dựng kéo vào không bao giờ có ⇒ argv, con dấu và khung xem y từng byte.
   *
   * HỆ TOẠ ĐỘ, và đây là chỗ dễ sai: `startTime`/`duration`/fade/đường cong vẫn là giây THƯỚC; chỉ
   * `sourceOffsetSec`/`sourceDurationSec` là giây FILE. Giây thước `t` của dải đọc file tại
   * `sourceOffsetSec + t × rate` — MỘT công thức ở `core/nhacMoc.ts`, xem trước và đường xuất cùng đọc.
   * Tách xong thì dải độc lập với clip: đổi tốc độ clip sau đó không đổi tốc độ dải (nếp CapCut).
   */
  tocDo?: TocDoClip;

  /**
   * NHỊP CỦA BẢN NHẠC (mũi C, 23/08) — kết quả `POST /nhip`, bám vào chính bed nó mô tả.
   *
   * VÌ SAO KHÔNG ĐẺ MỘT KHO RIÊNG: một bảng `Record<musicId, PhanTichNhac>` ở store là một thứ
   * nữa phải serialize, phải khôi phục, phải dọn khi bed bị xoá — ba chỗ để lệch pha với sự
   * thật. Treo vào `MusicTrack` thì nó tự đi theo `fastcut-session.json` và `.fastcut.json` qua
   * schema đã có, tự chết cùng bed, và `deleteMusicTrack` không phải học thêm một việc.
   *
   * CẢ HAI ĐỀU TUỲ CHỌN, và đó là hợp đồng: file dự án v1/v2 cũ không có chúng, mở ra phải
   * nguyên vẹn; bed người dựng tự kéo vào cũng không có chúng, và Fast Cut chạy y như trước.
   * Vắng mặt = «chưa dò», không phải «không có nhịp».
   */
  bpm?: number;
  /** Mốc nhịp, giây tính từ ĐẦU FILE nhạc (không phải từ `startTime` trên timeline). */
  nhip?: number[];

  /**
   * LÀM SẠCH GIỌNG (C10 · HM-AI-08 + HM-FC-17) — dải phát và xuất từ một FILE WAV MỚI đã qua
   * chuỗi lọc giọng; tiếng gốc (`sourcePath`, `audioUrl`, chuỗi tiếng của clip) KHÔNG đổi một byte.
   * Vắng = như trước, argv/con dấu/khung xem y từng byte. Xem `engine/lamSachGiong.ts`.
   */
  giongSach?: GiongSach;
}

/**
 * Ý ĐỊNH «làm sạch giọng» của một dải + file đã làm (nếu phiên này có).
 *
 * `phienBan` là thứ ĐƯỢC LƯU; `duong`/`url` là của PHIÊN — file nằm trong sân tiếng (tạm, dọn lúc thoát),
 * nên bộ đọc dự án bỏ hai trường ấy và `useLamSachGiongTuDong` làm lại từ nguồn (chuỗi tất định). Khi
 * `duong` vắng, exporter và khung xem CÙNG đọc tiếng gốc — không bao giờ một bên sạch một bên gốc.
 */
export interface GiongSach {
  /** Phiên bản chuỗi lọc (`PHIEN_BAN_LAM_SACH`). Đổi chuỗi ⇒ đổi số ⇒ file cũ không còn đúng. */
  phienBan: number;
  /** WAV đã làm sạch trên đĩa — exporter `-i` nó THAY `sourcePath`. */
  duong?: string;
  /** URL phát được của cùng file — thẻ `<audio>` phát nó THAY `audioUrl`. */
  url?: string;
}

export interface ExportProgress {
  segmentId: string;
  segmentTag: string;
  status: 'pending' | 'rendering' | 'completed' | 'failed';
  progressPercent: number;
  blob?: Blob;
  downloadUrl?: string;
  fileName?: string;
  errorMessage?: string;
  /**
   * Something worth saying about a clip that SUCCEEDED — carried from `CutOutcome.note`.
   *
   * Distinct from `errorMessage`, which means the clip is not on disk. Today this is how a batch
   * that quietly stepped down from a video chip to the processor gets to say so instead of only
   * being three times slower than the dialog promised.
   */
  note?: string;
  /**
   * CHẶNG đang chạy khi nó không phải «đang cắt» — mang thẳng từ `CutProgress.chang` (mũi F5).
   *
   * `canTieng` = lượt ĐO của chuẩn âm lượng cả băng. Hộp RENDER đổi chữ trên dòng ấy thay vì để
   * thanh tiến độ chạy lại từ đầu mà không nói gì. `toDuyet` = clip đã ghi xong, đang làm tờ duyệt
   * khung + ảnh bìa bên cạnh nó (HM-FC-25).
   */
  chang?: 'canTieng' | 'doRung' | 'toDuyet';
}

/**
 * Machine-level preferences, as opposed to per-batch cut settings. Snapping is not here: it reads
 * `state.autoSnapping`, shared by the Control Center checkbox and the SNAP chip; the output folder is
 * `cutSettings.outputDir`.
 */
export interface SystemConfig {
  timelineZoom: number;
}
