import { defineAction, noActionInput } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import {
	CODE_EDITOR_ACTION_IDS,
	type CodeEditorCommands,
} from '../../../../../../../../../code-editor';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostStore,
} from '../../../../../contexts/file-overlay-host-store';

const CATEGORY = { id: 'code-editor', title: codeEditorMessages.actionCategory };

/**
 * VS Code's Undo and Redo of the active tab's text, or of the active file of its list of diffs, from
 * wherever no text field has the keys, whose own they are there: Action search runs them, and their
 * keys do from anywhere in the File Bar and the overlay. An editor with the keys takes its own before
 * them. `target` is the editor they act in; null while no text shows.
 */
export function useFileTabUndo(target: (() => CodeEditorCommands | null) | null): void {
	const { actionRuntime, actionScope, hasTextFieldFocus, undoReplace } = useFileOverlayHostEditor();
	// Picture-in-picture only shows the content.
	const pip = useFileOverlayHostStore((state) => state.mode.kind === 'pip');
	const redo = useMemoizedFn(() => {
		const editor = target?.();
		editor?.focus();
		editor?.run('redo');
	});
	const undo = useMemoizedFn(() => {
		const editor = target?.() ?? null;
		if (editor === null) return;
		editor.focus();
		if (!editor.writable() || !undoReplace()) editor.run('undo');
	});
	const offered = target !== null && !pip;
	useEffect(() => {
		if (!offered) return undefined;
		const registrations = [
			{ execute: redo, id: CODE_EDITOR_ACTION_IDS.redo, title: codeEditorMessages.redo },
			{ execute: undo, id: CODE_EDITOR_ACTION_IDS.undo, title: codeEditorMessages.undo },
		].map(({ execute, id, title }) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'code-editor.undo',
						mode: 'foreground',
					},
					getAvailability: () => (hasTextFieldFocus() ? { kind: 'hidden' } : { kind: 'enabled' }),
					handler: {
						execute: (context) => {
							context.markCommitted();
							execute();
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
	}, [actionRuntime, actionScope, hasTextFieldFocus, offered, redo, undo]);
}
