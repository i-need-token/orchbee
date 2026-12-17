import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';

import type { PanelFileContent } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { usePanelTitleRoom } from './hooks/usePanelTitleRoom';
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
	/** How many buttons that place has room for; absent where it is the Panel's own title bar. */
	readonly titleActionsMost: number | undefined;
	/** The size of the controls there. */
	readonly titleActionsSize: 'icon-sm' | 'icon-xs';
	readonly view: WorkbenchPanelWorkspaceView;
	/** Whether the Panel is not in sight yet, so that another one that shows the file keeps its view. */
	readonly waits: boolean;
}

/**
 * The body of a Panel that shows a file content, which the content's view fills once the file views
 * have loaded.
 */
export function WorkbenchPanelFile({
	autoFocus,
	content,
	offerTitleMenu,
	panelId,
	titleActions,
	titleActionsMost,
	titleActionsSize,
	view,
	waits,
}: WorkbenchPanelFileProps): ReactNode {
	const { fileViews } = view;
	const focusContent = view.focusFileContent;
	const { contentId } = content;
	const bodyReference = useRef<HTMLDivElement>(null);
	const panelTitleRoom = usePanelTitleRoom(bodyReference);
	const most = titleActionsMost ?? panelTitleRoom;
	// A rename or Save As changes the content in place, and the row's room for buttons changes as it
	// narrows: neither moves the view.
	useLayoutEffect(() => {
		const body = bodyReference.current;
		return body === null ? undefined : fileViews?.stand(contentId, body, waits);
	}, [contentId, fileViews, waits]);
	useLayoutEffect(() => {
		const body = bodyReference.current;
		if (body === null) return undefined;
		return fileViews?.attach({
			body,
			content,
			offerTitleMenu,
			panelId,
			titleActions,
			titleActionsMost: most,
			titleActionsSize,
		});
	}, [content, fileViews, most, offerTitleMenu, panelId, titleActions, titleActionsSize]);
	useEffect(() => {
		const body = bodyReference.current;
		if (!autoFocus || body === null || focusContent === undefined) return;
		if (body.contains(body.ownerDocument.activeElement)) return;
		focusContent(contentId);
	}, [autoFocus, contentId, focusContent]);
	return <div className={styles['root']} data-slot='workbench-panel-file' ref={bodyReference} />;
}
