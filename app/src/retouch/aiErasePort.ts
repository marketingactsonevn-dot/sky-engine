import type { AiErasePort } from '../components/panels/AiPanel';
import { aiGhepVung, aiHopVung, preview } from '../lib/api';
import { AI_ERASE_GROUP } from '../lib/aiErase';
import { paramsKhungDay } from '../lib/sdcpp/imageInput';
import { isCollage, type Photo } from '../lib/types';
import { useStore } from '../store/useStore';
import { MASK_RADIUS_MAX, MASK_RADIUS_MIN, useToolStore } from '../store/useToolStore';

/** Snapshot the source and parameters when a job starts, even if the editor changes photos. */
export function createAiErasePort(photo: Photo | null, holding: boolean, radius: number): AiErasePort {
  return {
    photoPath: photo?.path ?? null,
    onImageFullFrame: (on) => useToolStore.setState({ aiImageFullFrame: on }),
    captureImageInput: (fullFrame, edge) => {
      if (!photo || photo.kind === 'canvas' || isCollage(photo)) throw new Error('Open a photo first.');
      const path = photo.path;
      const params = paramsKhungDay(photo.params, fullFrame);
      return async () => {
        const frame = await preview(path, params, edge, undefined, fullFrame, true);
        if (frame.meta.lamaPending === true) throw new Error('The photo is still processing. Wait for the preview, then try again.');
        return frame.blob;
      };
    },
    captureKhoGoc: () => {
      if (!photo || photo.kind === 'canvas' || isCollage(photo)) throw new Error('Open a photo first.');
      const path = photo.path;
      const params = paramsKhungDay(photo.params);
      return {
        hop: (strokes, edge) => aiHopVung(path, params, strokes, edge),
        ghep: (req) => aiGhepVung(path, params, req),
      };
    },
    photoName: photo?.name ?? null,
    width: photo?.meta?.width ?? null,
    height: photo?.meta?.height ?? null,
    thumbUrl: photo?.thumbUrl ?? null,
    holding,
    onHold: (on) => useToolStore.getState().setMaskGroup(on ? AI_ERASE_GROUP : null),
    onKept: (duong) => useStore.getState().addPhotos([duong]),
    radius,
    onRadius: (r) => useToolStore.getState().setMaskRadius(r),
    radiusMin: MASK_RADIUS_MIN,
    radiusMax: MASK_RADIUS_MAX,
  };
}
