/**
 * SETTINGS PANEL — MiniMax's two paths: the model folder and the output folder.
 *
 * Cả hai là `PathField` dùng chung (04/09): ô đường dẫn trọn dòng, nút nhỏ xuống dưới — bài học đo
 * 29/08 (đường dẫn bị ép còn 22 px khi đứng chung hàng với hai nút). Ngoài vỏ Tauri các nút MỜ kèm
 * lý do thật, đường dẫn rơi về default để khung không trống.
 *
 * Thư mục model: đổi = picker → persist bên Rust (BUSY khi còn gói dở — Rust gác, UI mờ trước).
 * «Dời…» (04/09): picker → `minimax_move_model_root` chép→kiểm→xoá nguồn; tiến độ hiện tại chỗ.
 * KHÔNG có «memory mode» ở đây — Fast/Low Memory là lựa chọn của TỪNG LƯỢT generate.
 */
import { FolderCog } from 'lucide-react';
import { useState } from 'react';
import { HubMuc, PathField } from '../../components/ui';
import { ModelRootRow } from '../../components/model/ModelRootRow';
import { ChiTietKho } from '../../components/model/ChiTietKho';
import { useHienOTab } from '../../lib/hubTab';
import { useT } from '../../lib/i18n';
import { isTauri } from '../host';
import { chooseOutputDir } from '../services/historyService';
import { chooseModelRoot, moveModelRoot, openModelFolder } from '../services/modelService';
import { openOutput } from '../services/generateService';
import { useStore } from '../store/useStore';

/** Defaults — ONLY for display before Rust has answered; the real values live in the store. */
export const DEFAULT_MODEL_ROOT = '~/Library/Application Support/SKY Engine/Models/MiniMax-H3/';
export const DEFAULT_OUTPUT_DIR = '~/Movies/SKY Engine/MiniMax/';

export function SettingsPanel() {
  const t = useT();
  // Selector nguyên thuỷ từng trường — §I-bis-3.
  const modelRoot = useStore((s) => s.modelRoot);
  const outputDir = useStore((s) => s.outputDir);
  const modelRootError = useStore((s) => s.modelRootError);
  const dlPackage = useStore((s) => s.dlPackage);
  const trongVo = isTauri();
  /* Câu tiến độ của lượt dời đang chạy — khoá cả hai nút đường dẫn trong lúc chép. */
  const [dangDoi, setDangDoi] = useState<string | null>(null);
  /* Hai đường dẫn, hai tab của Config Hub (05/09): thư mục MODEL đứng cạnh hai thẻ gói ở «Engine &
     model», thư mục XUẤT là thiết lập làm việc ở «Mặc định». Ngoài provider (gate dựng panel trần)
     cả hai đều `true` — panel trông y như trước. */
  const oEngine = useHienOTab('engine');
  const oMacDinh = useHienOTab('macdinh');

  /* Soi `dlPackage` (job của PHIÊN NÀY), không soi mặt thẻ: mặt `paused` còn đến từ `.part` của
     phiên trước — ca đó Rust cho đổi, mờ nút là chặn oan (§N2). */
  const dangDoDang = dlPackage !== null;
  const busyModel = !trongVo
    ? t('Available in the desktop app.')
    : dangDoDang
      ? t('A model pack is still unfinished — finish it or press Cancel before moving the model folder.')
      : undefined;

  return (
    <div className="flex flex-col gap-4 empty:hidden">
      {/* THƯ MỤC MODEL VÀO MỘT KHỐI GẬP (05/09 vòng 4, CH-01 + CH-02).
          Trước đợt này nó là một `PathField` TRẦN đứng ngay dưới hai thẻ gói — đúng cái hình
          «thẻ nổi rồi một khối trần bên dưới» mà §Q10 ② đã dẹp ở Retouch nhưng màn này còn
          giữ, và một đường dẫn 60 ký tự phơi ra ở mặt chính là đúng thứ CH-01 bảo cất đi.
          NÓ KHÔNG VÀO `footer` CỦA MỘT THẺ NÀO: một thư mục cho HAI gói, nhét vào thẻ này thì
          thẻ kia nói dối. Nên nó là khối chi tiết CỦA CẢ NHÓM, đứng ngay dưới nhóm. */}
      {oEngine ? (
        <ChiTietKho
          soLieu={[{ nhan: t('Packs'), gia: '2', mono: true }]}
          thuMuc={(
            <ModelRootRow
              path={modelRoot ?? DEFAULT_MODEL_ROOT}
              wrap
              info={t('Model packs live outside the app, so an app update never re-downloads 144 GB.')}
              onChange={() => void chooseModelRoot()}
              onMove={trongVo && !dangDoDang ? () => {
                setDangDoi(t('Moving…'));
                void moveModelRoot((p) => setDangDoi(p.chu)).finally(() => setDangDoi(null));
              } : undefined}
              onOpen={() => void openModelFolder()}
              busyReason={dangDoi ?? busyModel}
              error={modelRootError !== null
                ? (modelRootError.includes('BUSY')
                  ? t('A model pack is still unfinished — finish it or press Cancel before moving the model folder.')
                  : t('That folder cannot be used — pick one on a writable drive.'))
                : null}
              errorCode={modelRootError}
            />
          )}
        />
      ) : null}

      {oMacDinh ? (
        <>
          <HubMuc data-hub-muc="minimax-folders" icon={<FolderCog />} title={t('Folders')}>
          <PathField
            label={t('Output folder')}
            path={outputDir ?? DEFAULT_OUTPUT_DIR}
            info={t('Finished videos are written here and listed in the Library.')}
            onChange={() => void chooseOutputDir()}
            onOpen={() => void openOutput()}
            busyReason={trongVo ? undefined : t('Available in the desktop app.')}
            changeLabel={t('Change…')}
            openLabel={t('Open folder')}
          />
          </HubMuc>
        </>
      ) : null}
    </div>
  );
}
