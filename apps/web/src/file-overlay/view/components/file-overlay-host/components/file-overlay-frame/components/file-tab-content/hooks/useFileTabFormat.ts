import { defineAction, noActionInput } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import { CODE_EDITOR_ACTION_IDS } from '../../../../../../../../../code-editor';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';
import { FORMAT_DOCUMENT_COMMAND } from '../constants/editor-commands';

const CATEGORY = { id: 'code-editor', title: codeEditorMessages.actionCategory };

/** What Format Document acts on. */
interface FileTabFormatTarget {
	/** Runs one of the editor's own actions, by Monaco's identity, in an editor that takes the keys. */
	readonly run: (id: string) => void;
	/** Whether the editor offers one of its own actions now. */
	readonly supports: (id: string) => boolean;
}

/**
 * VS Code's Format Document over the active tab's text: Action search, the title's button and the
 * editor's menu and key run it, where the text takes edits and has a formatter. Null while no text
 * shows.
 */
export function useFileTabFormat(target: FileTabFormatTarget | null): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const run = useMemoizedFn(() => target?.run(FORMAT_DOCUMENT_COMMAND));
	const supported = useMemoizedFn(() => target?.supports(FORMAT_DOCUMENT_COMMAND) === true);
	const shown = target !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'code-editor.format',
					mode: 'foreground',
				},
				getAvailability: () => (supported() ? { kind: 'enabled' } : { kind: 'hidden' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						run();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: editor.action.formatDocument.
				id: CODE_EDITOR_ACTION_IDS.formatDocument,
				input: noActionInput,
				title: codeEditorMessages.formatDocument,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, run, shown, supported]);
}
