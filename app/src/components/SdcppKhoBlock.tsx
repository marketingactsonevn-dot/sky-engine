/**
 * KHỐI «SINH ẢNH (sd.cpp)» CỦA CONFIG HUB RETOUCH — engine + ModelCard FLUX.2-klein-4B + thư mục
 * model + thông tin kỹ thuật (31/08, sắp lại theo khuôn 04/09). Từ 05/09 phần «mặc định
 * sinh ảnh» là component riêng `SdcppMacDinhBlock` ở cuối file — nó thuộc tab «Mặc định» của hub.
 *
 * VÌ SAO Ở ĐÂY: lệnh Đại ca 31/08 — model sinh ảnh để chung chỗ với MiniMax (đã đúng:
 * `/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP` cạnh `MiniMax-H3`) và Config Hub phải có chỗ chọn
 * thư mục như bên MiniMax. Từ 04/09 khối này còn là NƠI DUY NHẤT có nút tải trọng số (chỉ
 * Trung tâm cấu hình tải/xoá/dời; tab AI chỉ chỉ đường về đây).
 *
 * MỘT CỬA: mọi `invoke` của đường sinh ảnh sống ở `lib/sdcpp/cuaSinhAnh.ts` (bốn gate
 * `check:sdcpp:*` nạp thẳng bốn file thuần bằng `tsx`). Ở đây chỉ gọi hàm đã bọc.
 *
 * 04/09 nối xong: xoá trọng số (`sdcpp_xoa_trong_so`, ba file) và dời kho (`sdcpp_doi_kho`,
 * chép→kiểm→xoá nguồn, tiến độ vào sổ toàn app). Tạm dừng vẫn là «Huỷ» giữ `.dangtai` để lần
 * sau nối tiếp — ModelCard KHÔNG vẽ nút cho thứ không có handler.
 */
import { Cpu } from 'lucide-react';
import React from 'react';

import { Button, Disclosure, Input, SectionLabel, Slider } from './ui';
import { ModelCard, type ModelCardState } from './model/ModelCard';
import { ModelRootRow } from './model/ModelRootRow';
import { ChiTietKho } from './model/ChiTietKho';
import { ConfirmDownloadDialog } from './model/ConfirmDownloadDialog';
import { formatBytes } from '../lib/formatBytes';
import { useT } from '../lib/i18n';
import { loiTaiCopy } from '../lib/model/loiTaiCopy';
import { useModelRegistry } from '../lib/modelRegistry';
import {
  chonKho, datKho, doiKho, huyTaiTrongSo, khoSanSang, moKho, taiTrongSo, xoaTrongSo, type KhoSanSang,
} from '../lib/sdcpp/cuaSinhAnh';
import { DANH_SACH_TRANG, KHO_CHUNG, tongByte } from '../lib/sdcpp/model';
import { CAU_LY_DO_LLM, NHAN_LY_DO_LLM } from '../lib/llm/hopDong';
import { useLlmSanSang } from '../lib/llm/cuaLlm';
import {
  docSdcppDefaults, ghiSdcppDefaults, SDCPP_DEFAULTS, type SdcppDefaults,
} from '../lib/sdcpp/settings';

/** Soi `__TAURI_INTERNALS__`, không try/catch quanh import — chú thích `api.ts`. */
function trongVo(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const ID_FLUX = 'flux2-klein-4b-q8';

export function SdcppKhoBlock() {
  const t = useT();
  const [kho, setKho] = React.useState<KhoSanSang | null>(null);
  const [loi, setLoi] = React.useState<string | null>(null);
  const [dangDoi, setDangDoi] = React.useState(false);
  const [hoiTai, setHoiTai] = React.useState(false);
  const trong = trongVo();
  /* HM-AI-20: file Qwen3-4B của bộ này cũng là mô hình chữ — một hàng số liệu nói trạng thái THẬT của
     đường chữ (bộ chạy llama.cpp chưa có trong bản cài lát 1). Không nút, không kho thứ hai. */
  const llm = useLlmSanSang();

  /* Sổ tải toàn app — selector trả nguyên thuỷ (check:selectors). */
  const regHo = useModelRegistry((s) => s.ho);
  const regTrangThai = useModelRegistry((s) => s.trangThai);
  const regPhanTram = useModelRegistry((s) => s.phanTram);
  const regDaTai = useModelRegistry((s) => s.daTai);
  const regTong = useModelRegistry((s) => s.tong);
  const regTocDo = useModelRegistry((s) => s.tocDoBps);
  const regEta = useModelRegistry((s) => s.etaSec);
  const regFileXong = useModelRegistry((s) => s.fileXong);
  const regFileTong = useModelRegistry((s) => s.fileTong);
  const regLoi = useModelRegistry((s) => s.loi);
  const regTaskId = useModelRegistry((s) => s.taskId);
  const nhipKetThuc = useModelRegistry((s) => s.nhipKetThuc);
  const laViecNay = regHo === 'sdcpp';
  const dangBan = regHo !== null;

  /* Hỏi lúc mount và sau mỗi lần một việc kết thúc (tải xong/lỗi) — thẻ đóng thì không mount,
     nên lượt hỏi nằm im tới khi Đại ca thật sự mở thẻ. */
  React.useEffect(() => {
    if (!trong) return;
    let song = true;
    void khoSanSang().then((k) => { if (song) setKho(k); }).catch(() => { if (song) setKho(null); });
    return () => { song = false; };
  }, [trong, nhipKetThuc]);

  const doi = React.useCallback(() => {
    setLoi(null);
    setDangDoi(true);
    void chonKho()
      // Huỷ trong hộp thoại ⇒ `null` ⇒ KHÔNG ĐỘNG GÌ — một cú Huỷ mà vẫn ghi là cú Huỷ nói dối.
      .then((chon) => (chon === null ? null : datKho(chon)))
      .then((moi) => { if (moi) setKho(moi); })
      .catch((e: unknown) => { setLoi(typeof e === 'string' ? e : (e as Error)?.message ?? 'khac'); })
      .finally(() => { setDangDoi(false); });
  }, []);

  /* Tải: đăng ký vào sổ toàn app rồi gọi Rust; tiến độ về qua `sdcpp-tai`. Promise chạy tiếp dù
     thẻ đã unmount — đó là lý do sổ ở store chứ không ở đây. */
  const tai = React.useCallback(() => {
    setHoiTai(false);
    const reg = useModelRegistry.getState();
    const id = `sdcpp-tai-${Date.now()}`;
    reg.batDau({ ho: 'sdcpp', artifactId: ID_FLUX, viec: 'tai', taskId: id, tong: tongByte() });
    void taiTrongSo(id, (tt) => {
      useModelRegistry.getState().tienDo({
        daTai: tt.daTai,
        fileXong: DANH_SACH_TRANG.findIndex((m) => m.ten === tt.file) + (tt.trangThai === 'xong-file' ? 1 : 0),
        fileTong: DANH_SACH_TRANG.length,
        trangThai: tt.trangThai === 'dang-kiem' ? 'verifying' : 'downloading',
      });
    })
      .then((k) => { setKho(k); useModelRegistry.getState().ketThuc('xong'); })
      .catch((e: unknown) => {
        const cau = typeof e === 'string' ? e : (e as Error)?.message ?? String(e);
        // Huỷ tay không phải lỗi: `.dangtai` còn đó, lần sau nối tiếp.
        if (/huy|cancel/i.test(cau)) useModelRegistry.getState().ketThuc('huy');
        else useModelRegistry.getState().loiViec(cau);
      });
  }, []);

  const huy = React.useCallback(() => {
    if (regTaskId) void huyTaiTrongSo(regTaskId).catch(() => undefined);
  }, [regTaskId]);

  /* Xoá ba file trọng số — ModelCard đã hỏi xác nhận; Rust từ chối khi kho còn `.dangtai`. */
  const xoa = React.useCallback(() => {
    setLoi(null);
    void (async () => {
      let k: KhoSanSang | null = null;
      for (const m of DANH_SACH_TRANG) k = await xoaTrongSo(m.ten);
      if (k) setKho(k);
    })().catch((e: unknown) => { setLoi(typeof e === 'string' ? e : (e as Error)?.message ?? 'khac'); });
  }, []);

  /* Dời kho: picker → Rust chép→kiểm→xoá nguồn. Tiến độ vào sổ toàn app (`moving`) để thẻ và
     header cùng thấy; promise sống qua unmount như lượt tải. */
  const doiVaChuyen = React.useCallback(() => {
    setLoi(null);
    setDangDoi(true);
    void chonKho()
      .then(async (chon) => {
        if (chon === null) return null;
        useModelRegistry.getState().batDau({
          ho: 'sdcpp', artifactId: ID_FLUX, viec: 'doi-kho', taskId: `sdcpp-doi-${Date.now()}`, tong: tongByte(),
        });
        try {
          const k = await doiKho(chon, true, (tt) => {
            useModelRegistry.getState().tienDo({ phanTram: tt.phanTram, trangThai: 'moving' });
          });
          useModelRegistry.getState().ketThuc('xong');
          return k;
        } catch (e) {
          useModelRegistry.getState().loiViec(typeof e === 'string' ? e : String((e as Error)?.message ?? e));
          throw e;
        }
      })
      .then((moi) => { if (moi) setKho(moi); })
      .catch((e: unknown) => { setLoi(typeof e === 'string' ? e : (e as Error)?.message ?? 'khac'); })
      .finally(() => { setDangDoi(false); });
  }, []);

  const duong = kho?.kho ?? KHO_CHUNG;

  /* CÂU LỖI THEO ĐÚNG MÃ RUST TRẢ VỀ (12/09, phát hiện C41). Trước lượt này bảy thẻ model in
     CHUNG một câu «dừng giữa chừng — bấm Tải lại để tiếp tục từ chỗ đang dở» cho cả NĂM mã, và
     hai ca câu ấy nói dối: đĩa đầy thì chưa tải một byte nào, sai băm thì Rust vừa xoá sạch bản
     tải dở nên cú bấm sau tải LẠI TỪ ĐẦU. Bảng chọn câu là hàm thuần, có gate
     `check:model:loitai`; mã máy vẫn nằm nguyên trong `errorCode` để rê chuột đọc được. */
  const cauLoi = laViecNay && regTrangThai === 'failed' ? loiTaiCopy(regLoi, tongByte()) : null;

  const trangThaiThe: ModelCardState = laViecNay
    ? (regTrangThai === 'failed' ? 'error' : regTrangThai === 'verifying' ? 'verifying' : regTrangThai === 'moving' ? 'moving' : 'downloading')
    : kho === null
      ? (trong ? 'checking' : 'missing')
      : kho.thieu.length === 0 ? 'installed' : 'missing';

  const busyReason = dangBan ? t('A download is running — wait for it to finish first.') : undefined;

  return (
    <>
      {/* MỘT KHO = MỘT KHỐI (05/09 vòng 3, mục 3) — xem đầu `model/ModelCard.tsx`.
          RUNTIME KHÔNG PHẢI TRỌNG SỐ, và đó là lý do `sd.cpp Metal` KHÔNG bị gộp vào chip trạng
          thái: chip nói về ba file trọng số 7 GB, còn `co_engine` nói về cái binary Metal đóng
          trong `.app`. Hai thứ hỏng độc lập nhau. Nên runtime xuống dòng siêu dữ liệu — có thì
          nêu tên, thiếu thì nói thẳng bằng chữ cảnh báo, chứ không thành một chip xanh thứ hai
          đứng cạnh một chip xanh (đúng lệnh «đừng lặp READY và INSTALLED»). */}
      <ModelCard
        capability={t('Image generation (sd.cpp)')}
        capabilityIcon={<Cpu />}
        /* RUNTIME CÓ thì xuống khối chi tiết (05/09 vòng 4, CH-01) — «sd.cpp Metal» là một cái
           tên binary, không phải thứ Đại ca quét mắt tìm. Runtime THIẾU thì Ở LẠI mặt chính: đó
           là thứ CHẶN, và một thứ chặn giấu sau một chevron là một thứ chặn không ai thấy. */
        meta={[
          kho === null
            ? <span>{trong ? t('checking…') : t('installed app only')}</span>
            : kho.co_engine
              ? null
              : <span className="text-warn-ink">{t('sd.cpp Metal runtime is missing')}</span>,
        ]}
        name="FLUX.2-klein-4B"
        state={trangThaiThe}
        sizeLabel={formatBytes(tongByte())}
        unlocks={t('Image generation in the AI tab')}
        folder={duong}
        progress={laViecNay ? {
          percent: regPhanTram, downloaded: regDaTai, total: regTong, speedBps: regTocDo, etaSec: regEta,
          filesDone: regFileXong, filesTotal: regFileTong,
        } : null}
        /* MỘT CÂU CHO MỖI MÃ LỖI (12/09, C41) — xem `lib/model/loiTaiCopy.ts`. */
        errorText={cauLoi ? t(cauLoi.caption, cauLoi.captionVars) : null}
        errorCode={regLoi}
        warning={kho && kho.thieu.length > 0 && kho.thieu.length < DANH_SACH_TRANG.length
          ? `${t('Missing in this folder:')} ${kho.thieu.join(', ')}` : null}
        busyReason={busyReason}
        onDownload={trong ? () => setHoiTai(true) : undefined}
        onCancel={laViecNay ? huy : undefined}
        onRetry={laViecNay ? () => { useModelRegistry.getState().ketThuc(); setHoiTai(true); } : undefined}
        onDelete={trong && kho !== null && kho.thieu.length < DANH_SACH_TRANG.length ? xoa : undefined}
        /* MỘT KHỐI GẬP, KHÔNG PHẢI HAI (05/09 vòng 4, CH-01). Bản vòng 3 có «Thư mục model
           …/SKY_Engine/SDCPP» rồi ngay dưới «Chi tiết kỹ thuật» — hai dòng chevron cho một thứ
           mà người dùng đọc là «phần để lúc cần truy», cộng một đường dẫn in lần thứ hai ngay
           trên một `PathField` đã in nó. Nay: một `ChiTietKho`, summary không mang đường dẫn,
           bản dựng và đường engine thành hai hàng số liệu như mọi kho khác. */
        footer={(
          <ChiTietKho
            soLieu={[
              { nhan: t('Architecture'), gia: `FLUX.2 q8 · ${DANH_SACH_TRANG.length}`, mono: true },
              { nhan: t('Runtime'), gia: kho?.co_engine ? 'sd.cpp Metal' : '—', mono: true },
              {
                nhan: t('Build'),
                gia: kho?.engine_build ? <span title={kho.engine_build}>{kho.engine_build.slice(0, 8)}</span> : '—',
                mono: true,
              },
              /* «File chạy engine» LÀ MỘT HÀNG SỐ LIỆU, KHÔNG PHẢI MỘT Ô CÓ VIỀN (07/09 v8, lệnh
                 Boss «thông tin ở Engine binary ko cần bỏ vào box»). Trước hôm nay nó là một
                 `PathField` — cùng khuôn với ô «Thư mục model» ngay trên, tức trông như một ô
                 người dùng ĐỔI ĐƯỢC, trong khi nó chỉ là sự thật chỉ-đọc về bản cài. Ô có viền là
                 lời hứa «bấm được»; hàng nhãn–giá trị là lời khai «đây là số liệu». */
              kho?.engine_path ? { nhan: t('Engine binary'), gia: kho.engine_path, mono: true } : null,
              {
                nhan: t('Local text AI'),
                gia: (
                  <span data-llm-ly-do={llm.lyDo ?? 'san-sang'} title={llm.lyDo !== null ? t(CAU_LY_DO_LLM[llm.lyDo]) : undefined}>
                    {llm.lyDo !== null ? t(NHAN_LY_DO_LLM[llm.lyDo]) : t('Ready')}
                  </span>
                ),
              },
            ]}
            thuMuc={(
              <ModelRootRow
                path={duong}
                wrap
                info={t('The image-generation weights (~7 GB) live outside the app, next to the MiniMax packs, so an app update never re-downloads them.')}
                onChange={doi}
                onMove={trong ? doiVaChuyen : undefined}
                onOpen={() => void moKho()}
                busyReason={!trong ? t('Available in the desktop app.') : dangBan || dangDoi ? busyReason : undefined}
                error={loi !== null ? t('That folder cannot be used — pick one on a writable drive.') : null}
                errorCode={loi}
              />
            )}

          />
        )}
      />
      <ConfirmDownloadDialog
        open={hoiTai}
        name="FLUX.2-klein-4B"
        code={ID_FLUX}
        sizeLabel={formatBytes(tongByte())}
        folder={duong}
        license="Apache-2.0"
        warning={t('Needs about 16 GB of free RAM while generating.')}
        onConfirm={tai}
        onClose={() => setHoiTai(false)}
      />
    </>
  );
}

/**
 * MẶC ĐỊNH SINH ẢNH — khổ · số bước · độ bám prompt · seed (05/09: tách khỏi khối kho ở trên).
 *
 * VÌ SAO TÁCH: Config Hub design lại xếp mọi hub vào bốn tab, và bốn ô này là THIẾT LẬP HÀNH VI
 * (tab «Mặc định»), không phải trạng thái engine (tab «Engine & model»). Chúng đọc/ghi
 * `localStorage` qua `docSdcppDefaults/ghiSdcppDefaults`, không cần biết kho nằm đâu, nên tách ra
 * không nhân đôi lượt hỏi IPC nào — khác với thư mục kho, thứ PHẢI ở cạnh thẻ model vì cùng một
 * state `kho`.
 */
export function SdcppMacDinhBlock() {
  const t = useT();
  const [macDinh, setMacDinh] = React.useState<SdcppDefaults>(() => docSdcppDefaults());
  const doiMacDinh = React.useCallback((patch: Partial<SdcppDefaults>) => {
    setMacDinh((cu) => {
      const moi = { ...cu, ...patch };
      ghiSdcppDefaults(moi);
      return moi;
    });
  }, []);

  return (
    <Disclosure
      summary={(
        <>
          {t('Generation defaults')}{' '}
          <span className="text-mono">{macDinh.rong}×{macDinh.cao} · {macDinh.buoc} {t('steps')}</span>
        </>
      )}
    >
      <div className="@container">
        <div className="mt-2 grid gap-3 @sm:grid-cols-2">
          <Slider label={t('Width')} value={macDinh.rong} min={256} max={1024} step={64}
            format={(v) => `${v}px`} onChange={(rong) => doiMacDinh({ rong })} />
          <Slider label={t('Height')} value={macDinh.cao} min={256} max={1024} step={64}
            format={(v) => `${v}px`} onChange={(cao) => doiMacDinh({ cao })} />
          <Slider label={t('Steps')} value={macDinh.buoc} min={1} max={50} step={1}
            onChange={(buoc) => doiMacDinh({ buoc })} />
          <Slider label={t('Prompt adherence')} value={macDinh.cfg} min={1} max={20} step={0.1}
            format={(v) => v.toFixed(1)} onChange={(cfg) => doiMacDinh({ cfg })} />
          <label className="flex flex-col gap-1">
            <SectionLabel size="xs">{t('Seed (-1 = random)')}</SectionLabel>
            <Input
              size="sm"
              mono
              type="number"
              min={-1}
              step={1}
              value={macDinh.seed}
              onChange={(event) => {
                const seed = Number.parseInt(event.currentTarget.value, 10);
                if (Number.isFinite(seed)) doiMacDinh({ seed });
              }}
            />
          </label>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => {
            setMacDinh({ ...SDCPP_DEFAULTS });
            ghiSdcppDefaults({ ...SDCPP_DEFAULTS });
          }}
        >
          {t('Restore defaults')}
        </Button>
      </div>
    </Disclosure>
  );
}
