import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode, Ref } from 'react';

import { fileTabName } from '../../../../../../../fileTabName';
import { fileTabPath, splitFileTabPath } from '../../../../../../../model';
import {
	FileOverlayHostContentAlone,
	FileOverlayHostView,
	useFileOverlayHostRowView,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { fileTabDomId } from '../../utils/fileTabDomId';
import { FileBreadcrumbs } from '../file-breadcrumbs/FileBreadcrumbs';
import { FileOverlayInfoRow } from '../file-overlay-info-row/FileOverlayInfoRow';
import { FileTabContent } from '../file-tab-content/FileTabContent';
import styles from './FileOverlayFrameBody.module.css';

interface FileOverlayFrameBodyProps {
	/**
	 * Receives the content's element, which hears the wheel turned over picture-in-picture and is
	 * what a picture of the content shows.
	 */
	readonly contentReference?: Ref<HTMLDivElement> | undefined;
	/** Whether the keys and the pointer leave the content alone, as beneath picture-in-picture's shield. */
	readonly inert: boolean;
	/**
	 * How picture-in-picture shows the content: `alone`, laid out anew at its own size without the
	 * breadcrumbs and the info row, or as a `picture` of what the open window shows, where everything
	 * keeps its size and its place and the window cuts the picture to the content. Null while it does
	 * not show it.
	 */
	readonly pip: 'alone' | 'picture' | null;
	/**
	 * The ids by which the overlay's own row and the content name each other: the prefix of its tabs'
	 * and the content's. Absent where the row of the Workspace's floating window has the tabs.
	 */
	readonly tabRow?: { readonly idPrefix: string; readonly panelId: string } | undefined;
}

/**
 * What the overlay shows below its row of tabs: breadcrumbs with the path of the active tab's file,
 * the content, which the tabs control as their tab panel, and the info row with what VS Code's status
 * bar shows of the active text editor. Picture-in-picture shows the content alone: laid out anew
 * without the two rows, or with them left where they are, outside the picture.
 */
export function FileOverlayFrameBody({
	contentReference,
	inert,
	pip,
	tabRow,
}: FileOverlayFrameBodyProps): ReactNode {
	const intl = useOrchbeeIntl();
	const activeIndex = useFileOverlayHostStore((state) =>
		state.tabs.tabs.findIndex((tab) => tab.id === state.tabs.activeId),
	);
	const active = useFileOverlayHostStore((state) => state.tabs.tabs[activeIndex]);
	// Beside Panels, the content is of the row's own tab, which acts once the keys come into it.
	const row = useFileOverlayHostRowView();
	return (
		<>
			<FileBreadcrumbs shown={pip !== 'alone'} />
			<div
				aria-label={
					tabRow !== undefined || active === undefined
						? undefined
						: fileTabName(active, splitFileTabPath(fileTabPath(active.input)).name, intl)
				}
				aria-labelledby={
					tabRow === undefined || active === undefined
						? undefined
						: fileTabDomId(tabRow.idPrefix, activeIndex)
				}
				className={styles['content']}
				data-pip={pip ?? undefined}
				data-slot='file-overlay-content'
				id={tabRow?.panelId}
				inert={inert}
				ref={contentReference}
				role='tabpanel'
			>
				<FileOverlayHostContentAlone alone={pip === 'alone'}>
					{row === null ? (
						<FileTabContent />
					) : (
						<FileOverlayHostView active={row.acting} row>
							<FileTabContent shownTab={row.tabId ?? undefined} />
						</FileOverlayHostView>
					)}
				</FileOverlayHostContentAlone>
			</div>
			<FileOverlayInfoRow shown={pip !== 'alone'} />
		</>
	);
}
