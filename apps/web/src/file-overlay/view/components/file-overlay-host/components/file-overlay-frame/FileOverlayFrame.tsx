import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, useRef, useState, type ReactNode } from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../workbench-keyboard-scopes';
import type {
	FileOverlayBox,
	FileOverlayPipPosition,
	FileOverlayPipSize,
	FileOverlayRegions,
} from '../../../../../model';
import {
	FileOverlayHostView,
	useFileOverlayHostDispatch,
	useFileOverlayHostRowView,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';
import type { FileOverlayFrameDrop } from '../../../../file-overlay-contract';
import { FileBreadcrumbs } from './components/file-breadcrumbs/FileBreadcrumbs';
import { FileOverlayInfoRow } from './components/file-overlay-info-row/FileOverlayInfoRow';
import { FileOverlayPip } from './components/file-overlay-pip/FileOverlayPip';
import { FileOverlayPipEdges } from './components/file-overlay-pip-edges/FileOverlayPipEdges';
import { FileOverlayTitleActions } from './components/file-overlay-title-actions/FileOverlayTitleActions';
import { FileTabContent } from './components/file-tab-content/FileTabContent';
import { FileTabRow } from './components/file-tab-row/FileTabRow';
import { FileOverlayFrameStoreProvider } from './contexts/file-overlay-frame-store';
import { useFileOverlayCompactEditors } from './hooks/useFileOverlayCompactEditors';
import { useFileOverlayEscape } from './hooks/useFileOverlayEscape';
import { useFileOverlayFocusReturn } from './hooks/useFileOverlayFocusReturn';
import { useFileOverlayFrameDrop } from './hooks/useFileOverlayFrameDrop';
import { fileTabDomId } from './utils/fileTabDomId';
import styles from './FileOverlayFrame.module.css';

/** Focus anywhere in the frame reaches the overlay's keys, then the File Bar's. */
const FILE_OVERLAY_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'file-overlay' };

/** Where the layer places picture-in-picture, and where a drag may take it. */
interface FileOverlayPipPlacement {
	/** Where picture-in-picture shows. */
	readonly box: FileOverlayBox;
	/** Keeps where a drag left picture-in-picture. */
	readonly move: (position: FileOverlayPipPosition) => void;
	/** What the overlay lies over, which bounds a drag. */
	readonly regions: FileOverlayRegions;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resize: (position: FileOverlayPipPosition, size: FileOverlayPipSize) => void;
}

interface FileOverlayFrameProps {
	/** Takes the files dropped on the frame. */
	readonly drop: FileOverlayFrameDrop | null;
	/** Where picture-in-picture shows while the overlay is shrunk to it; null while it is open. */
	readonly pip: FileOverlayPipPlacement | null;
}

/**
 * The overlay's frame: a region landmark, never a dialog, since the rest of the window stays
 * operable. Its row holds the file tabs, then the active tab's title actions, and ends with the
 * overlay's own Expand, or Restore while the tier is full, and Close; the tabs control the content
 * below as its tab panel, breadcrumbs between them show the path of the active tab's file, and the
 * info row under the content shows what VS Code's status bar shows of the active text editor.
 * Picture-in-picture is the same frame at its own box, so the content stays mounted: the rows hide,
 * and the content shows below picture-in-picture's title and beneath its click shield, out of reach
 * of the keys, with the editors compact. Esc that nothing inside took shrinks the open overlay. Files
 * dragged over the frame light it up as they light up VS Code's editor area, and drop on it whole,
 * since the overlay has one group; over the row of tabs, a line shows between which two they would
 * open instead.
 */
export function FileOverlayFrame({ drop, pip }: FileOverlayFrameProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = useRef<HTMLElement | null>(null);
	const [root, setRoot] = useState<HTMLElement | null>(null);
	const attachRoot = useMemoizedFn((element: HTMLElement | null) => {
		rootReference.current = element;
		setRoot(element);
	});
	const { edge, lit } = useFileOverlayFrameDrop(drop, root);
	const contentReference = useRef<HTMLDivElement>(null);
	const idPrefix = useId();
	const panelId = `${idPrefix}-panel`;
	useWorkbenchKeyboardScope(rootReference, FILE_OVERLAY_KEYBOARD_SCOPE);
	useFileOverlayFocusReturn(rootReference);
	const escape = useFileOverlayEscape(pip !== null);
	useFileOverlayCompactEditors(pip !== null, contentReference);
	const activeIndex = useFileOverlayHostStore((state) =>
		state.tabs.tabs.findIndex((tab) => tab.id === state.tabs.activeId),
	);
	// Beside Panels, the frame shows its own row's tab, which acts once the keys come into the frame.
	const row = useFileOverlayHostRowView();
	const dispatch = useFileOverlayHostDispatch();
	const takeAction = useMemoizedFn(() => {
		if (row === null || row.acting || row.tabId === null || pip !== null) return;
		dispatch({ id: row.tabId, type: 'tab-activated' });
	});
	return (
		<>
			<section
				aria-label={intl.formatMessage(fileOverlayMessages.label)}
				className={styles['root']}
				data-drop-target={lit || undefined}
				data-pip={pip === null ? undefined : ''}
				data-slot='file-overlay-frame'
				ref={attachRoot}
				// A press where nothing takes focus keeps it in the open overlay rather than letting the
				// covered terminal take it; picture-in-picture's controls take their own.
				tabIndex={pip === null ? -1 : undefined}
				onFocus={takeAction}
				onKeyDown={escape}
			>
				<FileOverlayFrameStoreProvider>
					<div className={styles['row']} data-slot='file-overlay-row' hidden={pip !== null}>
						<FileTabRow
							dropEdge={edge}
							idPrefix={idPrefix}
							panelId={panelId}
							shown={pip === null}
						/>
						<FileOverlayTitleActions />
					</div>
					<FileBreadcrumbs shown={pip === null} />
					<div
						aria-labelledby={activeIndex < 0 ? undefined : fileTabDomId(idPrefix, activeIndex)}
						className={styles['content']}
						data-slot='file-overlay-content'
						id={panelId}
						inert={pip !== null}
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
					<FileOverlayInfoRow shown={pip === null} />
				</FileOverlayFrameStoreProvider>
				{pip === null ? null : (
					<FileOverlayPip
						box={pip.box}
						contentReference={contentReference}
						frameReference={rootReference}
						move={pip.move}
						regions={pip.regions}
					/>
				)}
			</section>
			{/* Its sides and corners lie over its border, which the frame would clip. */}
			{pip === null ? null : (
				<FileOverlayPipEdges
					box={pip.box}
					frameReference={rootReference}
					regions={pip.regions}
					resize={pip.resize}
				/>
			)}
		</>
	);
}
