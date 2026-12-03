export default {
  navigation: ['src/App.tsx', 'check:doiws'],
  settings: ['src/components/ControlCenter.tsx', 'check:cchub'],
  commands: ['src/shell/StudioConsole.tsx', 'check:doiws'],
  theme: ['src/styles', 'check:tokens'],
  handoff: ['src/lib/moTrongFastCut.ts', 'check:cut:handoff'],
  close: ['src/lib/flushOnCloseCore.ts', 'check:shell'],
  redaction: ['src/lib/redact.ts', 'check:download:core', 'check:telemetry'],
  boundaries: ['scripts/check-boundaries.mjs', 'check:boundaries'],
  docs: ['../docs', 'check:so'],
  dock: ['src/shell/WorkspaceDock.tsx', 'check:doiws'],
};
