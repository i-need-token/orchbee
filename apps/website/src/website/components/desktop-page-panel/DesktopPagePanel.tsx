import type { ReactElement, ReactNode } from 'react';

import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import { cueOf, present, trackOf } from '../figure/figure-attributes';
import type { Cue, Flag } from '../figure/tellStory';
import styles from './DesktopPagePanel.module.css';

function Command({ icon }: { icon: ProductIconName }): ReactElement {
	return (
		<span className={styles['command']}>
			<ProductIcon name={icon} />
		</span>
	);
}

/**
 * A Panel of the desktop application that shows a web page beside other Panels: its title bar is the
 * page's bar, with the grip, back, forward and reload, the address, Pick Element, which fills while
 * the person picks (`picking`), More and Close; then the page (`children`), and over it, under Pick
 * Element, the menu the pick opens (`menu`). A page `alone` in its Tab has the bar without the grip and
 * Close. `pickPlace` names Pick Element for the figure's pointer.
 */
export function DesktopPagePanel({
	address,
	alone = false,
	picking = false,
	pickPlace,
	menu,
	cue,
	children,
}: {
	address: string;
	alone?: boolean;
	picking?: Flag;
	pickPlace?: string;
	menu?: ReactNode;
	cue?: Cue;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['panel']} data-cue={cueOf(cue)}>
			<div className={styles['bar']} data-alone={alone ? '' : undefined}>
				{alone ? null : <Command icon='gripper' />}
				<Command icon='arrow-left' />
				<Command icon='arrow-right' />
				<Command icon='refresh' />
				<span className={styles['address']}>{address}</span>
				<span
					className={styles['pick']}
					data-active={present(picking)}
					data-actives={trackOf(picking)}
					data-place={pickPlace}
				>
					<ProductIcon name='inspect' />
				</span>
				<Command icon='ellipsis' />
				{alone ? null : <Command icon='close' />}
				{menu === undefined ? null : <span className={styles['menu']}>{menu}</span>}
			</div>
			<div className={styles['page']}>{children}</div>
		</div>
	);
}
