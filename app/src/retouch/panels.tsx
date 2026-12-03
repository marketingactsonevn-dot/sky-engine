import React from 'react';
import { BookmarkPlus, RotateCcw } from 'lucide-react';
import { ConfirmPopover, IconButton, NamePopover, PopoverAnchor } from '../components/ui';
import type { PanelContext } from '../components/panels/Group';
import { AiPanel, type AiErasePort } from '../components/panels/AiPanel';
import { BackgroundPanel } from '../components/panels/BackgroundPanel';
import { ColorPanel } from '../components/panels/ColorPanel';
import { CropPanel } from '../components/panels/CropPanel';
import { DesignPanel } from '../components/panels/DesignPanel';
import { LutPanel } from '../components/panels/LutPanel';
import { MakeupPanel } from '../components/panels/MakeupPanel';
import { PortraitPanel } from '../components/panels/PortraitPanel';
import { ReshapePanel } from '../components/panels/ReshapePanel';
import type { OverlayLayers } from '../lib/overlayLayers';
import { useStore } from '../store/useStore';
import { useT } from '../lib/i18n';
import { isSectionAtDefaults, SECTION_SCOPE } from '../lib/types';
import type { SectionId } from '../lib/types';

type PanelSlotProps = PanelContext & {
  layers?: OverlayLayers;
  onLayersChange?: (next: OverlayLayers) => void;
  hasContourData?: boolean;
  hasFace?: boolean;
  activeSlider?: string[];
  src?: string | null;
  analysis?: Record<string, unknown> | null;
  onSubjectChange?: (subject: string) => void;
  subjectEditsPending?: boolean;
  imageAspect?: number | null;
  onAiPreview?: (url: string | null) => void;
  onOpenControlCenter?: () => void;
  aiErase?: AiErasePort;
  onSinhAnh?: (duong: string) => void;
  onBoAnhSinh?: (duong: string) => void;
  onPickPhotos?: () => void;
  onStartBlank?: () => void;
};

export const PANELS: Record<SectionId, React.ComponentType<PanelSlotProps>> = {
  color: ColorPanel,
  portrait: PortraitPanel,
  makeup: MakeupPanel,
  reshape: ReshapePanel,
  lut: LutPanel,
  bg: BackgroundPanel,
  crop: CropPanel,
  design: DesignPanel,
  ai: AiPanel,
};

export const PANEL_TITLE: Record<SectionId, string> = {
  color: 'Color Adjustments',
  portrait: 'Portrait Retouching',
  makeup: 'Makeup',
  reshape: 'Facial Reshape',
  lut: 'Color LUT',
  bg: 'Background Adjustments',
  crop: 'Crop & Rotate',
  design: 'Design',
  ai: 'AI',
};

export const CANVAS_DISABLED_SECTIONS: Partial<Record<SectionId, string>> = {
  color: 'This tool needs a photo',
  portrait: 'This tool needs a photo',
  makeup: 'This tool needs a photo',
  reshape: 'This tool needs a photo',
  lut: 'This tool needs a photo',
  bg: 'This tool needs a photo',
  ai: 'This tool needs a photo',
};

export function TabHeaderActions({ section, hasPhoto }: { section: SectionId; hasPhoto: boolean }) {
  const t = useT();
  const saveTabPreset = useStore((x) => x.saveTabPreset);
  const resetSection = useStore((x) => x.resetSection);
  const params = useStore((x) => (x.photoId ? (x.photos[x.photoId]?.params ?? null) : null));

  const [open, setOpen] = React.useState<'save' | 'reset' | null>(null);

  const inScope = SECTION_SCOPE[section].length > 0;
  const atDefaults = params ? isSectionAtDefaults(params, section) : true;

  if (!inScope) return null;

  return (
    <>
      <PopoverAnchor
        popover={
          open === 'save' ? (
            <NamePopover
              title={t('Name this preset')}
              placeholder={t('e.g. Warm studio')}
              saveLabel={t('Save')}
              cancelLabel={t('Cancel')}
              onCancel={() => setOpen(null)}
              onSave={(name) => {
                setOpen(null);
                void saveTabPreset(section, name);
              }}
            />
          ) : null
        }
        onDismiss={() => setOpen(null)}
      >
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Save preset')}
          title={t('Save every setting in this tab as a named preset')}
          disabled={!hasPhoto}
          onClick={() => setOpen((cur) => (cur === 'save' ? null : 'save'))}
        >
          <BookmarkPlus />
        </IconButton>
      </PopoverAnchor>

      <PopoverAnchor
        popover={
          open === 'reset' ? (
            <ConfirmPopover
              title={t('Reset every setting in this tab?')}
              detail={t('Only this tab goes back to the app defaults. The other tabs are left alone.')}
              confirmLabel={t('Reset tab')}
              cancelLabel={t('Cancel')}
              onCancel={() => setOpen(null)}
              onConfirm={() => {
                setOpen(null);
                resetSection(section);
              }}
            />
          ) : null
        }
        onDismiss={() => setOpen(null)}
      >
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Reset this tab')}
          title={
            atDefaults
              ? t('This tab is already at the app defaults')
              : t('Put every setting in this tab back to the app defaults')
          }
          disabled={!hasPhoto || atDefaults}
          onClick={() => setOpen((cur) => (cur === 'reset' ? null : 'reset'))}
        >
          <RotateCcw />
        </IconButton>
      </PopoverAnchor>
    </>
  );
}
