import { useEffect, useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { FileOverlayPanelView as PanelFileView } from '../../../../file-overlay-contract';
import {
	useFileOverlayHostContents,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';
import { FileOverlayPanelView } from './components/file-overlay-panel-view/FileOverlayPanelView';

const NOTHING_VISIBLE: ReadonlySet<string> = new Set();

/**
 * The view of each Panel of the shown Workspace that shows a file content, drawn into the Panel,
 * with the documents of every tab they show held, and those of the overlay's own row's tab.
 */
export function FileOverlayPanelViews({
	rowTabId,
	views,
}: {
	/** The tab the overlay's own row shows, whose documents stay held beside the Panels'; null without one. */
	readonly rowTabId: string | null;
	readonly views: readonly PanelFileView[];
}): ReactNode {
	const contents = useFileOverlayHostContents();
	const activeId = useFileOverlayHostStore((state) => state.tabs.activeId);
	const visible = useMemo(
		() =>
			new Set([
				...views.flatMap(({ tabId }) => (tabId === null ? [] : [tabId])),
				...(rowTabId === null ? [] : [rowTabId]),
			]),
		[rowTabId, views],
	);
	useEffect(() => {
		contents?.showVisible(visible);
	}, [contents, visible]);
	useEffect(() => () => contents?.showVisible(NOTHING_VISIBLE), [contents]);
	return views.map((view) =>
		createPortal(
			<FileOverlayPanelView active={view.tabId !== null && view.tabId === activeId} view={view} />,
			view.element,
			view.contentId,
		),
	);
}
