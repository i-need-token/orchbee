import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { CodeEditorTextHandle } from '../../../../../../../../../code-editor';
import type { FileOverlayEditorHost } from '../../../../../../../file-overlay-contract';
import { FILE_OVERLAY_ENCODINGS } from './file-overlay-encodings';

/** What VS Code names UTF-8 with a byte order mark, which it only saves in. */
const UTF8_BOM = 'utf8bom';

/** The active file's text as the overlay holds it, with its encoding and what changes that. */
export interface FileOverlayInfoRowDocument {
	readonly bom: boolean;
	readonly encoding: string;
	/** Whether the text holds unsaved edits, which reopening drops. */
	readonly unsaved: boolean;
	/** Whether no file holds the text until Save As writes one, so none can be read again. */
	readonly untitled: boolean;
	/** Whether the file saves; one that does not only reopens. */
	readonly writable: boolean;
	/** The encoding the file's content suggests; null when it suggests none. */
	guessEncoding(signal: AbortSignal): Promise<string | null>;
	/** Reads the file again in `encoding`, dropping any unsaved edits. */
	reopenWithEncoding(encoding: string): void;
	/** Saves the text in `encoding`, with a byte order mark where `bom` says, as later saves do. */
	saveWithEncoding(encoding: string, bom: boolean): Promise<void>;
}

interface EncodingRequest {
	readonly context: ActionExecutionContext;
	readonly document: FileOverlayInfoRowDocument;
	readonly handle: CodeEditorTextHandle;
	readonly intl: IntlShape;
	readonly quickInput: FileOverlayEditorHost['quickInput'];
	/** The picks' accessible name. */
	readonly title: string;
}

/**
 * VS Code's Change File Encoding: asks whether the file reopens or saves in another encoding, where
 * both can be, then which, with the one its content suggests first.
 */
export async function changeEncoding(request: EncodingRequest): Promise<ActionResult<void>> {
	const { context, document, handle, intl, quickInput, title } = request;
	const action = await encodingAction(request);
	if (action === null) return { kind: 'cancelled' };
	const guessed = document.untitled ? null : await document.guessEncoding(context.signal);
	const saved = document.bom && document.encoding === 'utf8' ? UTF8_BOM : document.encoding;
	const outcome = await quickInput.pick({
		activation: { id: action === 'save' ? saved : document.encoding },
		entries: encodingEntries(intl, action, guessed),
		placeholder: intl.formatMessage(fileOverlayMessages.infoRowEncodingPlaceholder, { action }),
		signal: context.signal,
		title,
	});
	if (outcome.kind === 'cancelled') return { kind: 'cancelled' };
	const encoding = outcome.value;
	if (action === 'save') {
		handle.focus();
		context.markCommitted();
		// As VS Code, UTF-16 always starts with a byte order mark, and no other encoding does.
		if (encoding === UTF8_BOM) await document.saveWithEncoding('utf8', true);
		else await document.saveWithEncoding(encoding, encoding.startsWith('utf16'));
		return { kind: 'completed' };
	}
	if (encoding === document.encoding) {
		handle.focus();
		return { kind: 'unchanged' };
	}
	// VS Code asks before reopening drops unsaved edits.
	if (document.unsaved) {
		const { infoRowDiscardAndReopen, infoRowDiscardAndReopenDetail } = fileOverlayMessages;
		const confirmed = await quickInput.pick({
			entries: [
				{
					description: intl.formatMessage(infoRowDiscardAndReopenDetail),
					id: 'discard',
					kind: 'item' as const,
					label: intl.formatMessage(infoRowDiscardAndReopen),
					value: true,
				},
			],
			placeholder: intl.formatMessage(fileOverlayMessages.infoRowDiscardAndReopenQuestion),
			signal: context.signal,
			title,
		});
		if (confirmed.kind === 'cancelled') return { kind: 'cancelled' };
	}
	handle.focus();
	context.markCommitted();
	document.reopenWithEncoding(encoding);
	return { kind: 'completed' };
}

/** What a person does with another encoding; null once they choose neither. */
async function encodingAction({
	context,
	document,
	intl,
	quickInput,
	title,
}: EncodingRequest): Promise<'reopen' | 'save' | null> {
	if (document.untitled) return 'save';
	if (!document.writable) return 'reopen';
	const outcome = await quickInput.pick<'reopen' | 'save'>({
		entries: [
			{
				id: 'reopen',
				kind: 'item',
				label: intl.formatMessage(fileOverlayMessages.infoRowReopenWithEncoding),
				value: 'reopen',
			},
			{
				id: 'save',
				kind: 'item',
				label: intl.formatMessage(fileOverlayMessages.infoRowSaveWithEncoding),
				value: 'save',
			},
		],
		placeholder: intl.formatMessage(fileOverlayMessages.infoRowSelectAction),
		signal: context.signal,
		title,
	});
	return outcome.kind === 'accepted' ? outcome.value : null;
}

function encodingEntries(intl: IntlShape, action: 'reopen' | 'save', guessed: string | null) {
	const item = (id: string, label: string, description: string) => ({
		description,
		id,
		kind: 'item' as const,
		label,
		value: id,
	});
	const entries = Array.from(FILE_OVERLAY_ENCODINGS, ([id, label]) => item(id, label, id));
	if (action === 'save') {
		const label = intl.formatMessage(fileOverlayMessages.infoRowUtf8Bom);
		entries.splice(1, 0, item(UTF8_BOM, label, UTF8_BOM));
	}
	// As VS Code, a guess that names the default, UTF-8, says nothing worth listing first.
	const label = guessed === null ? undefined : FILE_OVERLAY_ENCODINGS.get(guessed);
	if (guessed === null || guessed === 'utf8' || label === undefined) return entries;
	return [
		item(guessed, label, intl.formatMessage(fileOverlayMessages.infoRowGuessedEncoding)),
		{ kind: 'separator' as const },
		...entries.filter(({ id }) => id !== guessed),
	];
}
