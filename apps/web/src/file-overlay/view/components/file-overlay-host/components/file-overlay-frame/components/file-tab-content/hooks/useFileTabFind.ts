import { defineAction, noActionInput } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import { CODE_EDITOR_ACTION_IDS } from '../../../../../../../../../code-editor';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostStore,
} from '../../../../../contexts/file-overlay-host-store';

const CATEGORY = { id: 'code-editor', title: codeEditorMessages.actionCategory };

/** What Find and Replace open in. */
interface FileTabFindTarget {
	/** Runs one of the editor's own actions, by Monaco's identity, in an editor that takes the keys. */
	readonly run: (id: string) => void;
	/** Whether the text takes edits, which Replace is for. */
	readonly writable: () => boolean;
}

/**
 * VS Code's Find and Replace over the active tab's text, or over the active file of its list of
 * diffs, while the text can take the keys, and Find over its Markdown preview: Action search runs them,
 * and their keys do from anywhere in the File Bar and the overlay. An editor with the keys takes its own
 * before them. Null while no text shows.
 */
export function useFileTabFind(target: FileTabFindTarget | null): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	// Picture-in-picture only shows the content.
	const pip = useFileOverlayHostStore((state) => state.mode.kind === 'pip');
	const run = useMemoizedFn((id: string) => target?.run(id));
	const writable = useMemoizedFn(() => target?.writable() === true);
	const offered = target !== null && !pip;
	useEffect(() => {
		if (!offered) return undefined;
		const registrations = [
			{
				id: CODE_EDITOR_ACTION_IDS.find,
				isOffered: () => true,
				// VS Code parity: actions.find.
				monacoId: 'actions.find',
				title: codeEditorMessages.find,
			},
			{
				id: CODE_EDITOR_ACTION_IDS.replace,
				isOffered: writable,
				// VS Code parity: editor.action.startFindReplaceAction.
				monacoId: 'editor.action.startFindReplaceAction',
				title: codeEditorMessages.replace,
			},
		].map(({ id, isOffered, monacoId, title }) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'code-editor.find',
						mode: 'foreground',
					},
					getAvailability: () => (isOffered() ? { kind: 'enabled' } : { kind: 'hidden' }),
					handler: {
						execute: (context) => {
							context.markCommitted();
							run(monacoId);
							return { kind: 'completed' };
						},
					},
					id,
					input: noActionInput,
					title,
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, offered, run, writable]);
}
