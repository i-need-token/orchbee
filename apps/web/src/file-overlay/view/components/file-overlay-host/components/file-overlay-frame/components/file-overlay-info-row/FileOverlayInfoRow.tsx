import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import {
	CODE_EDITOR_ACTION_IDS,
	fileSizeText,
	imageZoomText,
	type ImagePreviewHandle,
} from '../../../../../../../../code-editor';
import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostBlamedEditor,
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
	useFileOverlayHostImage,
	useFileOverlayHostRenderBlame,
	useFileOverlayHostShownFile,
	useFileOverlayHostShownTab,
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
import {
	encodingText,
	indentationText,
	languageText,
	positionText,
} from './utils/file-overlay-info-row-text';
import styles from './FileOverlayInfoRow.module.css';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NOTHING = (): null => null;

interface FileOverlayInfoRowProps {
	/** Whether the row shows, as it does anywhere but in picture-in-picture. */
	readonly shown: boolean;
}

/**
 * The info row under a file's content, the overlay's or a Panel's view's: what VS Code's status bar
 * shows of the active text editor, here the active tab's or that view's own, in its order: who last
 * changed the line, the modes it is in, the cursor's position, the indentation, the encoding, the
 * line ending and the language. A mode's item ends the mode, and each other of the editor's items
 * runs the Action VS Code's runs, which asks in the window's quick input. An image preview's are
 * the image's scale and size and the file's. A file rendered as a page, a document or a video, and a
 * repository's graph, have nothing to say there and show no row; any other keeps it, empty until its
 * editor has loaded, so the content keeps its height meanwhile. Where it is too narrow for all of an editor's items, the
 * cursor's position and the language stay.
 */
export function FileOverlayInfoRow({ shown }: FileOverlayInfoRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const host = useFileOverlayHostEditor();
	const commands = useFileOverlayHostCommands();
	const handle = useFileOverlayHostTextEditor();
	const image = useFileOverlayHostImage();
	const blamed = useFileOverlayHostBlamedEditor();
	const renderBlame = useFileOverlayHostRenderBlame();
	const tab = useFileOverlayHostShownTab();
	const active = useFileOverlayHostShownFile();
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
		path: active?.path ?? blamed?.side.resource.path ?? null,
		shown,
		status,
	});
	const press = useMemoizedFn((actionId: string) => {
		const { actionRuntime, actionScope, reportActionOutcome } = host;
		reportActionOutcome('button', () =>
			actionRuntime.execute(actionId, undefined, { scope: actionScope, source: 'button' }),
		);
	});
	// The keys return to the editor, as the mode's item goes with the mode.
	const endColumnSelection = useMemoizedFn(() => {
		press(CODE_EDITOR_ACTION_IDS.toggleColumnSelection);
		handle?.focus();
	});
	const endTabFocus = useMemoizedFn(() => {
		handle?.run('editor.action.toggleTabFocusMode');
		handle?.focus();
	});
	const rendered =
		tab?.input.kind === 'git-graph' ||
		(active !== null && (active.hold.kind === 'media' || active.preview !== null));
	return (
		<div className={styles['root']} data-slot='file-overlay-info-row' hidden={!shown || rendered}>
			{status === null ? null : (
				<>
					{/* Picture-in-picture shows no row, whose blame Git then need not read. */}
					{!shown || blamed === null || tab === null ? null : renderBlame?.(blamed, tab)}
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
					<InfoRowItem
						actions={actions}
						command='changeLanguageMode'
						value={languageText(intl, status.languageId, status.languageName)}
					/>
				</>
			)}
			{image === null ? null : (
				<InfoRowImage
					image={image}
					onSelectZoomLevel={() => press(FILE_OVERLAY_IMAGE_ACTION_IDS.selectZoomLevel)}
				/>
			)}
		</div>
	);
}

interface InfoRowImageProps {
	readonly image: ImagePreviewHandle;
	readonly onSelectZoomLevel: () => void;
}

/** VS Code's items of an image preview: the scale and size of its image, and the file's size. */
function InfoRowImage({ image, onSelectZoomLevel }: InfoRowImageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const status = useSyncExternalStore(image.subscribeStatus, image.status);
	return (
		<>
			{status.image === null ? null : (
				<>
					<InfoRowButton
						name={intl.formatMessage(codeEditorMessages.imageSelectZoomLevel)}
						value={imageZoomText(intl, status.image.scale)}
						onPress={onSelectZoomLevel}
					/>
					<span className={styles['value']}>
						{intl.formatMessage(codeEditorMessages.imageSize, {
							height: String(status.image.height),
							width: String(status.image.width),
						})}
					</span>
				</>
			)}
			{status.size === null ? null : (
				<span className={styles['value']}>{fileSizeText(intl, status.size)}</span>
			)}
		</>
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
	if (!actions.offered(command)) {
		return (
			<span className={styles['value']} data-command={command}>
				{value}
			</span>
		);
	}
	return (
		<InfoRowButton
			command={command}
			name={intl.formatMessage(FILE_OVERLAY_INFO_ROW_TITLES[command])}
			value={value}
			onPress={() => actions.run(command)}
		/>
	);
}

interface InfoRowButtonProps {
	/** Which of the editor's items it is, by which a narrow row leaves it out. */
	readonly command?: FileOverlayInfoRowCommand | undefined;
	/** What a press does, which the tooltip says, as VS Code's status bar names what its item does. */
	readonly name: string;
	readonly onPress: () => void;
	readonly value: string;
}

function InfoRowButton({ command, name, onPress, value }: InfoRowButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						className={styles['item']}
						data-command={command}
						size='xs'
						variant='ghost'
						onClick={onPress}
					/>
				}
			>
				{value}
			</TooltipTrigger>
			<TooltipContent side='top'>{name}</TooltipContent>
		</Tooltip>
	);
}
