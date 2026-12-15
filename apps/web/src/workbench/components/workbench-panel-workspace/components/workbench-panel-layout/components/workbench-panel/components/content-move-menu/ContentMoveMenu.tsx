import { DropdownMenu, DropdownMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchActionDropdownMenuContent } from '../../../../../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './ContentMoveMenu.module.css';

interface ContentMoveMenuProps {
	/** What holds the menu: the content's tab, below which it opens, or its Panel's body, at the top. */
	readonly at: 'body' | 'tab';
	readonly contentId: string;
	readonly panelId: string;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * The keyboard's Move to menu of a content, open while it is the content the window's menu names: the
 * content's Move to list below its content tab or, without one, at the top of its Panel's body, with
 * the first row that can be chosen highlighted. A chosen row moves the content, which then takes the
 * keyboard; Escape closes the menu and gives the content the keyboard back.
 */
export function ContentMoveMenu({
	at,
	contentId,
	panelId,
	view,
}: ContentMoveMenuProps): React.ReactNode {
	const groups = view.contentMoveGroups?.(panelId, contentId, 'menu') ?? [];
	return (
		<DropdownMenu
			open
			onOpenChange={(open, details) => {
				if (open) return;
				view.closeContentMoveMenu();
				if (details.reason === 'escape-key') view.requestTerminalFocus();
			}}
		>
			<DropdownMenuTrigger
				nativeButton={false}
				render={<span aria-hidden className={styles['anchor']} data-at={at} tabIndex={-1} />}
			/>
			<WorkbenchActionDropdownMenuContent
				align='start'
				entries={groups.map((group) => ({ ...group, kind: 'group' }))}
				finalFocus={false}
				highlightFirst
				side='bottom'
			/>
		</DropdownMenu>
	);
}
