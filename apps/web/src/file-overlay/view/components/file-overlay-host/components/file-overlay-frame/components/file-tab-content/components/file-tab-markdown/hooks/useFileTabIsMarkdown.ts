import { useMemo, useSyncExternalStore, type ComponentProps } from 'react';

import type { loadCodeEditor } from '../../../../../../../../../../../code-editor';
import { MARKDOWN_LANGUAGE_ID } from '../../../../../../../../../../../markdown-preview';

type TextDocument = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>['document'];

/** Whether a text shows in VS Code's Markdown language, by its file's name or a person's choice. */
export function useFileTabIsMarkdown(document: TextDocument): boolean {
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const model = state.kind === 'text' ? state.model : null;
	const language = useMemo(
		() => ({
			get: () => model?.getLanguageId() === MARKDOWN_LANGUAGE_ID,
			subscribe: (listener: () => void): (() => void) => {
				const changes = model?.onDidChangeLanguage(listener);
				return () => changes?.dispose();
			},
		}),
		[model],
	);
	return useSyncExternalStore(language.subscribe, language.get);
}
