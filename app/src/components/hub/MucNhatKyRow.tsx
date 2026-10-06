/**
 * CẤP ĐỘ NHẬT KÝ — một hàng trong mục «Bảo trì & nhật ký», tab Hệ thống (05/09, feedback vòng 3).
 *
 * =================================================================================================
 * VÌ SAO NÓ Ở ĐÂY CHỨ KHÔNG PHẢI MỘT MỤC RIÊNG
 * =================================================================================================
 * Nhóm `logging` của sổ đăng ký có 0 núm, nên trước đợt này nó chỉ là một cái TÊN trong câu «chưa
 * kê: 9 nhóm». Cái nó thật sự cần không phải một thanh trượt mà là ba thứ, và hai trong ba đã có
 * từ 04/09 ngay tại mục này: ĐƯỜNG DẪN thư mục log (+ số file, cỡ tổng) và NÚT gom log gửi đi.
 * Thứ ba là CẤP ĐỘ — trước đợt này chỉ đổi được bằng biến môi trường, tức phải mở Terminal. Nên
 * hàng này đứng cạnh hai thứ kia, không đẻ ra một mục thứ hai nói về cùng một chủ đề (§Q3).
 *
 * =================================================================================================
 * BA CA, BA MÀN HÌNH KHÁC NHAU — KHÔNG CA NÀO ĐƯỢC IM LẶNG
 * =================================================================================================
 *   · ENGINE CŨ (không có route `/logs/level`) ⇒ KHÔNG VẼ GÌ. Một ô chọn bấm vào rồi báo 404 tệ
 *     hơn hẳn một ô không có mặt.
 *   · BIẾN MÔI TRƯỜNG ĐANG ÉP (`fromEnv`) ⇒ ô chọn KHOÁ, kèm câu nói ra tên biến. Bày một ô bấm
 *     được mà bấm xong giá trị nhảy về chỗ cũ là nói dối người dùng.
 *   · THƯỜNG ⇒ ô chọn bốn cấp, ghi xuống `<config>/nhatky.json` và ÁP NGAY lên logger đang sống.
 *
 * Giá trị vẽ theo CÂU TRẢ LỜI CỦA ENGINE, không theo state lạc quan — cùng lệ `putTuning`: engine
 * mới là nơi quyết định cấp độ nào đang hiệu lực.
 */
import React from 'react';

import { Callout, Select, SettingRow } from '../ui';
import { useT } from '../../lib/i18n';
import { logLevel, setLogLevel, type LogLevelInfo } from '../../lib/api';

/**
 * Lọc câu trả lời của engine về đúng hình dạng, hoặc `null`.
 *
 * BẮT ĐƯỢC BẰNG `check:muot` (05/09, bước 98 của lượt bấm ngẫu nhiên): một engine — hoặc một
 * `fetch` giả của gate — trả `200 {}` cho MỌI route. `tt.levels.map` khi đó ném và **cả cây React
 * sập còn 0 node** ngay lúc bấm tab «Hệ thống». Đây đúng bài `params.from_dict`: một hình dạng lạ
 * phải rơi về «không có gì», không được rơi vào giữa một lượt render.
 */
function locTraLoi(v: unknown): LogLevelInfo | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const muc = Array.isArray(o.levels) ? o.levels.filter((x): x is string => typeof x === 'string') : [];
  if (muc.length === 0 || typeof o.level !== 'string') return null;
  return {
    level: o.level,
    levels: muc,
    default: typeof o.default === 'string' ? o.default : muc[0],
    fromEnv: o.fromEnv === true,
    envName: typeof o.envName === 'string' ? o.envName : 'RETOUCH_LOG_LEVEL',
  };
}

export function MucNhatKyRow({ domId }: { domId: string }) {
  const t = useT();
  const [tt, setTt] = React.useState<LogLevelInfo | null>(null);
  const [dangLuu, setDangLuu] = React.useState(false);
  const [loi, setLoi] = React.useState<string | null>(null);

  React.useEffect(() => {
    let song = true;
    void logLevel()
      .then((v) => { if (song) setTt(locTraLoi(v)); })
      /* Engine cũ ⇒ 404 ⇒ hàng không mọc. Không toast: đây không phải một việc người dùng vừa bấm. */
      .catch(() => { if (song) setTt(null); });
    return () => { song = false; };
  }, []);

  const doi = React.useCallback((muc: string) => {
    setLoi(null);
    setDangLuu(true);
    void setLogLevel(muc)
      /* Cùng lưới lọc với lượt nạp: `PUT` trả hình dạng lạ thì GIỮ nguyên cái đang bày, đừng
         xoá mất hàng dưới chân người vừa bấm. */
      .then((v) => setTt((cu) => locTraLoi(v) ?? cu))
      .catch((e: unknown) => setLoi(typeof e === 'string' ? e : (e as Error)?.message ?? 'khac'))
      .finally(() => setDangLuu(false));
  }, []);

  if (tt === null) return null;

  const id = `${domId}-muc-log`;
  return (
    <>
      <SettingRow
        id={id}
        label={t('Log detail')}
        info={t('How much the engine writes to engine.log. DEBUG is for chasing a bug — it fills the 5 × 2 MB rotation in minutes, so put it back on INFO afterwards.')}
        disabled={tt.fromEnv || dangLuu}
        control={(
          <Select
            id={id}
            size="sm"
            wrapperClassName="w-36"
            value={tt.level}
            disabled={tt.fromEnv || dangLuu}
            title={tt.fromEnv
              ? t('{env} is set in this session — it wins over the saved setting.', { env: tt.envName })
              : undefined}
            onChange={(e) => doi(e.currentTarget.value)}
          >
            {tt.levels.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
        )}
      />
      {tt.fromEnv ? (
        <Callout tone="neutral" size="sm">
          {t('{env} is set in this session — it wins over the saved setting.', { env: tt.envName })}
        </Callout>
      ) : null}
      {loi !== null ? (
        <Callout tone="error" size="sm">
          <p>{t('The engine did not accept that log level.')}</p>
          <p className="mt-1 text-mono-sm">{loi}</p>
        </Callout>
      ) : null}
    </>
  );
}
