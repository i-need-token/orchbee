import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { FileOverlayPanelView } from '../../../../file-overlay-contract';
import {
	FileOverlayHostView,
	useFileOverlayHostContents,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';
import { FileTabContent } from '../file-overlay-frame/components/file-tab-content/FileTabContent';
import { FileTabHeldElsewhereContext } from '../file-overlay-frame/components/file-tab-content/contexts/file-tab-held-elsewhere';
import styles from './FileOverlayPanelViews.module.css';

const NOTHING_VISIBLE: ReadonlySet<string> = new Set();

/**
 * The view of each Panel of the shown Workspace that shows a file content, drawn into the Panel: the
 * content of its tab as the overlay's frame draws the active tab's, with the editor that tab chose.
 * The view of the active tab acts for it, taking the keys the Workbench asks for; a content this
 * Client cannot read shows its title.
 */
export function FileOverlayPanelViews({
	views,
}: {
	readonly views: readonly FileOverlayPanelView[];
}): ReactNode {
	const intl = useOrchbeeIntl();
	const contents = useFileOverlayHostContents();
	const activeId = useFileOverlayHostStore((state) => state.tabs.activeId);
	const visible = useMemo(
		() => new Set(views.flatMap(({ tabId }) => (tabId === null ? [] : [tabId]))),
		[views],
	);
	useEffect(() => {
		contents?.showVisible(visible);
	}, [contents, visible]);
	useEffect(() => () => contents?.showVisible(NOTHING_VISIBLE), [contents]);
	return views.map(({ contentId, element, heldElsewhere, label, tabId }) =>
		createPortal(
			<div className={styles['root']} data-slot='file-overlay-panel-view'>
				{tabId === null ? (
					<p className={styles['unreadable']}>
						{intl.formatMessage(fileOverlayMessages.panelViewUnreadable, { name: label })}
					</p>
				) : (
					<>
						{heldElsewhere ? (
							<p className={styles['heldElsewhere']} role='status'>
								{intl.formatMessage(fileOverlayMessages.panelViewHeldElsewhere)}
							</p>
						) : null}
						<FileTabHeldElsewhereContext.Provider value={heldElsewhere}>
							<FileOverlayHostView active={tabId === activeId}>
								<FileTabContent shownTab={tabId} />
							</FileOverlayHostView>
						</FileTabHeldElsewhereContext.Provider>
					</>
				)}
			</div>,
			element,
			contentId,
		),
	);
}
