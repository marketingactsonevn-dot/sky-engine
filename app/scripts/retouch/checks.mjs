export default {
  preview: ['src/retouch/preview/usePreviewScheduler.ts', 'check:dua'],
  crop: ['src/components/CropOverlay.tsx', 'check:retouch:crop:toan'],
  levels: ['src/components/panels/ColorPanel.tsx', 'check:retouch:levels'],
  'export-cancel': ['src/retouch/ExportDialogHost.tsx', 'check:xuat:huyhop'],
  session: ['src/lib/sessionPersist.ts', 'check:chotphien'],
  'design-undo': ['src/store/designGhiLichSu.ts', 'check:design:undo'],
  album: ['src/components/album', 'check:album'],
  'ai-input': ['src/retouch/aiErasePort.ts', 'check:ai:ghep'],
  'ai-composite': ['../engine/retouch/ai_ghep.py', 'check:ai:ghep'],
  tile: ['src/retouch/preview/useTile.ts', 'check:retouch:osoi'],
  toolbar: ['src/components/Header.tsx', 'check:header:hep'],
};
