import type { ReactElement } from 'react';

import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { cueOf, present, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopTabStrip.module.css';

/** A Tab: its title, the state of its most urgent Agent, or where it holds no Agent the icon of what it
 * shows, or of its file (`file`), whose title stands in italics while the next file would take its place;
 * its unread mark, and whether it is the active one. */
interface DesktopTab {
	readonly title: string;
	readonly state?: Changing<AgentState>;
	readonly icon?: CodiconName;
	readonly file?: DesktopFileType;
	readonly unread?: boolean;
	readonly active?: Flag;
	readonly cue?: Cue;
}

/** The icons at the end of a floating window's Tab strip: those of a file's changes, then the window's. */
const FLOATING_ACTIONS: readonly CodiconName[] = [
	'go-to-file',
	'arrow-up',
	'arrow-down',
	'ellipsis',
];
const FLOATING_CONTROLS: readonly CodiconName[] = ['panels', 'screen-full', 'close'];

/**
 * The Tab strip of the desktop application: its Tabs, each on a surface of its own, the active one
 * joined to what it shows; then the new-Tab button with the button that opens the new-Tab list after
 * it, as the product pairs them while it offers more than one kind of Tab; and at its end the File Bar
 * button, nothing where the docked File Bar follows with that button (`end: 'file-bar'`) or where the
 * window's end is out of sight (`end: 'cut'`), or a floating window's own buttons (`end: 'floating'`). While the Sidebar is hidden
 * (`sidebarHidden`), the strip starts where the product's does on a Mac: past the traffic lights at the
 * window's start, with the sidebar button and the Session switcher.
 */
export function DesktopTabStrip({
	tabs,
	sidebarHidden = false,
	end = 'toggle',
}: {
	tabs: readonly DesktopTab[];
	sidebarHidden?: boolean;
	end?: 'toggle' | 'file-bar' | 'cut' | 'floating';
}): ReactElement {
	return (
		<div className={styles['strip']} data-end={end}>
			{sidebarHidden ? (
				<span className={styles['start']}>
					<DesktopSidebarControls />
				</span>
			) : null}
			{tabs.map(({ title, state, icon = 'terminal', file, unread = false, active, cue }) => (
				<div
					className={styles['tab']}
					key={title}
					data-active={present(active ?? tabs.length === 1)}
					data-actives={trackOf(active)}
					data-cue={cueOf(cue)}
				>
					<span className={styles['icon']}>
						{file === undefined ? null : <DesktopFileIcon type={file} />}
						{file !== undefined || state !== undefined ? null : <Codicon name={icon} />}
						{state === undefined ? null : <StateGlyph state={state} host='desktop' />}
					</span>
					<span className={styles['title']} data-file={file === undefined ? undefined : ''}>
						{title}
					</span>
					<span className={styles['unread']} hidden={!unread} />
					<span className={styles['close']}>
						<Codicon name='close' />
					</span>
				</div>
			))}
			<span className={styles['newTab']}>
				<Codicon name='add' />
			</span>
			<span className={styles['newTabMenu']}>
				<Codicon name='chevron-down' />
			</span>
			{end === 'toggle' ? (
				<span className={styles['fileBarToggle']}>
					<Codicon name='layout-sidebar-right-off' />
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
							<Codicon name={name} />
						</span>
					))}
					<span className={styles['divider']} />
					{FLOATING_CONTROLS.map((name) => (
						<span className={styles['action']} key={name}>
							<Codicon name={name} />
						</span>
					))}
				</span>
			) : null}
		</div>
	);
}
