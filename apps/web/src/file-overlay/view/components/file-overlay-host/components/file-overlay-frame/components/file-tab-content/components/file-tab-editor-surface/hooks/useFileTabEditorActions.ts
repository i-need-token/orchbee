import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useMemo, useRef } from 'react';

import {
	codeEditorCommandActionId,
	type CodeEditorActionEntry,
	type CodeEditorCommands,
} from '../../../../../../../../../../../code-editor';
import type { FileOverlayEditorHost } from '../../../../../../../../../file-overlay-contract';
import { asksTabSize, changeTabSize } from '../../../../../utils/tab-size-commands';
import { FORMAT_DOCUMENT_COMMAND } from '../../../constants/editor-commands';

/**
 * Monaco's own actions that other Actions stand in for, its font sizes, Find, Format Document and
 * Replace, and those that ask in Monaco's own quick input: for one of a line's lenses, which are
 * Actions themselves, and for the number of a match to go to.
 */
const LEFT_OUT: ReadonlySet<string> = new Set([
	'actions.find',
	'codelens.showLensesInCurrentLine',
	'editor.action.goToMatchFindAction',
	'editor.action.fontZoomIn',
	'editor.action.fontZoomOut',
	'editor.action.fontZoomReset',
	FORMAT_DOCUMENT_COMMAND,
	'editor.action.startFindReplaceAction',
]);

const CATEGORY = {
	id: 'code-editor',
	title: codeEditorMessages.actionCategory,
};

interface FileTabEditorActions {
	/** Whether the editor has the keys, or had them before Action search or a menu took them. */
	readonly holdsKeys: () => boolean;
	/** The scope of the editor's actions. */
	readonly scope: ActionScope;
}

/**
 * The actions the editor offers as Actions, in a scope of its own under the Workbench's: its
 * keyboard scope resolves its `Mod+K` keys there, and Action search lists them as VS Code's command
 * palette lists the focused editor's supported actions, by the editor's name for each and its
 * English one.
 *
 * They follow what the editor offers while it has the keys, read again as it takes them and before
 * each key or press reaches the Workbench, so a key runs an action only where the editor offers it
 * then, as VS Code's do. Focus in Action search or a menu keeps them as they read last; focus in
 * another of the Workbench's regions takes them away until the editor has the keys again. Those that
 * ask for a tab size ask in the window's quick input, where Monaco would open its own.
 */
export function useFileTabEditorActions(
	commands: CodeEditorCommands | null,
	host: FileOverlayEditorHost,
): FileTabEditorActions {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, inFocusRegion, quickInput } = host;
	const scope = useMemo(
		() => actionRuntime.createScope('code-editor', actionScope),
		[actionRuntime, actionScope],
	);
	const current = useRef(false);
	useEffect(() => {
		if (commands === null) return undefined;
		const hasKeys = (): boolean => {
			const active = document.activeElement;
			return active !== null && commands.contains(active);
		};
		current.current = hasKeys();
		const registrations = new Map<string, ActionDisposable>();
		const register = ({ alias, id, label }: CodeEditorActionEntry): ActionDisposable =>
			actionRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'code-editor',
						mode: 'foreground',
					},
					getAvailability: () => (current.current ? { kind: 'enabled' } : { kind: 'hidden' }),
					handler: {
						execute: (context) => {
							if (asksTabSize(id)) {
								return changeTabSize({ commands, context, id, intl, quickInput, title: label });
							}
							context.markCommitted();
							if (!hasKeys()) commands.focus();
							commands.run(id);
							return { kind: 'completed' };
						},
					},
					id: codeEditorCommandActionId(id),
					input: noActionInput,
					// VS Code lists an editor action by its label, or by its identity without one.
					title: {
						...(alias === '' ? {} : { defaultMessage: alias }),
						id: codeEditorMessages.command.id,
						values: { label: label === '' ? id : label },
					},
				}),
			);
		const read = (): void => {
			if (!hasKeys()) return;
			const offered = new Map(
				commands
					.supportedActions()
					.filter(({ id }) => !LEFT_OUT.has(id))
					.map((entry) => [entry.id, entry]),
			);
			for (const [id, registration] of registrations) {
				if (offered.has(id)) continue;
				registration.dispose();
				registrations.delete(id);
			}
			for (const [id, entry] of offered) {
				if (!registrations.has(id)) registrations.set(id, register(entry));
			}
		};
		const onFocusIn = ({ target }: FocusEvent): void => {
			if (!(target instanceof Node)) return;
			read();
			const next = commands.contains(target) || (current.current && !inFocusRegion(target));
			if (next === current.current) return;
			current.current = next;
			actionRuntime.notifyChanged();
		};
		// The window sees a key or press before the Workbench's resolver, which listens on the document.
		window.addEventListener('keydown', read, true);
		window.addEventListener('pointerdown', read, true);
		document.addEventListener('focusin', onFocusIn, true);
		read();
		return () => {
			window.removeEventListener('keydown', read, true);
			window.removeEventListener('pointerdown', read, true);
			document.removeEventListener('focusin', onFocusIn, true);
			for (const registration of registrations.values()) registration.dispose();
			current.current = false;
		};
	}, [actionRuntime, commands, inFocusRegion, intl, quickInput, scope]);
	return { holdsKeys: useMemoizedFn(() => current.current), scope };
}
