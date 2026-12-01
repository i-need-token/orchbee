import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionInvocationSource,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	codeEditorMessages,
	fileOverlayMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import { useEffect, useMemo } from 'react';

import type {
	CodeEditorLanguageMode,
	CodeEditorTextHandle,
	CodeEditorTextStatus,
} from '../../../../../../../../../code-editor';
import { fileOverlayGoToLineInput } from '../../../../../../../../file-overlay-actions';
import type { FileOverlayEditorHost } from '../../../../../../../file-overlay-contract';
import { changeEncoding, type FileOverlayInfoRowDocument } from '../utils/changeEncoding';
import { changeIndentation } from '../utils/changeIndentation';
import {
	FILE_OVERLAY_INFO_ROW_ACTION_IDS,
	FILE_OVERLAY_INFO_ROW_TITLES,
	type FileOverlayInfoRowActionCatalog,
	type FileOverlayInfoRowCommand,
} from '../utils/file-overlay-info-row-commands';
import { goToLinePrompt } from '../utils/file-overlay-info-row-text';

const COMMANDS: readonly Exclude<FileOverlayInfoRowCommand, 'goToLine'>[] = [
	'changeEncoding',
	'changeEndOfLine',
	'changeLanguageMode',
	'selectIndentation',
];

const CATEGORY = { id: 'code-editor', title: codeEditorMessages.actionCategory };
const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'code-editor.info-row',
	mode: 'foreground',
} as const;
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** The active file as the info row shows it, which its Actions act on. */
interface FileOverlayInfoRowTarget {
	/** The active file's text while it shows. */
	readonly document: FileOverlayInfoRowDocument | null;
	readonly handle: CodeEditorTextHandle | null;
	/** The path of the file the editor shows, which Auto Detect reads the language from. */
	readonly path: string | null;
	/** Whether the overlay is open, rather than shrunk to picture-in-picture. */
	readonly shown: boolean;
	readonly status: CodeEditorTextStatus | null;
}

/** Whether the info row offers `command` for the file `target` names, to a person at `source`. */
function availabilityOf(
	command: FileOverlayInfoRowCommand,
	source: ActionInvocationSource,
	{ document, handle, shown, status }: FileOverlayInfoRowTarget,
): ActionAvailability {
	if (!shown || handle === null || status === null) return HIDDEN;
	switch (command) {
		case 'changeEndOfLine':
		case 'changeLanguageMode':
		case 'goToLine':
			return ENABLED;
		case 'changeEncoding':
			return document === null ? HIDDEN : ENABLED;
		case 'selectIndentation':
			// VS Code runs it from the status bar only, never from the Command Palette.
			return source === 'command-surface' ? HIDDEN : ENABLED;
	}
}

/** What the info row's items run, and which of them the row offers now. */
export interface FileOverlayInfoRowActions {
	readonly offered: (command: FileOverlayInfoRowCommand) => boolean;
	readonly run: (command: FileOverlayInfoRowCommand) => void;
}

/**
 * The language pick, as VS Code's Change Language Mode lists it: Auto Detect while the file has
 * text, then every language by name with its identity, the file's own marked as configured.
 */
function languageEntries(intl: IntlShape, mode: CodeEditorLanguageMode) {
	const current = mode.languages.find((language) => language.id === mode.languageId)?.name;
	const autoDetect = {
		id: 'auto-detect',
		kind: 'item' as const,
		label: intl.formatMessage(fileOverlayMessages.infoRowAutoDetect),
		value: null,
	};
	return [
		...(mode.detectable ? [autoDetect] : []),
		{ kind: 'separator' as const, label: intl.formatMessage(fileOverlayMessages.infoRowLanguages) },
		...mode.languages.map(({ extensions, id, name }) => {
			// VS Code's icon for a language is the one a file of its first extension shows.
			const sample = extensions[0] === undefined ? '' : `file${extensions[0]}`;
			return {
				description: intl.formatMessage(fileOverlayMessages.infoRowLanguageDescription, {
					configured: name === current ? 'true' : 'false',
					id,
				}),
				icon: { kind: 'file' as const, name: sample, path: sample },
				id: `language:${id}`,
				kind: 'item' as const,
				label: name,
				value: id,
			};
		}),
	];
}

/**
 * The info row's Actions in the Workbench's scope while the row is mounted, which Action search lists
 * as VS Code's Command Palette lists them, and the press of an item, which runs its Action. Each asks
 * in the window's quick input what VS Code's asks; a file that takes no edits answers, as VS Code's
 * does, that it is read-only where its line ending or indentation would change.
 */
export function useFileOverlayInfoRowActions(
	host: FileOverlayEditorHost,
	target: FileOverlayInfoRowTarget,
): FileOverlayInfoRowActions {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, quickInput, reportActionOutcome } = host;
	const typedRuntime = useMemo(
		() => createTypedActionRuntime<FileOverlayInfoRowActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const availability = useMemoizedFn(
		(command: FileOverlayInfoRowCommand, source: ActionInvocationSource): ActionAvailability =>
			availabilityOf(command, source, target),
	);
	const execute = useMemoizedFn(
		async (
			command: FileOverlayInfoRowCommand,
			context: ActionExecutionContext,
			goToLineValue: string,
		): Promise<ActionResult<void>> => {
			const { document, handle, path } = target;
			if (handle === null) return SCOPE_CHANGED;
			const title = intl.formatMessage(FILE_OVERLAY_INFO_ROW_TITLES[command]);
			if (
				!handle.writable() &&
				(command === 'changeEndOfLine' || command === 'selectIndentation')
			) {
				const readOnly = intl.formatMessage(fileOverlayMessages.infoRowReadOnly);
				await quickInput.pick({
					entries: [{ id: 'read-only', kind: 'item', label: readOnly, value: null }],
					signal: context.signal,
					title,
				});
				return UNCHANGED;
			}
			switch (command) {
				case 'goToLine': {
					const goToLine = handle.goToLine();
					if (goToLine === null) return SCOPE_CHANGED;
					// Each value shows its place in the editor, and the prompt says what Enter does.
					const outcome = await quickInput.input({
						title,
						validate: (value) => {
							goToLine.preview(value);
							const message = goToLinePrompt(intl, goToLine.describe(value));
							return Promise.resolve({ message, severity: 'info' });
						},
						value: goToLineValue,
						valueSelection: [goToLineValue.length, goToLineValue.length],
					});
					if (outcome.kind === 'cancelled') {
						goToLine.cancel();
						return CANCELLED;
					}
					context.markCommitted();
					goToLine.accept(outcome.value);
					return COMPLETED;
				}
				case 'changeEndOfLine': {
					const current = handle.status()?.lineEnding;
					const outcome = await quickInput.pick<'crlf' | 'lf'>({
						activation: current === undefined ? undefined : { id: current },
						entries: [
							{ id: 'lf', kind: 'item', label: 'LF', value: 'lf' },
							{ id: 'crlf', kind: 'item', label: 'CRLF', value: 'crlf' },
						],
						placeholder: intl.formatMessage(fileOverlayMessages.infoRowEndOfLinePlaceholder),
						signal: context.signal,
						title,
					});
					if (outcome.kind === 'cancelled') return CANCELLED;
					handle.focus();
					if (outcome.value === current) return UNCHANGED;
					context.markCommitted();
					handle.changeLineEnding(outcome.value);
					return COMPLETED;
				}
				case 'selectIndentation':
					return changeIndentation({ context, handle, intl, quickInput, title });
				case 'changeEncoding':
					return document === null
						? SCOPE_CHANGED
						: changeEncoding({ context, document, handle, intl, quickInput, title });
				case 'changeLanguageMode': {
					const mode = handle.changeLanguageMode();
					if (mode === null || path === null) return SCOPE_CHANGED;
					const outcome = await quickInput.pick<string | null>({
						entries: languageEntries(intl, mode),
						matchOnDescription: true,
						placeholder: intl.formatMessage(fileOverlayMessages.infoRowLanguagePlaceholder),
						signal: context.signal,
						title,
					});
					if (outcome.kind === 'cancelled') return CANCELLED;
					context.markCommitted();
					if (outcome.value === null) mode.detect(path);
					else mode.set(outcome.value);
					handle.focus();
					return COMPLETED;
				}
			}
		},
	);
	useEffect(() => {
		const registrations = [
			...COMMANDS.map((command) =>
				typedRuntime.register(
					actionScope,
					defineAction({
						category: CATEGORY,
						execution: EXECUTION,
						getAvailability: (context) => availability(command, context.source),
						handler: { execute: (context) => execute(command, context, '') },
						id: FILE_OVERLAY_INFO_ROW_ACTION_IDS[command],
						input: noActionInput,
						title: FILE_OVERLAY_INFO_ROW_TITLES[command],
					}),
				),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: (context) => availability('goToLine', context.source),
					handler: {
						execute: (context, input) => execute('goToLine', context, input?.value ?? ''),
					},
					id: FILE_OVERLAY_INFO_ROW_ACTION_IDS.goToLine,
					input: fileOverlayGoToLineInput,
					title: FILE_OVERLAY_INFO_ROW_TITLES.goToLine,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, availability, execute, typedRuntime]);
	// Action search reads availability again once what it depends on changes.
	const { document, handle, shown, status } = target;
	const offered = handle !== null && status !== null;
	const readable = document !== null;
	useEffect(() => {
		actionRuntime.notifyChanged();
	}, [actionRuntime, offered, readable, shown]);
	const run = useMemoizedFn((command: FileOverlayInfoRowCommand) => {
		reportActionOutcome('button', () =>
			typedRuntime.execute(FILE_OVERLAY_INFO_ROW_ACTION_IDS[command], undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	});
	return {
		offered: (command) => availabilityOf(command, 'button', target).kind === 'enabled',
		run,
	};
}
