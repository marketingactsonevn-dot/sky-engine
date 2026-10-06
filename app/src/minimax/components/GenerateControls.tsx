/**
 * GENERATE CONTROLS — the PARAMETER PANEL of the Create column:
 * tỉ lệ khung → độ dài → chất lượng → bộ nhớ → seed. KHÔNG còn cái nút.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÚT ĐÃ DỌN SANG `CreateAction.tsx` (mũi XẤU-A, 29/08) — VÀ ĐÓ LÀ MỘT PHÉP CHIA VAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đo bằng Chrome thật: đứng cuối bảng thông số, nút TẠO VIDEO chìm dưới đáy ô cuộn **78 px** ở
 * cửa sổ 1512×950 và **228 px** ở 1280×800 — tức việc chính của workspace không nhìn thấy được
 * ở cả hai cỡ. Nút nay ghim ở chân cột, ngoài dòng chảy cuộn; file này chỉ còn cầm THÔNG SỐ.
 * Con số của phép đo, và vì sao chân ghim là đúng khuôn, nằm ở đầu `CreateAction.tsx`.
 *
 * HAI LUẬT SẢN PHẨM file này còn gánh:
 *
 *  · KHÔNG LỘ CỜ h3 THÔ: người dùng thấy Draft/Balanced/High và Fast/Low
 *    Memory — không bao giờ thấy reuse/layers/ssd-streaming. Con số kỹ thuật nằm yên trong
 *    `core/presets.ts`, đây chỉ bày TÊN mức.
 *
 *  · Ô ĐỘ DÀI VÀ Ô SEED TỰ BÁO SAI TẠI CHỖ (`aria-invalid` + câu ngay dưới ô). Việc KHOÁ nút
 *    theo cùng những mã lỗi ấy là của `CreateAction` — nó hỏi lại `validateRequest` trên chính
 *    các trường trong store, nên hai bên không thể lệch nhau: một nguồn sự thật, hai chỗ đọc.
 */
import { useState } from 'react';
import { Field, SegmentedControl } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { ASPECT_ORDER, ASPECT_SIZES, LONG_CLIP_WARN_FRAMES, isLongClip } from '../core/presets';
import {
  actualSecondsForFrames,
  DURATION_PRESETS_S,
  frameCountForSeconds,
  MINIMAX_FPS,
} from '../core/timing';
import {
  MAX_DURATION_S,
  MIN_DURATION_S,
  parseDurationInput,
  validateDuration,
  validateSeed,
} from '../core/validation';
import type { MiniMaxAspect, MiniMaxMemoryMode, MiniMaxPreset } from '../core/types';
import { useStore } from '../store/useStore';

/** «10.125» → «10.13s», «10» → «10s» — độ dài THẬT hiện cạnh mốc người dùng chọn. */
function formatSeconds(sec: number): string {
  return `${Number(sec.toFixed(2))}s`;
}

export function GenerateControls() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ (mảng references là mảng
  // sống trong store — tham chiếu ổn định, hợp lệ).
  const modeTab = useStore((s) => s.modeTab);
  const aspect = useStore((s) => s.aspect);
  const durationSec = useStore((s) => s.durationSec);
  const preset = useStore((s) => s.preset);
  const memoryMode = useStore((s) => s.memoryMode);
  const seed = useStore((s) => s.seed);
  const setAspect = useStore((s) => s.setAspect);
  const setDurationSec = useStore((s) => s.setDurationSec);
  const setPreset = useStore((s) => s.setPreset);
  const setMemoryMode = useStore((s) => s.setMemoryMode);
  const setSeed = useStore((s) => s.setSeed);

  /* «Custom» là trạng thái CỦA RIÊNG UI (mốc 5/10/15 vẫn chọn được qua ô số), nên nó sống ở
     component: bấm Custom xong gõ đúng 10 thì store chỉ biết «10 giây», không cần biết người
     dùng đi đường nào tới con số đó. */
  const [customOpen, setCustomOpen] = useState(() => !DURATION_PRESETS_S.includes(durationSec));
  /* CHỮ NGƯỜI ĐANG GÕ, tách khỏi con số trong store (28/08, điểm 7). Hai thứ này KHÔNG phải
     một: xoá trắng ô để gõ lại là một trạng thái hợp lệ của bàn phím nhưng KHÔNG phải một số
     giây hợp lệ. Nếu ô đọc thẳng từ store thì mọi ký tự dở dang bị store «sửa» lại dưới tay
     người gõ — kiểu input tự tiện mà luật SEED ngay dưới đây cũng cấm. */
  const [customText, setCustomText] = useState(() => String(durationSec));

  const size = ASPECT_SIZES[aspect];

  /* ══════════════════════════════════════════════════════════════════════════════════════
     TAB PHÓNG TO — NÚT RIÊNG, ĐƯỜNG RIÊNG (điểm 5; nối đường thật 28/08, mũi UPSCALE)
     ══════════════════════════════════════════════════════════════════════════════════════
     Vẫn KHÔNG bày tỉ lệ / độ dài / chất lượng / bộ nhớ / seed: chúng là tham số SINH video từ
     prompt, chúng không có nghĩa gì khi việc cần làm là phóng to một video đã có. Bày chúng ở
     đây là hứa rằng chúng có tác dụng — luật đó không đổi vì mode này đã chạy được.

     NÚT của mode ấy nay ở CHÂN GHIM của cột (`CreateAction.tsx`, mũi XẤU-A 29/08) — nên ở đây
     tab Phóng to chỉ còn nghĩa «không có thông số nào để bày», tức không vẽ gì cả. */
  if (modeTab === 'upscale') {
    return null;
  }

  // Số frame thật chỉ có nghĩa khi duration hợp lệ — duration sai thì hint nhường chỗ cho câu
  // lỗi. Hỏi THẲNG `validateDuration` chứ không lọc mã trong `codes`: ô số phải đỏ vì chính nó
  // sai, không phải vì cả bản nháp còn thiếu prompt.
  const durationValid = validateDuration(durationSec).length === 0;
  const frames = frameCountForSeconds(durationSec);

  const seedInvalid = validateSeed(seed).length > 0;

  return (
    <div className="flex flex-col gap-4">
      {/* ── ASPECT RATIO — the ratio button is a layout intent; the REAL size is written right
          below (only the actual native output size is stated, e.g. 16:9 renders 1344×768). */}
      <Field
        label={t('Aspect ratio')}
        hint={t('Native output: {w} × {h} px', { w: size.width, h: size.height })}
      >
        <SegmentedControl<MiniMaxAspect>
          fullWidth
          aria-label={t('Aspect ratio')}
          value={aspect}
          onChange={setAspect}
          options={ASPECT_ORDER.map((a) => ({ value: a, label: a }))}
        />
      </Field>

      {/* ── ĐỘ DÀI — ba mốc + «Tuỳ ý». Khuôn temporal 5+17n làm «10s» thật ra là
          10.125s; hint nói thẳng con số thật thay vì để preview «nói dối» độ dài.

          Ô NHẬP XUỐNG HÀNG RIÊNG (28/08, phản hồi Đại ca điểm 7). Bản trước nhét nó vào CÙNG
          hàng với thanh bốn nấc, trong một cột rộng 360px — thanh bị bóp, ô số còn 80px, và
          «Tuỳ ý» trông như không mở được gì. Một hàng riêng cho ô số là chỗ duy nhất nó đủ
          rộng để gõ và đủ rộng để nói ra số frame của chính nó. */}
      <Field
        label={t('Duration')}
        /* ── CẢNH BÁO ĐOẠN DÀI (mũi SETUP 30/08) ──────────────────────────────────────────
           Trước hôm nay app cho kéo tới 362 khung mà KHÔNG nói một câu nào về cái giá. Chi phí
           attention siêu tuyến tính theo số token, mà token tỉ lệ số khung — 15 giây KHÔNG phải
           «gấp ba 5 giây».

           CHIA LÀM HAI THEO ĐÚNG LUẬT CỦA `Field` (xem chú thích trong `ui/Field.tsx`): phần
           NGƯỜI DÙNG PHẢI THẤY MÀ KHÔNG PHẢI HỎI đi vào `hint` — và nó phải NGẮN, vì mặc định
           của app là 10 giây nên gần như ai cũng thấy nó, và một đoạn văn thường trực ở đây là
           đúng thứ Đại ca đã bảo dọn (`check:chu` đóng đinh trần ký tự của cả màn). Phần GIẢNG
           — vì sao đắt, và làm gì thay thế — đi vào `info`, hỏi một lần rồi thôi.

           ⚠️ CẢ HAI CÂU ĐỀU CẤM MANG MỘT CON SỐ PHÚT. Chưa ai đo đường cong ấy trên máy này, và
           một con số bịa ra sẽ được người dùng lấy làm kế hoạch. Chỉ nói XU HƯỚNG + lối đi vòng
           ĐÃ CÓ SẴN trong chính app (Fast Cut). Khi nào có bảng đo thật
           (`npm run minimax:do-preset`) thì mới được thay xu hướng bằng số. */
        info={t(
          'Long clips get expensive fast. For anything longer, render several {n}-frame scenes and join them in Fast Cut.',
          { n: LONG_CLIP_WARN_FRAMES },
        )}
        hint={
          durationValid
            ? t('{frames} frames · {sec} at {fps} fps', {
                frames,
                sec: formatSeconds(actualSecondsForFrames(frames)),
                fps: MINIMAX_FPS,
              }) + (isLongClip(frames) ? ` · ${t('gets costly fast')}` : '')
            : t('Duration must be between 1 and 15 seconds.')
        }
      >
        <div className="flex flex-col gap-2">
          <SegmentedControl<string>
            fullWidth
            aria-label={t('Duration')}
            value={customOpen ? 'custom' : String(durationSec)}
            options={[
              ...DURATION_PRESETS_S.map((s) => ({
                value: String(s),
                label: `${s}s`,
                onClick: () => {
                  setCustomOpen(false);
                  setCustomText(String(s));
                  setDurationSec(s);
                },
              })),
              { value: 'custom', label: t('Custom'), onClick: () => setCustomOpen(true) },
            ]}
          />
          {customOpen ? (
            <div className="flex items-center gap-2">
              {/* `inputMode="decimal"` chứ không `type="number"`: mũi tên tăng/giảm của trình
                  duyệt là một control thứ hai không ai thiết kế, và `valueAsNumber` trả NaN cho
                  MỌI ký tự dở dang nên không phân biệt được «đang gõ» với «gõ bậy». Ở đây chữ
                  người gõ đi qua `parseDurationInput` — một chỗ, có gate. */}
              <input
                id="minimax-duration-custom"
                inputMode="decimal"
                value={customText}
                onChange={(e) => {
                  setCustomText(e.target.value);
                  // Số KHÔNG đọc được cũng đẩy xuống store (thành NaN): nút Generate phải TỐI
                  // ĐI ngay lúc ô sai, chứ không giữ con số hợp lệ cũ rồi chạy một độ dài mà
                  // người dùng tưởng đã đổi.
                  setDurationSec(parseDurationInput(e.target.value));
                }}
                aria-label={t('Seconds, 1–15')}
                aria-invalid={!durationValid}
                title={t('Seconds, 1–15')}
                placeholder={t('Seconds, 1–15')}
                className="h-control-md w-24 shrink-0 rounded-control border border-hairline bg-surface px-3 text-mono text-ink placeholder:text-ink-mute"
              />
              {/* Đơn vị đứng NGOÀI ô: nhét chữ «s» vào trong ô là người dùng phải xoá nó để gõ. */}
              <span className="shrink-0 text-body text-ink-soft">{t('seconds')}</span>
              {/* Số frame của chính con số vừa gõ — đúng thứ ba nấc sẵn đã có ở hint. Sai thì
                  nhường chỗ cho câu tiếng người, không hiện một con số frame vô nghĩa. */}
              <span className="min-w-0 flex-1 truncate text-right text-caption text-ink-soft">
                {durationValid
                  ? t('{frames} frames', { frames })
                  : t('Between {min} and {max} seconds.', { min: MIN_DURATION_S, max: MAX_DURATION_S })}
              </span>
            </div>
          ) : null}
        </div>
      </Field>

      {/* ── QUALITY — three level NAMES, not one technical flag. */}
      <Field
        label={t('Quality')}
        /* `info`, cùng lẽ với ô MEMORY ngay dưới (mũi TEXT, 29/08). */
        info={
          preset === 'draft'
            ? t('A quick pass to test the prompt.')
            : preset === 'balanced'
              ? t('The validated default — speed and fidelity in balance.')
              : t('Slowest, highest fidelity.')
        }
        /* TAY-A9 I3 (26/09): mặc định (cài mới) là Balanced 20 bước — mức đã giữ chủ thể F2V
           (`docs/WS-MINIMAX.md` §3.2 điều 2: 6 bước tan từ khung ~14, 20 bước giữ). Chọn Draft ở F2V
           là lựa chọn TƯỜNG MINH nên nói giới hạn một dòng, không số khung (10 bước chưa đo). */
        hint={modeTab === 'f2v' && preset === 'draft' ? t('Fewer steps: the F2V subject can drift from the start frame.') : undefined}
      >
        <SegmentedControl<MiniMaxPreset>
          fullWidth
          aria-label={t('Quality')}
          value={preset}
          onChange={setPreset}
          options={[
            { value: 'draft', label: t('Draft') },
            { value: 'balanced', label: t('Balanced') },
            { value: 'high', label: t('High') },
          ]}
        />
      </Field>

      {/* ── MEMORY — the two modes, described with the settled UI copy. */}
      <Field
        label={t('Memory')}
        /* `info` (mũi TEXT, 29/08): câu này TẢ chế độ đang chọn, mà hai nhãn «Fast» / «Low Memory»
           đã nói đúng điều đó rồi — nó là lời giảng, không phải trạng thái. Vẫn đổi theo chế độ
           đang chọn, nên mở chấm ra vẫn đọc được đúng lời của chế độ đang đứng. */
        info={
          memoryMode === 'fast'
            ? t('Keeps the model in RAM so the next generate starts faster. Recommended for 96 GB+ machines.')
            : t('Uses less RAM, renders slower. For machines running other AI apps or with less RAM.')
        }
      >
        <SegmentedControl<MiniMaxMemoryMode>
          fullWidth
          aria-label={t('Memory')}
          value={memoryMode}
          onChange={setMemoryMode}
          options={[
            { value: 'fast', label: t('Fast') },
            { value: 'lowMemory', label: t('Low Memory') },
          ]}
        />
      </Field>

      {/* ── SEED — chuỗi chữ số hoặc trống = ngẫu nhiên. Gõ sai KHÔNG bị chặn phím (chặn phím là
          input «tự sửa lời người gõ»), chỉ báo đỏ tại chỗ + khoá nút Generate. */}
      <Field
        label={t('Seed')}
        htmlFor="minimax-seed"
        /* HAI NỬA CỦA MỘT `hint` CŨ, TÁCH ĐÔI THEO ĐÚNG LUẬT Ở `Field.tsx` (mũi TEXT, 29/08):
           câu báo gõ sai là LỖI — nó phải đập vào mắt ngay, không được nấp sau một cú rê chuột,
           nên nó ở lại `hint` thường trực. Câu dạy seed là gì thì vào chấm «?». Gộp chung như cũ
           thì muốn giấu lời giảng là giấu luôn lời báo lỗi. */
        hint={seedInvalid ? t('Seed must be digits only, up to 19.') : undefined}
        info={t('Same seed, same settings — same video. Leave empty for random.')}
      >
        <input
          id="minimax-seed"
          inputMode="numeric"
          value={seed}
          onChange={(e) => setSeed(e.target.value)}
          placeholder={t('Random')}
          className="h-control-md w-full rounded-control border border-hairline bg-surface px-3 text-mono text-ink placeholder:text-ink-mute"
        />
      </Field>

    </div>
  );
}
