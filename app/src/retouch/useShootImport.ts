import React from 'react';
import type { CheDoBuoi, GoiYBuoiMoi } from '../components/BuoiChupDialog';
import { useT } from '../lib/i18n';
import { useStore } from '../store/useStore';
import { doanTenKhach, homNay, ngayTuExif, ngayTuTenThuMuc, tenThuMuc, thuMucChung, timBuoi, type BuoiChup } from '../lib/buoiChup';
import { droppedPaths, importDropped, pickFiles, pickFolder } from '../lib/pick';
import { giuAnhCuaDoc } from '../lib/assetLibrary';
import { parseProjectFile } from '../lib/projectFile';
import { nhapPsdVaoDuAn } from '../components/design/nhapPsdVaoStore';

/** Last import and its shoot dialog survive navigation to another workspace. */
export function useShootImport() {
  const t = useT();
  const [buoiHop, setBuoiHop] = React.useState<{ open: boolean; cheDo: CheDoBuoi }>({
    open: false,
    cheDo: 'danh-sach',
  });
  const [goiYBuoi, setGoiYBuoi] = React.useState<GoiYBuoiMoi | null>(null);
  const loVuaMo = React.useRef<{ goc: string | null; anhIds: string[] } | null>(null);

  const moBuoiMoi = React.useCallback(() => {
    const store = useStore.getState();
    const lo = loVuaMo.current;
    const anhIds = (lo?.anhIds ?? []).filter((id) => store.photos[id]);
    const goc =
      lo?.goc ??
      thuMucChung((anhIds.length ? anhIds : store.photoIds).map((id) => store.photos[id]?.path ?? ''));
    const ten = goc ? tenThuMuc(goc) : '';
    let shotAt: unknown = null;
    for (const id of anhIds.length ? anhIds : store.photoIds) {
      const exif = store.photos[id]?.analysis?.exif;
      if (exif && typeof exif === 'object') {
        const v = (exif as Record<string, unknown>).shot_at;
        if (typeof v === 'string') {
          shotAt = v;
          break;
        }
      }
    }
    setGoiYBuoi({
      tenKhach: doanTenKhach(ten),
      ngayChup: ngayTuExif(shotAt) ?? ngayTuTenThuMuc(ten) ?? homNay(),
      thuMucGoc: goc ? [goc] : [],
      anhIds,
    });
    setBuoiHop({ open: true, cheDo: 'moi' });
  }, []);

  const moiVeBuoi = React.useCallback(
    (paths: string[]) => {
      const store = useStore.getState();
      const buoi = timBuoi(store.buois, store.buoiId);

      if (!buoi) {
        const goc = thuMucChung(paths);
        loVuaMo.current = { goc, anhIds: paths };
        store.pushToast(
          'ok',
          goc
            ? t('Opened {n} photos from «{folder}».', { n: paths.length, folder: tenThuMuc(goc) })
            : t('Opened {n} photos.', { n: paths.length }),
          { action: { label: t('Make it a shoot'), onClick: moBuoiMoi } },
        );
        return;
      }

      const goc = thuMucChung(paths);
      if (goc && !buoi.thuMucGoc.includes(goc)) {
        store.suaBuoi(buoi.id, { thuMucGoc: [...buoi.thuMucGoc, goc] });
      }

      const preset = buoi.presetMacDinh
        ? store.presets.find((p) => p.id === buoi.presetMacDinh)
        : undefined;
      if (!preset) return;
      store.pushToast(
        'ok',
        t('{n} photos joined «{shoot}».', { n: paths.length, shoot: buoi.tenKhach || t('Untitled shoot') }),
        {
          action: {
            label: t('Apply «{preset}»', { preset: preset.name }),
            onClick: () => useStore.getState().applyTabPresetToSelected(preset.id, paths),
          },
        },
      );
    },
    [t, moBuoiMoi],
  );

  const suaBuoiDangMo = React.useCallback(() => setBuoiHop({ open: true, cheDo: 'sua' }), []);
  const quanLyBuoi = React.useCallback(() => setBuoiHop({ open: true, cheDo: 'danh-sach' }), []);
  const dongBuoiHop = React.useCallback(() => setBuoiHop((v) => ({ ...v, open: false })), []);

  const pick = React.useCallback(
    async (source: 'files' | 'folder' | File[] | { paths: string[] }) => {
      let toast: string | null = null;
      try {
        const load =
          Array.isArray(source)
            ? (p: (d: number, t: number) => void) => importDropped(source, p)
            : typeof source === 'object'
              ? () => droppedPaths(source.paths)
              : source === 'folder'
              ? pickFolder
              : pickFiles;
        const store = useStore.getState();
        const { paths, projects, psds = [], cancelled, fromSubfolders, truncated } = await load((done, total) => {
          if (done === 0 && total > 1) toast = store.pushToast('warn', t('Loading {n} photos…', { n: total }));
        });
        if (toast) store.dismissToast(toast);
        if (cancelled) return; // bấm Cancel — không phải lỗi, không báo gì
        if (!paths.length && !projects.length && !psds.length) {
          store.pushToast('warn', t('No photos found there — the folder (and two levels of subfolders) has no JPG/PNG/TIFF/HEIC files.'));
          return;
        }
        if (fromSubfolders) {
          store.pushToast('ok', t('Top level had no photos — gathered {n} photos from {m} subfolders.', { n: paths.length, m: fromSubfolders }));
        }
        if (truncated) {
          store.pushToast('warn', t('That folder holds more than 2000 photos — only the first 2000 were loaded. Open a subfolder for the rest.'));
        }
        if (paths.length) {
          store.addPhotos(paths);
          if (!useStore.getState().photoId) store.selectPhoto(paths[0]);
          moiVeBuoi(paths);
        }
        for (const f of projects) {
          try {
            const { spec, doc } = await parseProjectFile(f);
            await giuAnhCuaDoc(doc, 'project').catch((e: unknown) => {
              throw new Error(t('{file} was not opened — its images could not be saved for this session ({reason}).', { file: f.name, reason: e instanceof Error ? e.message : String(e) }));
            });
            store.openProject(spec, doc);
          } catch (e) {
            store.pushToast('error', e instanceof Error ? e.message : String(e));
          }
        }
        for (const psd of psds) {
          await nhapPsdVaoDuAn(psd, t);
        }
      } catch (e) {
        const store = useStore.getState();
        if (toast) store.dismissToast(toast);
        store.pushToast('error', e instanceof Error ? e.message : String(e));
      }
    },
    [t, moiVeBuoi],
  );

  const moThuMucBuoi = React.useCallback(
    (buoi: BuoiChup) => {
      useStore.getState().chonBuoi(buoi.id);
      if (buoi.thuMucGoc.length === 0) return;
      void pick({ paths: buoi.thuMucGoc });
    },
    [pick],
  );

  return { buoiHop, goiYBuoi, pick, moBuoiMoi, suaBuoiDangMo, quanLyBuoi, dongBuoiHop, moThuMucBuoi };
}
