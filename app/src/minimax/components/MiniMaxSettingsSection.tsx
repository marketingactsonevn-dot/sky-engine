/**
 * MỤC «MINIMAX» TRONG TRUNG TÂM CẤU HÌNH — bơm qua slot `minimaxSlot`, cùng khuôn với
 * `CutSettingsSection` / `DownloadSettingsSection`: ControlCenter không biết store MiniMax, vỏ app
 * bơm cụm này vào.
 *
 * KHUÔN (chuẩn hoá 04/09): ControlCenter dựng `MiniMaxEngineBlock` (nhãn «Engine &
 * model») NGAY TRÊN slot này; phần còn lại của section 1 là hai `ModelCard` FL2VA/Ref2VA
 * (`ModelPanel`) + thư mục model, rồi section «Thư mục» (thư mục xuất) — cả hai trong
 * `SettingsPanel`. Không tiêu đề con tự vẽ nữa: `SectionLabel` là primitive chung.
 *
 * ĐÂY LÀ CHỖ Ở DUY NHẤT của hai tab Models/Settings cũ — `verify-ui-shell` nhóm 2 canh chúng
 * không mọc lại giữa thân workspace.
 *
 * 05/09 (Config Hub design lại, bốn tab): hai gói model đứng ở tab «Engine & model»; `SettingsPanel`
 * tự chia — thư mục model cũng ở tab ấy, thư mục xuất ở tab «Mặc định». Tab do context `hubTab`
 * nói; không có context (gate dựng trần) thì vẽ đủ như trước. `empty:hidden` để ở tab không có phần
 * nào (Hệ thống) cái div này không chiếm một khe `gap`.
 */
import { Package } from 'lucide-react';
import { HubMuc } from '../../components/ui';
import { useHienOTab } from '../../lib/hubTab';
import { useT } from '../../lib/i18n';
import { MODEL_PACKAGES } from '../core/presets';
import { ModelPanel } from './ModelPanel';
import { SettingsPanel } from './SettingsPanel';

export function MiniMaxSettingsSection() {
  const t = useT();
  const oEngine = useHienOTab('engine');
  return (
    <div className="flex flex-col gap-4 empty:hidden">
      {/* NHÃN MỤC + ĐẾM (05/09 vòng 4, CH-02): Retouch có «Model AI · 7» đứng trên bảy kho; ở đây
          hai gói mọc thẳng dưới khối engine, không một chữ nào nói chúng là một nhóm. Con số «2»
          là hằng có thật — `MODEL_PACKAGES` chỉ có hai gói, và không bao giờ có nút tải cả repo.
          06/09 v7: con số ấy nay ĐẾM TỪ `MODEL_PACKAGES` thay vì gõ «2», cùng lẽ với «7» của
          Retouch — thêm gói thứ ba mà quên sửa nhãn không còn là một cách hỏng nữa. */}
      {oEngine ? (
        <HubMuc
          data-hub-muc="minimax-packs"
          icon={<Package />}
          title={t('Model packs')}
          meta={t('{n} packs', { n: Object.keys(MODEL_PACKAGES).length })}
          khung={false}
        >
          <ModelPanel />
        </HubMuc>
      ) : null}
      <SettingsPanel />
    </div>
  );
}
