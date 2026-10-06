/**
 * HỘP «NẠP LỰA CHỌN CỦA KHÁCH» — chiều VỀ của gallery (mục 8, phiên 3).
 *
 * ================================================================================================
 * HAI Ô VÀO, MỘT ĐƯỜNG RA
 * ================================================================================================
 * Khách trả lời bằng một trong hai thứ: file `lua-chon-….json` (có ghi chú) hoặc một dòng
 * `SKY1:…` dán từ Zalo (không ghi chú). Cả hai đổ vào cùng một `phanTichLuaChon`, cùng một phép
 * đối chiếu, cùng một `setCull` — hộp này không có nhánh nghiệp vụ nào riêng cho từng đường.
 *
 * ================================================================================================
 * XEM TRƯỚC RỒI MỚI NẠP — HAI BƯỚC, CỐ Ý
 * ================================================================================================
 * Nạp là một thao tác gắn cờ lên hàng chục tấm ảnh. Nó có một bước undo (luật RT-06), nhưng một
 * bước undo không cứu được người dùng khỏi việc KHÔNG BIẾT mình vừa làm gì. Nên hộp này đọc file,
 * tìm gallery khớp, rồi bày ra bốn con số (chọn / gắn được / không còn trong thư viện / ghi chú)
 * TRƯỚC khi nút «Nạp» sáng lên.
 *
 * Và nó TỪ CHỐI THẲNG khi `galleryId` không khớp: hai gallery của hai buổi khác nhau có cùng dãy
 * STT 1..N, nạp nhầm là gắn cờ lên đúng số lượng ảnh nhưng SAI ảnh — loại lỗi chỉ lộ ra sau khi
 * đã chỉnh xong và gửi đi.
 */
import React from 'react';
import { FileUp } from 'lucide-react';
import { timBuoi } from '../lib/buoiChup';
import { doiChieuLuaChon, MA_NGAN_PREFIX, type GalleryDoc } from '../lib/gallery';
import { phanTichLuaChon, timGalleryKhop, type LuaChonDaDoc } from '../lib/galleryNap';
import { docFileChon, docMucLucGallery, docNhieuGallery } from '../lib/galleryPersist';
import { useT } from '../lib/i18n';
import { pickOnePath } from '../lib/pick';
import { useStore } from '../store/useStore';
import { Button, Callout, DialogShell, Field, StatRow, Toolbar } from './ui';

const INPUT_CLASS =
  'w-full min-w-0 rounded-control border border-hairline bg-sunken px-2.5 py-2 ' +
  'text-mono-sm text-ink outline-none focus:border-brand';

export interface NapLuaChonDialogProps {
  onClose: () => void;
}

/** Bản xem trước — đủ để bày bốn con số mà chưa đụng một cờ nào. */
interface XemTruoc {
  doc: GalleryDoc;
  ket: LuaChonDaDoc;
  coTrongThuVien: number;
  khongCon: number;
  sttLa: number[];
  soGhiChu: number;
}

export function NapLuaChonDialog({ onClose }: NapLuaChonDialogProps) {
  const t = useT();
  const buois = useStore((s) => s.buois);
  const buoiId = useStore((s) => s.buoiId);
  const napLuaChonKhach = useStore((s) => s.napLuaChonKhach);
  const pushToast = useStore((s) => s.pushToast);

  const [chu, setChu] = React.useState('');
  const [loi, setLoi] = React.useState<string | null>(null);
  const [dangDoc, setDangDoc] = React.useState(false);
  const [xem, setXem] = React.useState<XemTruoc | null>(null);

  /* Escape đóng — lệ modal của cả app; từ 05/09 nó nằm trong `DialogShell` (pha CAPTURE trên
     `document` + stopPropagation) chứ không chép lại ở đây. Vì hộp là `aria-modal` (mọi phím
     khác của app đã bị nhả), thiếu Escape là bàn phím chết hẳn — vỏ chung giữ lời hứa đó cho
     cả mười sáu hộp một lượt. */

  /* Gallery ứng viên: của buổi ĐANG MỞ trước, rồi tới mọi buổi khác. Vì sao phải quét cả sổ —
     studio nhận file trả lời sau hai tuần, lúc đó họ đang mở buổi khác; bắt họ nhớ «file này của
     gallery nào» là bắt nhớ đúng cái mà `galleryId` sinh ra để khỏi phải nhớ. */
  const idsUngVien = React.useMemo(() => {
    const dangMo = timBuoi(buois, buoiId);
    const ds: string[] = [...(dangMo?.galleryIds ?? [])];
    for (const b of buois) if (b.id !== buoiId) ds.push(...(b.galleryIds ?? []));
    /* VÀ MỤC LỤC CỦA CẢ MÁY, đứng CUỐI. Nó bắt đúng ca mà `BuoiChup.galleryIds` không với tới:
       xuất gallery khi chưa mở buổi nào — trạng thái mặc định của app, và là đường của phần lớn
       người dùng. Đứng cuối vì gallery của buổi đang mở gần như luôn là cái đúng, và
       `timGalleryKhop` lấy cái khớp ĐẦU TIÊN. */
    ds.push(...docMucLucGallery());
    return ds;
  }, [buois, buoiId]);

  const doc = React.useCallback(
    async (raw: string) => {
      setLoi(null);
      setXem(null);
      let ket: LuaChonDaDoc;
      try {
        ket = phanTichLuaChon(raw);
      } catch (error) {
        setLoi(error instanceof Error ? error.message : String(error));
        return;
      }
      const docs = await docNhieuGallery(idsUngVien);
      const found = timGalleryKhop(docs, ket);
      if (!found) {
        /* KHÔNG nạp bừa. Câu lỗi phải nói ĐƯỢC GÌ TIẾP THEO, nên nó kê ra số gallery app đang
           nhớ — «không tìm thấy» mà không kèm con số ấy thì người dùng không biết là do file sai
           hay do app chưa từng thấy gallery nào. */
        setLoi(
          t('No gallery here matches that selection ({n} galleries on file). Open the shoot it belongs to, then try again.', {
            n: docs.length,
          }),
        );
        return;
      }
      const { photoIds, sttLa, ghiChu } = doiChieuLuaChon(found, ket.lua);
      const photos = useStore.getState().photos;
      const co = photoIds.filter((id) => Boolean(photos[id])).length;
      setXem({
        doc: found,
        ket,
        coTrongThuVien: co,
        khongCon: photoIds.length - co,
        sttLa,
        soGhiChu: Object.keys(ghiChu).length,
      });
    },
    [idsUngVien, t],
  );

  const chonFile = React.useCallback(() => {
    void (async () => {
      setDangDoc(true);
      try {
        const path = await pickOnePath(t('Client selection'), ['json', 'txt']);
        if (!path) return; // huỷ — im lặng, không phải lỗi
        const noiDung = await docFileChon(path);
        setChu(noiDung.trim().slice(0, 200000));
        await doc(noiDung);
      } catch (error) {
        setLoi(error instanceof Error ? error.message : String(error));
      } finally {
        setDangDoc(false);
      }
    })();
  }, [doc, t]);

  const nap = React.useCallback(() => {
    if (!xem) return;
    const ket = napLuaChonKhach(xem.doc, xem.ket.lua);
    pushToast(
      'ok',
      t('{n} photos are now flagged Keep.', { n: ket.daGiu }) +
        (ket.khongCon > 0
          ? ` ${t('{n} of them are no longer in the library.', { n: ket.khongCon })}`
          : ''),
    );
    onClose();
  }, [xem, napLuaChonKhach, pushToast, t, onClose]);

  return (
    <DialogShell
      title={t('Load the client’s picks')}
      onClose={onClose}
      closeLabel={t('Close')}
      width="md"
      footer={
        <Toolbar className="justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t('Close')}
          </Button>
          <Button
            variant="primary"
            disabled={!xem || xem.coTrongThuVien === 0}
            title={xem && xem.coTrongThuVien === 0 ? t('None of those photos are in the library right now.') : undefined}
            onClick={nap}
          >
            {t('Flag them Keep')}
          </Button>
        </Toolbar>
      }
    >
      <Button variant="secondary" icon={<FileUp />} disabled={dangDoc} onClick={chonFile}>
        {t('Pick the file the client sent…')}
      </Button>

      <Field
        label={t('…or paste the short code')}
        htmlFor="nap-ma"
        hint={t('It looks like {sample}', { sample: `${MA_NGAN_PREFIX}:abc123:3-7,12` })}
      >
        <textarea
          id="nap-ma"
          value={chu}
          rows={3}
          spellCheck={false}
          onChange={(e) => {
            setChu(e.target.value);
            setXem(null);
            setLoi(null);
          }}
          className={INPUT_CLASS}
        />
      </Field>

      {chu.trim() && !xem ? (
        <Button variant="secondary" className="self-start" onClick={() => void doc(chu)}>
          {t('Check this')}
        </Button>
      ) : null}

      {loi ? <Callout tone="error">{loi}</Callout> : null}

      {xem ? (
        <div className="flex flex-col gap-1 rounded-control bg-sunken p-3">
          <StatRow label={t('Gallery')} value={xem.doc.tenKhach || xem.doc.ngayChup || xem.doc.galleryId} />
          <StatRow label={t('The client picked')} value={String(xem.ket.lua.chon.length)} />
          <StatRow label={t('Will be flagged Keep')} value={String(xem.coTrongThuVien)} />
          {xem.khongCon > 0 ? (
            /* KHÔNG IM LẶNG (luật §K6 «đếm được thì mới nói được»): studio dọn bớt ảnh giữa
               lúc gửi và lúc nhận là chuyện thường, và con số này là thứ duy nhất cho họ biết
               phải đi tìm lại mấy tấm ấy ở đâu. */
            <StatRow label={t('No longer in the library')} value={String(xem.khongCon)} />
          ) : null}
          {xem.sttLa.length > 0 ? (
            <StatRow label={t('Numbers this gallery does not have')} value={xem.sttLa.slice(0, 12).join(', ')} />
          ) : null}
          <StatRow
            label={t('Notes')}
            value={
              xem.ket.laMaNgan
                ? t('none — a short code carries no notes')
                : String(xem.soGhiChu)
            }
          />
        </div>
      ) : null}
    </DialogShell>
  );
}
