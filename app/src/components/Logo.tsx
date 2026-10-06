/**
 * The ActsOne mark, drawn as vector rather than shipped as a PNG so it stays crisp at 20px in the
 * top bar and at any size elsewhere, and so it costs no network request in the desktop shell.
 *
 * THE GEOMETRY IS COPIED, NOT REDRAWN. Every path below is transcribed from `assets/logo.svg`,
 * which is itself transcribed from `assets/nguon-goc-studio/favicon.svg` — the studio's own file.
 * It is the same transcription FastCut's `src/components/Logo.tsx` carries, so the two apps show
 * one mark.
 *
 * ============================================================================================
 * THE ONE THING EVERYBODY GETS WRONG: THE MARK IS NOT FOUR-WAY SYMMETRIC
 * ============================================================================================
 * `PETAL` is a 310 square whose TOP-RIGHT corner is square and whose other three corners are a
 * single r155 sweep. It is used four times through four rotations:
 *
 *   top-left       rotate(90)    square corner points down-right   → INWARD
 *   top-right      rotate(180)   square corner points down-left    → INWARD
 *   bottom-left    rotate(270)   square corner points UP-LEFT      → OUTWARD
 *   bottom-right   rotate(270)   square corner points up-left      → inward
 *
 * rotate(270) APPEARS TWICE. Drawing it the intuitive way — "all four point at the centre", i.e.
 * rotate(0) for the bottom-left — produces a mark that is wrong in exactly one quadrant, which is
 * the hardest kind of wrong to notice and the easiest for the studio to notice. The source file
 * records the check: IoU against the original artwork is 0.9969 for the correct rotation versus
 * 0.8769 for the intuitive one. So the bottom-right petal is a MIRROR of the bottom-left rather than
 * the rotational completion of the set.
 *
 * The transforms are left as `translate()` + `rotate()` rather than baked into path data, so this
 * file can still be diffed line-for-line against `assets/logo.svg`.
 *
 * THE TEARDROP'S TWO SIDES ARE BÉZIERS, NOT STRAIGHT TANGENTS. A traced version had them as lines
 * meeting the arc at a tangent; at header size the difference is a pixel, and it is still not the
 * shape the studio uses on everything else.
 *
 * The mark's own box is 1000 x 662 — wider than it is tall — so `size` sets the WIDTH and the height
 * follows. A square box would force either a distorted mark or invisible padding every caller would
 * then have to compensate for.
 *
 * NOT THE APP ICON. The desktop icon is a different composition with its own plate, gradient and
 * shadow (`assets/nguon-goc-studio/favicon.svg`). What is copied here is the MARK ALONE, unplated, because in the
 * header it sits on the app's own surface and a plate would read as a second card.
 *
 * ACCESSIBILITY: decorative by default. Beside the wordmark the logo says nothing the text does not
 * already say, so it is hidden from screen readers unless a caller passes `title`, which turns it
 * into a labelled image.
 */
import React from 'react';

export interface LogoProps extends Omit<React.SVGProps<SVGSVGElement>, 'width' | 'height'> {
  /** Rendered width in px. Height follows the mark's own 1000:662 proportion. */
  size?: number;
  /** Supply only when the logo stands alone and has to carry a name. */
  title?: string;
}

/*
 * The artwork's own hexes. NOT the interface palette, and deliberately not rounded to it: the mark
 * belongs to the studio and predates this app's tokens. #63C7FA is not #1570EF and must not become
 * it — a brand mark that drifts to match whatever product it is sitting in stops being a brand mark.
 */
const PALE = '#B5D9F2';
const BRIGHT = '#63C7FA';
const YELLOW = '#F9EC00';

const VIEW_W = 1000;
const VIEW_H = 662;

/** One petal: a 310 square, top-right corner square, the other three corners one r155 sweep. */
const PETAL = 'M0 155 A155 155 0 0 1 155 0 H310 V155 A155 155 0 0 1 155 310 A155 155 0 0 1 0 155 Z';

export const Logo: React.FC<LogoProps> = ({ size = 28, title, ...rest }) => {
  const labelled = typeof title === 'string' && title.length > 0;

  /*
   * The `<defs>` id has to be unique per instance. The header and an About panel can both be mounted
   * at once, and two `<use href="#petal">` in one document resolve to whichever `<path id>` the
   * browser saw first — harmless while the shape is identical, a silent bug the day one is not.
   */
  const uid = React.useId().replace(/:/g, '');
  const petalId = `logo-petal-${uid}`;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      width={size}
      height={Math.round((size * VIEW_H) / VIEW_W)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={labelled ? 'img' : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      {...rest}
    >
      {labelled ? <title>{title}</title> : null}

      <defs>
        <path id={petalId} d={PETAL} />
      </defs>

      {/* Offsets and rotations verbatim from `assets/logo.svg`. Note the repeated 270. */}
      <use href={`#${petalId}`} fill={PALE} transform="translate(8,2) rotate(90 155 155)" />
      <use href={`#${petalId}`} fill={BRIGHT} transform="translate(345,2) rotate(180 155 155)" />
      <use href={`#${petalId}`} fill={PALE} transform="translate(8,352) rotate(270 155 155)" />
      <use href={`#${petalId}`} fill={BRIGHT} transform="translate(345,352) rotate(270 155 155)" />

      {/* The teardrop: an r155 circle centred (845, 155) whose lower half tapers to a point at
          (845, 390) along two béziers. */}
      <path
        fill={PALE}
        d="M845 390 C 782 336 690 282 690 155 A 155 155 0 0 1 1000 155 C 1000 282 908 336 845 390 Z"
      />

      <circle cx="845" cy="530" r="118" fill={YELLOW} />
    </svg>
  );
};
