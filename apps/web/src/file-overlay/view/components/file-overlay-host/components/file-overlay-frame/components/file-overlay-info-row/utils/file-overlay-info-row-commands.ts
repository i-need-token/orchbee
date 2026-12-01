import type { ActionMessageDescriptor, ActionSignature } from '@orchbee/actions';
import { fileOverlayMessages } from '@orchbee/i18n';

import {
	FILE_OVERLAY_ACTION_IDS,
	type FileOverlayGoToLineInput,
} from '../../../../../../../../file-overlay-actions';

/** VS Code's commands behind its status bar's editor items, as the info row's Actions. */
export const FILE_OVERLAY_INFO_ROW_ACTION_IDS = {
	changeEncoding: 'code-editor.encoding.change',
	changeEndOfLine: 'code-editor.end-of-line.change',
	changeLanguageMode: FILE_OVERLAY_ACTION_IDS.changeLanguageMode,
	goToLine: FILE_OVERLAY_ACTION_IDS.goToLine,
	selectIndentation: 'code-editor.indentation.change',
} as const;

export interface FileOverlayInfoRowActionCatalog {
	readonly [FILE_OVERLAY_INFO_ROW_ACTION_IDS.changeEncoding]: ActionSignature<void>;
	readonly [FILE_OVERLAY_INFO_ROW_ACTION_IDS.changeEndOfLine]: ActionSignature<void>;
	readonly [FILE_OVERLAY_INFO_ROW_ACTION_IDS.changeLanguageMode]: ActionSignature<void>;
	readonly [FILE_OVERLAY_INFO_ROW_ACTION_IDS.goToLine]: ActionSignature<
		FileOverlayGoToLineInput | undefined
	>;
	readonly [FILE_OVERLAY_INFO_ROW_ACTION_IDS.selectIndentation]: ActionSignature<void>;
}

/** One of the info row's items, by the Action it runs. */
export type FileOverlayInfoRowCommand = keyof typeof FILE_OVERLAY_INFO_ROW_ACTION_IDS;

/** Each Action's name, which its item's tooltip shows as well. */
export const FILE_OVERLAY_INFO_ROW_TITLES = {
	changeEncoding: fileOverlayMessages.changeEncoding,
	changeEndOfLine: fileOverlayMessages.changeEndOfLine,
	changeLanguageMode: fileOverlayMessages.changeLanguageMode,
	goToLine: fileOverlayMessages.goToLine,
	selectIndentation: fileOverlayMessages.selectIndentation,
} satisfies Readonly<Record<FileOverlayInfoRowCommand, ActionMessageDescriptor>>;
