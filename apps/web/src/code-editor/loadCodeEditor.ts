import type { OrchbeeLocale } from '@orchbee/i18n';

import type * as CodeEditorRuntimeModule from './code-editor-runtime';
import { codeEditorTextStyle } from './code-editor-text-style';
import { loadCodeEditorFonts } from './loadCodeEditorFonts';

type CodeEditorRuntime = typeof CodeEditorRuntimeModule;

/**
 * Monaco's services, worker environment and message table are page-wide, so the first load fixes
 * the editor's language until the page reloads; a later language change reaches Monaco only then.
 */
let runtime: Promise<CodeEditorRuntime> | undefined;

/** Loads the code editor chunk once per page; a failed load leaves the next call free to retry. */
export function loadCodeEditor(locale: OrchbeeLocale): Promise<CodeEditorRuntime> {
	if (runtime === undefined) {
		const loading = importCodeEditorRuntime(locale);
		runtime = loading;
		loading.catch(() => {
			if (runtime === loading) runtime = undefined;
		});
	}
	return runtime;
}

/**
 * Installs each locale's message table from the pinned `monaco-editor`; zh-CN adds Orchbee's
 * overrides. Monaco ships no European Portuguese table, so pt-PT keeps Monaco's English rather
 * than borrow the Brazilian one.
 */
const MONACO_MESSAGE_TABLES: Readonly<Record<OrchbeeLocale, (() => Promise<unknown>) | undefined>> =
	{
		'en-US': undefined,
		'zh-CN': () => import('./monaco-messages'),
		'zh-TW': () => import('monaco-editor/nls/lang/zh-tw'),
		'ja-JP': () => import('monaco-editor/nls/lang/ja'),
		'ko-KR': () => import('monaco-editor/nls/lang/ko'),
		'de-DE': () => import('monaco-editor/nls/lang/de'),
		'es-ES': () => import('monaco-editor/nls/lang/es'),
		'fr-FR': () => import('monaco-editor/nls/lang/fr'),
		'pt-BR': () => import('monaco-editor/nls/lang/pt-br'),
		'pt-PT': undefined,
	};

async function importCodeEditorRuntime(locale: OrchbeeLocale): Promise<CodeEditorRuntime> {
	// The faces of the editors' text arrive beside the chunk, before the first editor measures them.
	const fonts = loadCodeEditorFonts(window, codeEditorTextStyle.getFaces());
	// Monaco reads its messages while its modules evaluate, so the table must be in place first.
	await MONACO_MESSAGE_TABLES[locale]?.();
	const loaded = await import('./code-editor-runtime');
	await fonts;
	return loaded;
}
