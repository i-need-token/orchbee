import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import { WindowCaption } from '../window-caption/WindowCaption';
import styles from './DesktopTabStrip.module.css';

/**
 * The Tab strip of the desktop application with its one selected Tab, the new-Tab button with the
 * button that opens the new-Tab list after it, as the product pairs them while it offers more than
 * one kind of Tab, and the window's caption glyphs at its end, unless the File Bar's top row holds
 * them (`caption` false). While the Sidebar is hidden (`sidebarHidden`), the sidebar button and the
 * Session switcher stand at its start, where the product keeps them. The Tab shows the state of its
 * most urgent Agent and an unread mark, or the terminal icon when it holds no Agent (`state` left
 * out). `bind` names the scene values script writes into it.
 */
export function DesktopTabStrip({
	title,
	state,
	unread = false,
	caption = true,
	sidebarHidden = false,
	bind,
}: {
	title: string;
	state?: AgentState;
	unread?: boolean;
	caption?: boolean;
	sidebarHidden?: boolean;
	bind?: { readonly state?: string; readonly unread?: string };
}): ReactElement {
	return (
		<div className={styles['strip']}>
			{sidebarHidden ? (
				<span className={styles['sidebarControls']}>
					<DesktopSidebarControls />
				</span>
			) : null}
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
			{caption ? <WindowCaption placement='end' /> : null}
		</div>
	);
}
