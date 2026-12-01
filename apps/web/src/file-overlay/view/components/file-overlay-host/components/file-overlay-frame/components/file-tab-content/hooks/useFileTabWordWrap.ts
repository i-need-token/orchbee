import { defineAction, noActionInput } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, workbenchMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import { CODE_EDITOR_ACTION_IDS } from '../../../../../../../../../code-editor';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';

const CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };

/**
 * VS Code's Toggle Word Wrap over the active tab's text, or over the active file of its list of
 * diffs: Action search and its keys run it while the tab shows. Null before the text shows.
 */
export function useFileTabWordWrap(handle: { toggleWordWrap(): void } | null): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const toggle = useMemoizedFn(() => handle?.toggleWordWrap());
	const shown = handle !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'code-editor.word-wrap',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						toggle();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: editor.action.toggleWordWrap.
				id: CODE_EDITOR_ACTION_IDS.toggleWordWrap,
				input: noActionInput,
				title: codeEditorMessages.toggleWordWrap,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, shown, toggle]);
}
