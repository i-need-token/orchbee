import type { ReactNode, Ref } from 'react';

import {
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
	/** Receives the content's element, which hears the wheel turned over picture-in-picture. */
	readonly contentReference?: Ref<HTMLDivElement> | undefined;
	/** The prefix of the tabs' element ids, by which the content names the active tab. */
	readonly idPrefix: string;
	/** Whether the keys and the pointer leave the content alone, as beneath picture-in-picture's shield. */
	readonly inert: boolean;
	/** The content's element id, which the active tab controls. */
	readonly panelId: string;
	/** Whether picture-in-picture shows the content. */
	readonly pip: boolean;
}

/**
 * What the overlay shows below its row of tabs: breadcrumbs with the path of the active tab's file,
 * the content, which the tabs control as their tab panel, and the info row with what VS Code's status
 * bar shows of the active text editor. Picture-in-picture shows the content alone.
 */
export function FileOverlayFrameBody({
	contentReference,
	idPrefix,
	inert,
	panelId,
	pip,
}: FileOverlayFrameBodyProps): ReactNode {
	const activeIndex = useFileOverlayHostStore((state) =>
		state.tabs.tabs.findIndex((tab) => tab.id === state.tabs.activeId),
	);
	// Beside Panels, the content is of the row's own tab, which acts once the keys come into it.
	const row = useFileOverlayHostRowView();
	return (
		<>
			<FileBreadcrumbs shown={!pip} />
			<div
				aria-labelledby={activeIndex < 0 ? undefined : fileTabDomId(idPrefix, activeIndex)}
				className={styles['content']}
				data-pip={pip ? '' : undefined}
				data-slot='file-overlay-content'
				id={panelId}
				inert={inert}
				ref={contentReference}
				role='tabpanel'
			>
				{row === null ? (
					<FileTabContent />
				) : (
					<FileOverlayHostView active={row.acting} row>
						<FileTabContent shownTab={row.tabId ?? undefined} />
					</FileOverlayHostView>
				)}
			</div>
			<FileOverlayInfoRow shown={!pip} />
		</>
	);
}
