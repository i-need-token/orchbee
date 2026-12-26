import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';

import {
	FloatingFrame,
	FloatingFrameTitleActions,
	type FloatingFrameClose,
} from '../../../../../../floating-frame';
import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../workbench-keyboard-scopes';
import type {
	FileOverlayFrameDrop,
	FileOverlayFrameLayout,
} from '../../../../file-overlay-contract';
import {
	useFileOverlayHostAskRow,
	useFileOverlayHostCommands,
	useFileOverlayHostDispatch,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostFocusTerminal,
	useFileOverlayHostReturnFocus,
	useFileOverlayHostShortcutLabels,
	useFileOverlayHostStore,
	useFileOverlayHostWorkspaceId,
} from '../../contexts/file-overlay-host-store';
import { FileOverlayFrameBody } from './components/file-overlay-frame-body/FileOverlayFrameBody';
import { FileOverlayPipTitle } from './components/file-overlay-pip-title/FileOverlayPipTitle';
import { FileTabRow } from './components/file-tab-row/FileTabRow';
import { FileTabTitleActions } from './components/file-tab-title-actions/FileTabTitleActions';
import { FileOverlayFrameStoreProvider } from './contexts/file-overlay-frame-store';
import { useFileOverlayFrameDrop } from './hooks/useFileOverlayFrameDrop';
import styles from './FileOverlayFrame.module.css';

/** Focus anywhere in the frame reaches the overlay's keys, then the File Bar's. */
const FILE_OVERLAY_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'file-overlay' };

interface FileOverlayFrameProps {
	/** Takes the files dropped on the frame. */
	readonly drop: FileOverlayFrameDrop | null;
	readonly layout: FileOverlayFrameLayout;
}

/**
 * The overlay's floating frame over the terminal area. Its row holds the file tabs, then the active
 * tab's title actions and the frame's own, whose Close closes every tab; below it is the active tab's
 * content. Files dragged over the frame light it up as they light up VS Code's editor area, and drop
 * on it whole, since the overlay has one group; over the row of tabs, a line shows between which two
 * they would open instead.
 */
export function FileOverlayFrame({ drop, layout }: FileOverlayFrameProps): ReactNode {
	const intl = useOrchbeeIntl();
	const askRow = useFileOverlayHostAskRow();
	const commands = useFileOverlayHostCommands();
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const focusTerminal = useFileOverlayHostFocusTerminal();
	const returnFocus = useFileOverlayHostReturnFocus();
	const shortcutLabels = useFileOverlayHostShortcutLabels();
	const mode = useFileOverlayHostStore((state) => state.mode);
	const workspaceId = useFileOverlayHostWorkspaceId();
	const frameReference = useRef<HTMLElement | null>(null);
	const [frame, setFrame] = useState<HTMLElement | null>(null);
	const attachFrame = useMemoizedFn((element: HTMLElement | null) => {
		frameReference.current = element;
		setFrame(element);
	});
	useWorkbenchKeyboardScope(frameReference, FILE_OVERLAY_KEYBOARD_SCOPE);
	const { edge, lit } = useFileOverlayFrameDrop(drop, frame);
	const contentReference = useRef<HTMLDivElement>(null);
	const idPrefix = useId();
	const panelId = `${idPrefix}-panel`;
	const close = useMemo(
		(): FloatingFrameClose => ({
			label: intl.formatMessage(fileOverlayMessages.closeOverlay),
			run: commands.closeOverlay,
			shortcut: shortcutLabels.closeOverlay,
		}),
		[commands, intl, shortcutLabels],
	);
	const shrink = useMemoizedFn(() => dispatch({ type: 'dismissed' }));
	const pip = mode.kind === 'pip';
	return (
		<FloatingFrame
			close={close}
			contentReference={contentReference}
			dispatch={dispatch}
			dropLit={lit}
			focusContent={askRow}
			focusRequest={focusRequest}
			focusTerminal={focusTerminal}
			frameId={workspaceId}
			label={intl.formatMessage(fileOverlayMessages.label)}
			mode={mode}
			movePip={layout.movePip}
			onFrame={attachFrame}
			inactive={layout.inactive}
			keepOpen={layout.keepOpen}
			openBox={layout.openBox}
			pipPosition={layout.pipPosition}
			pipSize={layout.pipSize}
			pipTitle={<FileOverlayPipTitle />}
			regions={layout.regions}
			resizePip={layout.resizePip}
			restoreLabel={intl.formatMessage(fileOverlayMessages.restorePip)}
			returnFocus={returnFocus}
			underFileBar={layout.underFileBar}
		>
			<FileOverlayFrameStoreProvider>
				<div
					className={styles['row']}
					data-floating-frame-handle=''
					data-slot='file-overlay-row'
					hidden={pip}
				>
					<FileTabRow dropEdge={edge} idPrefix={idPrefix} panelId={panelId} shown={!pip} />
					<FloatingFrameTitleActions
						close={close}
						full={mode.tier === 'full'}
						onShrink={shrink}
						onToggleFull={commands.toggleFull}
						toggleFullShortcut={shortcutLabels.toggleFull}
					>
						<FileTabTitleActions rowGroups size='icon-sm' />
					</FloatingFrameTitleActions>
				</div>
				<div className={styles['body']} data-pip={pip ? '' : undefined}>
					<FileOverlayFrameBody
						contentReference={contentReference}
						inert={pip}
						pip={pip ? 'alone' : null}
						tabRow={{ idPrefix, panelId }}
					/>
				</div>
			</FileOverlayFrameStoreProvider>
		</FloatingFrame>
	);
}
