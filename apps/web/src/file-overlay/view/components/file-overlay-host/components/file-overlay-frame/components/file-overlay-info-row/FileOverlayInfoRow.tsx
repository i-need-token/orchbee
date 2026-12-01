import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { CODE_EDITOR_ACTION_IDS } from '../../../../../../../../code-editor';
import {
	useFileOverlayHostBlamedEditor,
	useFileOverlayHostCommands,
	useFileOverlayHostContents,
	useFileOverlayHostEditor,
	useFileOverlayHostRenderBlame,
	useFileOverlayHostTextEditor,
} from '../../../../contexts/file-overlay-host-store';
import {
	useFileOverlayInfoRowActions,
	type FileOverlayInfoRowActions,
} from './hooks/useFileOverlayInfoRowActions';
import type { FileOverlayInfoRowDocument } from './utils/changeEncoding';
import {
	FILE_OVERLAY_INFO_ROW_TITLES,
	type FileOverlayInfoRowCommand,
} from './utils/file-overlay-info-row-commands';
import { encodingText, indentationText, positionText } from './utils/file-overlay-info-row-text';
import styles from './FileOverlayInfoRow.module.css';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NOTHING = (): null => null;

interface FileOverlayInfoRowProps {
	/** Whether the overlay is open; picture-in-picture shows no info row. */
	readonly shown: boolean;
}

/**
 * The overlay's info row, under the content: what VS Code's status bar shows of the active text
 * editor, in its order: who last changed the line, the modes it is in, the cursor's position, the
 * indentation, the encoding, the line ending and the language. A mode's item ends the mode, and each
 * other of the editor's items runs the Action VS Code's runs, which asks in the window's quick input;
 * the row stays while no text shows, empty, so the content keeps its height from tab to tab.
 */
export function FileOverlayInfoRow({ shown }: FileOverlayInfoRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const host = useFileOverlayHostEditor();
	const commands = useFileOverlayHostCommands();
	const contents = useFileOverlayHostContents();
	const handle = useFileOverlayHostTextEditor();
	const blamed = useFileOverlayHostBlamedEditor();
	const renderBlame = useFileOverlayHostRenderBlame();
	const active = useSyncExternalStore(
		contents?.subscribe ?? NO_SUBSCRIPTION,
		contents?.getShown ?? NOTHING,
	);
	const textDocument = active?.hold.kind === 'text' ? active.hold.document : null;
	const state = useSyncExternalStore(
		textDocument?.subscribe ?? NO_SUBSCRIPTION,
		textDocument?.getState ?? NOTHING,
	);
	const status = useSyncExternalStore(
		handle?.subscribeStatus ?? NO_SUBSCRIPTION,
		handle?.status ?? NOTHING,
	);
	const document: FileOverlayInfoRowDocument | null =
		active === null || textDocument === null || state?.kind !== 'text'
			? null
			: {
					bom: state.content.bom,
					encoding: state.content.encoding,
					guessEncoding: (signal) => textDocument.guessEncoding(signal),
					reopenWithEncoding: (encoding) => textDocument.reopenWithEncoding(encoding, true),
					saveWithEncoding: async (encoding, bom) => {
						textDocument.changeEncoding(encoding, bom);
						// VS Code only notes it for a new file, which Save As then writes.
						if (!textDocument.untitled) await commands.saveTab(active.tabId);
					},
					unsaved: state.unsaved,
					untitled: textDocument.untitled,
					writable: textDocument.writable,
				};
	const actions = useFileOverlayInfoRowActions(host, {
		document,
		handle,
		path: active?.path ?? null,
		shown,
		status,
	});
	// The keys return to the editor, as the mode's item goes with the mode.
	const endColumnSelection = useMemoizedFn(() => {
		const { actionRuntime, actionScope, reportActionOutcome } = host;
		reportActionOutcome('button', () =>
			actionRuntime.execute(CODE_EDITOR_ACTION_IDS.toggleColumnSelection, undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
		handle?.focus();
	});
	const endTabFocus = useMemoizedFn(() => {
		handle?.run('editor.action.toggleTabFocusMode');
		handle?.focus();
	});
	return (
		<div className={styles['root']} data-slot='file-overlay-info-row' hidden={!shown}>
			{status === null ? null : (
				<>
					{/* Picture-in-picture shows no row, whose blame Git then need not read. */}
					{!shown || blamed === null ? null : renderBlame?.(blamed)}
					{status.columnSelection ? (
						<InfoRowButton
							name={intl.formatMessage(fileOverlayMessages.infoRowDisableColumnSelection)}
							value={intl.formatMessage(fileOverlayMessages.infoRowColumnSelection)}
							onPress={endColumnSelection}
						/>
					) : null}
					{status.tabMovesFocus ? (
						<InfoRowButton
							name={intl.formatMessage(fileOverlayMessages.infoRowDisableTabFocus)}
							value={intl.formatMessage(fileOverlayMessages.infoRowTabFocus)}
							onPress={endTabFocus}
						/>
					) : null}
					<InfoRowItem actions={actions} command='goToLine' value={positionText(intl, status)} />
					<InfoRowItem
						actions={actions}
						command='selectIndentation'
						value={indentationText(intl, status)}
					/>
					{document === null ? null : (
						<InfoRowItem
							actions={actions}
							command='changeEncoding'
							value={encodingText(intl, document.encoding, document.bom)}
						/>
					)}
					<InfoRowItem
						actions={actions}
						command='changeEndOfLine'
						value={status.lineEnding === 'crlf' ? 'CRLF' : 'LF'}
					/>
					<InfoRowItem actions={actions} command='changeLanguageMode' value={status.languageName} />
				</>
			)}
		</div>
	);
}

interface InfoRowItemProps {
	readonly actions: FileOverlayInfoRowActions;
	readonly command: FileOverlayInfoRowCommand;
	readonly value: string;
}

/** One item: its value, which runs its Action while the editor offers it. */
function InfoRowItem({ actions, command, value }: InfoRowItemProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (!actions.offered(command)) return <span className={styles['value']}>{value}</span>;
	return (
		<InfoRowButton
			name={intl.formatMessage(FILE_OVERLAY_INFO_ROW_TITLES[command])}
			value={value}
			onPress={() => actions.run(command)}
		/>
	);
}

interface InfoRowButtonProps {
	/** What a press does, which the tooltip says, as VS Code's status bar names what its item does. */
	readonly name: string;
	readonly onPress: () => void;
	readonly value: string;
}

function InfoRowButton({ name, onPress, value }: InfoRowButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={<Button className={styles['item']} size='xs' variant='ghost' onClick={onPress} />}
			>
				{value}
			</TooltipTrigger>
			<TooltipContent side='top'>{name}</TooltipContent>
		</Tooltip>
	);
}
