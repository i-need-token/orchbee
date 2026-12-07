import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopTabStrip.module.css';

/**
 * The Tab strip of the desktop application with its one selected Tab, then the new-Tab button with
 * the button that opens the new-Tab list after it, as the product pairs them while it offers more
 * than one kind of Tab, and at its end the File Bar button, which shows the File Bar docked
 * (`fileBarShown`) or not. While the Sidebar is hidden (`sidebarHidden`), the strip starts where the
 * product's does on a Mac: past the traffic lights at the window's start, with the sidebar button
 * and the Session switcher. A DesktopWindow with no Sidebar beside the strip shows that start
 * itself (`data-tab-strip-start`). The Tab shows the state of its most urgent Agent and an unread
 * mark, or the terminal icon when it holds no Agent (`state` left out). `bind` names the scene
 * values script writes into it.
 */
export function DesktopTabStrip({
	title,
	state,
	unread = false,
	sidebarHidden = false,
	fileBarShown = false,
	bind,
}: {
	title: string;
	state?: AgentState;
	unread?: boolean;
	sidebarHidden?: boolean;
	fileBarShown?: boolean;
	bind?: { readonly state?: string; readonly unread?: string };
}): ReactElement {
	return (
		<div className={styles['strip']} data-sidebar-hidden={sidebarHidden ? '' : undefined}>
			<span className={styles['start']} data-tab-strip-start=''>
				<DesktopSidebarControls />
			</span>
			<div className={styles['tab']}>
				<span className={styles['icon']}>
					{state === undefined ? (
						<Codicon name='terminal' />
					) : (
						<StateGlyph state={state} bind={bind?.state} host='desktop' />
					)}
				</span>
				<span className={styles['title']}>{title}</span>
				<span className={styles['unread']} hidden={!unread} data-scene-show={bind?.unread} />
				<span className={styles['button']}>
					<Codicon name='close' />
				</span>
			</div>
			<span className={styles['newTab']}>
				<Codicon name='add' />
			</span>
			<span className={styles['newTabMenu']}>
				<Codicon name='chevron-down' />
			</span>
			<span className={styles['fileBarToggle']}>
				<Codicon name={fileBarShown ? 'layout-sidebar-right' : 'layout-sidebar-right-off'} />
			</span>
		</div>
	);
}
