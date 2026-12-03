import React from 'react';
import { Viewer } from '../components/Viewer';
import { useStore } from '../store/useStore';
import { useHealStore } from '../store/useHealStore';
import { useToolStore, WB_PICK_RADIUS } from '../store/useToolStore';
import { chamOngHutTai } from '../store/ongHutWb';
import { TAT_TAY } from '../store/tat';
import { sectionOfMaskGroup } from '../lib/types';
import { AI_ERASE_GROUP } from '../lib/aiErase';

type ViewerToolProps = 'pan' | 'onPanChange' | 'zoom' | 'onZoomChange' | 'previewState' | 'refining' | 'spotRadius' | 'activeSlider'
  | 'healTool' | 'healRadius' | 'healSource' | 'onHealSourceChange'
  | 'liquifyActive' | 'liquifyMode' | 'liquifyRadius' | 'liquifyStrength'
  | 'maskGroup' | 'maskRadius' | 'maskErase' | 'onMaskRadiusChange'
  | 'wbPickActive' | 'wbPickRadius' | 'wbPickBusy' | 'onWbPick'
  | 'tatActive' | 'tatNhan' | 'tatConTro' | 'onTat';

export function ViewerPan(
  props: Omit<React.ComponentProps<typeof Viewer>, ViewerToolProps>,
): React.ReactElement {
  const pan = useStore((x) => x.pan);
  const setPan = useStore((x) => x.setPan);
  const zoom = useStore((x) => x.zoom);
  const setZoom = useStore((x) => x.setZoom);
  const previewState = useStore((x) => x.previewState);
  const refining = useStore((x) => x.previewRefining); // CORE-01: khung đang hiện là bản tạm, engine còn vá
  const spotRadius = useStore((x) => x.bgSpotRadius);
  const activeSlider = useStore((x) => (x.faceOverlay ? x.hoverSlider : undefined));
  const section = useStore((x) => x.section);

  const healTool = useHealStore((x) => x.tool);
  const healRadius = useHealStore((x) => x.radius);
  const healSource = useHealStore((x) => x.source);
  const setHealSource = useHealStore((x) => x.setSource);

  const liquifyOn = useToolStore((x) => x.liquifyOn);
  const liquifyMode = useToolStore((x) => x.liquifyMode);
  const liquifyRadius = useToolStore((x) => x.liquifyRadius);
  const liquifyStrength = useToolStore((x) => x.liquifyStrength);

  const maskGroup = useToolStore((x) => x.maskGroup);
  const maskRadius = useToolStore((x) => x.maskRadius);
  const maskErase = useToolStore((x) => x.maskErase);
  const setMaskRadius = useToolStore((x) => x.setMaskRadius);
  const wbPick = useToolStore((x) => x.wbPick);
  const wbPickSize = useToolStore((x) => x.wbPickSize);
  const wbPickBusy = useToolStore((x) => x.wbPickBusy);
  const tat = useToolStore((x) => x.tat);

  return (
    <Viewer
      {...props}
      pan={pan}
      onPanChange={setPan}
      zoom={zoom}
      onZoomChange={setZoom}
      previewState={previewState}
      refining={refining}
      spotRadius={spotRadius}
      activeSlider={activeSlider}
      healTool={section === 'portrait' && healTool !== 'off' ? healTool : null}
      healRadius={healRadius}
      healSource={healSource}
      onHealSourceChange={setHealSource}
      liquifyActive={section === 'reshape' && liquifyOn}
      liquifyMode={liquifyMode}
      liquifyRadius={liquifyRadius}
      liquifyStrength={liquifyStrength}
      maskGroup={
        maskGroup !== null
        && (maskGroup === AI_ERASE_GROUP
          ? section === 'ai'
          : sectionOfMaskGroup(maskGroup) === section)
          ? maskGroup
          : null
      }
      maskRadius={maskRadius}
      maskErase={maskErase}
      onMaskRadiusChange={setMaskRadius}
      wbPickActive={section === 'color' && wbPick}
      wbPickRadius={WB_PICK_RADIUS[wbPickSize]}
      wbPickBusy={wbPickBusy}
      onWbPick={chamOngHutTai}
      tatActive={section === 'color' && tat !== null}
      tatNhan={tat === 'curve' ? 'Drag up or down on the photo to move the curve at that tone'
        : tat === 'levels' ? 'Click on the photo to set a Levels point'
          : 'Drag up or down on the photo to change the colour under the cursor'}
      tatConTro={tat === 'levels' ? 'cham' : 'keo'}
      onTat={TAT_TAY}
    />
  );
}
