/**
 * Exact solid pictograms supplied by Đại ca Sói.
 *
 * The source artwork is converted once to transparent alpha masks by
 * `app/scripts/build_face_glyph_assets.py`. CSS masks preserve those silhouettes while
 * `currentColor` keeps them compatible with dark/light themes and selected states.
 */
import React from 'react';

import reshapeBrows from '../../assets/face-glyphs/reshape-brows.png';
import reshapeEyes from '../../assets/face-glyphs/reshape-eyes.png';
import reshapeFace from '../../assets/face-glyphs/reshape-face.png';
import reshapeMouth from '../../assets/face-glyphs/reshape-mouth.png';
import reshapeNose from '../../assets/face-glyphs/reshape-nose.png';
import reshapeRatio from '../../assets/face-glyphs/reshape-ratio.png';
import subjectChild from '../../assets/face-glyphs/subject-child.png';
import subjectElderlyFemale from '../../assets/face-glyphs/subject-elderly-female.png';
import subjectElderlyMale from '../../assets/face-glyphs/subject-elderly-male.png';
import subjectFemale from '../../assets/face-glyphs/subject-female.png';
import subjectMale from '../../assets/face-glyphs/subject-male.png';

type GlyphProps = React.HTMLAttributes<HTMLSpanElement>;

interface MaskGlyphProps extends GlyphProps {
  src: string;
}

function MaskGlyph({ src, className, style, ...rest }: MaskGlyphProps) {
  return (
    <span
      {...rest}
      data-face-glyph=""
      aria-hidden="true"
      className={['inline-block size-[22px] shrink-0', className].filter(Boolean).join(' ')}
      style={{
        backgroundColor: 'currentColor',
        WebkitMaskImage: `url("${src}")`,
        WebkitMaskPosition: 'center',
        WebkitMaskRepeat: 'no-repeat',
        WebkitMaskSize: 'contain',
        maskImage: `url("${src}")`,
        maskPosition: 'center',
        maskRepeat: 'no-repeat',
        maskSize: 'contain',
        ...style,
      }}
    />
  );
}

export function FaceShapeGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeFace} {...props} />;
}

export function FaceRatioGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeRatio} {...props} />;
}

export function BrowGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeBrows} {...props} />;
}

export function EyeGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeEyes} {...props} />;
}

export function NoseGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeNose} {...props} />;
}

export function MouthGlyph(props: GlyphProps) {
  return <MaskGlyph src={reshapeMouth} {...props} />;
}

export function SubjectFemaleGlyph(props: GlyphProps) {
  return <MaskGlyph src={subjectFemale} {...props} />;
}

export function SubjectMaleGlyph(props: GlyphProps) {
  return <MaskGlyph src={subjectMale} {...props} />;
}

export function SubjectChildGlyph(props: GlyphProps) {
  return <MaskGlyph src={subjectChild} {...props} />;
}

export function SubjectElderlyFemaleGlyph(props: GlyphProps) {
  return <MaskGlyph src={subjectElderlyFemale} {...props} />;
}

export function SubjectElderlyMaleGlyph(props: GlyphProps) {
  return <MaskGlyph src={subjectElderlyMale} {...props} />;
}
