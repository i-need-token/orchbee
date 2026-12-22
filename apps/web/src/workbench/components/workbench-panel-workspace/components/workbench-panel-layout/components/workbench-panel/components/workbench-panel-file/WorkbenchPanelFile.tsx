import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

import type { PanelFileContent } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './WorkbenchPanelFile.module.css';

interface WorkbenchPanelFileProps {
	/**
	 * Whether the file takes the keys by itself, as the terminal its Panel showed would: while the
	 * Panel is the focused one and nothing else holds them, as when the content that held them closed.
	 */
	readonly autoFocus: boolean;
	readonly content: PanelFileContent;
	/** Takes the rows of the file's More Actions into the menu of the place its title actions are in. */
	readonly offerTitleMenu: ((rows: ReactNode) => void) | undefined;
	readonly panelId: string;
	/** The place for the file's own title actions; null while there is none. */
	readonly titleActions: HTMLElement | null;
	/** How many buttons that place has room for; absent, it has room for them all. */
	readonly titleActionsMost: number | undefined;
	/** The size of the controls there. */
	readonly titleActionsSize: 'icon-sm' | 'icon-xs';
	readonly view: WorkbenchPanelWorkspaceView;
}

/** The body of a Panel that shows a file content, which the file views fill once they have loaded. */
export function WorkbenchPanelFile({
	autoFocus,
	content,
	offerTitleMenu,
	panelId,
	titleActions,
	titleActionsMost,
	titleActionsSize,
	view,
}: WorkbenchPanelFileProps): ReactNode {
	const attach = view.attachFileContent;
	const focusContent = view.focusFileContent;
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	// The body is the views' while it shows this content, which a rename or Save As changes in place.
	useLayoutEffect(
		() =>
			element === null || attach === undefined
				? undefined
				: attach({
						content,
						element,
						offerTitleMenu,
						panelId,
						titleActions,
						titleActionsMost,
						titleActionsSize,
					}),
		[
			attach,
			content,
			element,
			offerTitleMenu,
			panelId,
			titleActions,
			titleActionsMost,
			titleActionsSize,
		],
	);
	useEffect(() => {
		if (!autoFocus || element === null || focusContent === undefined) return;
		if (element.contains(element.ownerDocument.activeElement)) return;
		focusContent(content.contentId);
	}, [autoFocus, content.contentId, element, focusContent]);
	return <div className={styles['root']} data-slot='workbench-panel-file' ref={setElement} />;
}
