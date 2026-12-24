import type { ReactElement } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue, Track } from '../figure/tellStory';
import { PressedKey } from '../pressed-key/PressedKey';
import styles from './Pointer.module.css';

// The arrowhead, its tip at the origin: two straight sides and a base that curves in toward the tip, in
// the units of a box 36 wide whose corner lies 6 up and left of the tip.
const ARROW = 'M0 0L0.6 18Q3.4 7 13.8 11.6Z';
// The strokes that round the ink's edges and, wider, draw the outline: each stands out half its width.
const INK_STROKE = 3.6;
const OUTLINE_STROKE = 9.2;

/**
 * The person's pointer in a drawn figure: a chunky arrowhead in ink with a thick light outline, larger
 * than a system's and without its stem, so no visitor mistakes it for theirs. `places` names the parts
 * it goes to (`data-place`), one after the other: `rest` is a point of its own in the middle of the
 * window, or nearer its start where its end is cut off (`near`), and `away` hides it. A figure with two
 * pointers gives each a `rest` of another name. `presses` says when it presses where it stands. While the
 * person presses Enter instead (`enters`), the key shows beside it, and while they drag something
 * (`carries`), its name on the product's own label. It moves over the positioned box that holds it, and
 * only a script shows it.
 */
export function Pointer({
	rest = 'rest',
	places,
	presses,
	enters = [],
	carries = [],
	near = false,
}: {
	rest?: string;
	places: Track<string>;
	presses: readonly number[];
	enters?: readonly Cue[];
	carries?: readonly { readonly name: string; readonly cue: Cue }[];
	near?: boolean;
}): ReactElement {
	return (
		<>
			<span className={styles['rest']} data-near={near ? '' : undefined} data-place={rest} />
			<div
				className={styles['pointer']}
				aria-hidden='true'
				hidden
				data-pointer=''
				data-places={places.track}
				data-presses={presses.join(' ')}
			>
				<span className={styles['ripple']} data-pointer-ripple='' />
				<svg className={styles['arrow']} viewBox='-6 -6 36 36' data-pointer-body=''>
					<path
						className={styles['outline']}
						d={ARROW}
						strokeLinejoin='round'
						strokeWidth={OUTLINE_STROKE}
					/>
					<path
						className={styles['ink']}
						d={ARROW}
						strokeLinejoin='round'
						strokeWidth={INK_STROKE}
					/>
				</svg>
				<span className={styles['beside']}>
					{enters.map((enter) => (
						<PressedKey key={enter.from} keys='Enter ↵' cue={enter} />
					))}
					{carries.map(({ name, cue }) => (
						<span className={styles['carried']} key={cue.from} data-cue={cueOf(cue)}>
							{name}
						</span>
					))}
				</span>
			</div>
		</>
	);
}
