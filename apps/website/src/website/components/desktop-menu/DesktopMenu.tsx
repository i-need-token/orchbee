import type { ReactElement, ReactNode } from 'react';

import { cueOf, present, trackOf } from '../figure/figure-attributes';
import type { Cue, Flag } from '../figure/tellStory';
import styles from './DesktopMenu.module.css';

/** A row of a menu: its leading mark, its label, and whether the pointer is on it (`active`). `place`
 * names it for a figure's pointer. */
export interface DesktopMenuItem {
	readonly mark: ReactNode;
	readonly label: string;
	readonly active?: Flag;
	readonly place?: string;
	/** A line over the row parts it from those above. */
	readonly parted?: boolean;
}

/** A menu of the desktop application, 250 pixels wide: its group's label over the rows. */
export function DesktopMenu({
	label,
	items,
	cue,
}: {
	label: string;
	items: readonly DesktopMenuItem[];
	cue: Cue;
}): ReactElement {
	return (
		<span className={styles['menu']} data-cue={cueOf(cue)}>
			<span className={styles['label']}>{label}</span>
			{items.map(({ mark, label: text, active, place, parted = false }) => (
				<span
					key={text}
					className={styles['item']}
					data-active={present(active)}
					data-actives={trackOf(active)}
					data-place={place}
					data-parted={parted ? '' : undefined}
				>
					<span className={styles['mark']}>{mark}</span>
					<span className={styles['text']}>{text}</span>
				</span>
			))}
		</span>
	);
}
