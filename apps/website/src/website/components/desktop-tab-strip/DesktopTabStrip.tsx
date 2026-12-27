import type { ReactElement } from 'react';

import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { cueOf, present, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopTabStrip.module.css';

/** A Tab: its title, the state of its most urgent Agent, or where it holds no Agent the icon of what it
 * shows, or of its file (`file`), whose title stands in italics while the next file would take its place
 * (`passing`); and whether it is the active one. `place` names it for a figure's pointer. */
interface DesktopTab {
	readonly title: string;
	readonly state?: Changing<AgentState>;
	readonly icon?: ProductIconName;
	readonly file?: DesktopFileType;
	readonly passing?: boolean;
	readonly active?: Flag;
	readonly place?: string;
	readonly cue?: Cue;
}

/** The icons at the end of a floating window's Tab strip: those of a file's changes, then the window's. */
const FLOATING_ACTIONS: readonly ProductIconName[] = [
	'go-to-file',
	'arrow-up',
	'arrow-down',
	'ellipsis',
];
const FLOATING_CONTROLS: readonly ProductIconName[] = ['panels', 'screen-full', 'close'];

/**
 * The Tab strip of the desktop application, on the window's ground: its Tabs, the active one raised;
 * then the new-Tab button with the button that opens the new-Tab list after it, as the product pairs
 * them while it offers more than one kind of Tab; and at its end the File Bar button, nothing where the
 * docked File Bar follows with that button (`end: 'file-bar'`) or where the window's end is out of sight
 * (`end: 'cut'`), or a floating window's own buttons (`end: 'floating'`). Where several Areas share the
 * window, each strip ends with the Area's menu (`end: 'area'`), before the File Bar button where the
 * Area reaches the window's end (`end: 'last-area'`).
 */
export function DesktopTabStrip({
	tabs,
	end = 'toggle',
}: {
	tabs: readonly DesktopTab[];
	end?: 'toggle' | 'file-bar' | 'cut' | 'floating' | 'area' | 'last-area';
}): ReactElement {
	return (
		<div className={styles['strip']} data-end={end}>
			{tabs.map(({ title, state, icon = 'terminal', file, passing, active, place, cue }) => (
				<div
					className={styles['tab']}
					key={title}
					data-active={present(active ?? tabs.length === 1)}
					data-actives={trackOf(active)}
					data-place={place}
					data-cue={cueOf(cue)}
				>
					<span className={styles['icon']}>
						{file === undefined ? null : <DesktopFileIcon type={file} />}
						{file !== undefined || state !== undefined ? null : <ProductIcon name={icon} />}
						{state === undefined ? null : <StateGlyph state={state} host='desktop' />}
					</span>
					<span
						className={styles['title']}
						data-file={file === undefined ? undefined : ''}
						data-passing={passing === true ? '' : undefined}
					>
						{title}
					</span>
					<span className={styles['close']}>
						<ProductIcon name='close' />
					</span>
				</div>
			))}
			<span className={styles['newTab']}>
				<ProductIcon name='add' />
			</span>
			<span className={styles['newTabMenu']}>
				<ProductIcon name='chevron-down' />
			</span>
			{end === 'area' || end === 'last-area' ? (
				<span className={styles['areaMenu']}>
					<ProductIcon name='ellipsis' />
				</span>
			) : null}
			{end === 'toggle' || end === 'last-area' ? (
				<span className={styles['fileBarToggle']}>
					<ProductIcon name='sidebar-right-off' />
				</span>
			) : null}
			{end === 'floating' ? (
				<span className={styles['actions']}>
					{FLOATING_ACTIONS.map((name) => (
						<span
							className={styles['action']}
							data-spared={name === 'ellipsis' ? undefined : ''}
							key={name}
						>
							<ProductIcon name={name} />
						</span>
					))}
					<span className={styles['divider']} />
					{FLOATING_CONTROLS.map((name) => (
						<span className={styles['action']} key={name}>
							<ProductIcon name={name} />
						</span>
					))}
				</span>
			) : null}
		</div>
	);
}
