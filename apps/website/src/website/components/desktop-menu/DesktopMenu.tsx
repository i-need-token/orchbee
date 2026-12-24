import type { ReactElement, ReactNode } from 'react';

import { Codicon } from '../codicon/Codicon';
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
	/** Names the rows from this one on. */
	readonly heading?: string;
	/** The row opens a menu of its own beside it, drawn where the story opens it (`submenu`). */
	readonly leads?: boolean;
	readonly submenu?: ReactNode;
	/** The row ends something, so it stands in red. */
	readonly danger?: boolean;
}

/** A menu of the desktop application, 250 pixels wide: its rows, under the field that filters them
 * where it has one, which says so while it is empty (`field`). */
export function DesktopMenu({
	field,
	items,
	cue,
}: {
	field?: string;
	items: readonly DesktopMenuItem[];
	cue: Cue;
}): ReactElement {
	return (
		<span className={styles['menu']} data-cue={cueOf(cue)}>
			{field === undefined ? null : <span className={styles['field']}>{field}</span>}
			{items.flatMap((item) => [
				item.parted === true ? (
					<span className={styles['line']} key={`line ${item.label}`} />
				) : null,
				item.heading === undefined ? null : (
					<span className={styles['heading']} key={`heading ${item.label}`}>
						{item.heading}
					</span>
				),
				<Row item={item} key={item.label} />,
			])}
		</span>
	);
}

function Row({ item }: { item: DesktopMenuItem }): ReactElement {
	return (
		<span
			className={styles['item']}
			data-active={present(item.active)}
			data-actives={trackOf(item.active)}
			data-danger={item.danger === true ? '' : undefined}
		>
			<span className={styles['mark']}>{item.mark}</span>
			<span className={styles['text']}>{item.label}</span>
			{item.leads === true ? (
				<span className={styles['leads']}>
					<Codicon name='chevron-right' />
				</span>
			) : null}
			{item.place === undefined ? null : (
				<span className={styles['place']} data-place={item.place} />
			)}
			{item.submenu === undefined ? null : (
				<span className={styles['submenu']}>{item.submenu}</span>
			)}
		</span>
	);
}
