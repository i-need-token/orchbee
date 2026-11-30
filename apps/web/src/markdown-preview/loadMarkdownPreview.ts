import type * as MarkdownPreviewRuntimeModule from './markdown-preview-runtime';

type MarkdownPreviewRuntime = typeof MarkdownPreviewRuntimeModule;

let runtime: Promise<MarkdownPreviewRuntime> | undefined;

/** Loads the Markdown preview's chunk once per page; a failed load leaves the next call to retry. */
export function loadMarkdownPreview(): Promise<MarkdownPreviewRuntime> {
	if (runtime === undefined) {
		const loading = import('./markdown-preview-runtime');
		runtime = loading;
		loading.catch(() => {
			if (runtime === loading) runtime = undefined;
		});
	}
	return runtime;
}
