import { fileExplorerMessages } from '@orchbee/i18n';

import type { ExplorerFileContext } from './ExplorerFileContext';

/** What to do about the items that already stand where others go. */
export type ExplorerOverwrite = 'merge' | 'replace';

/**
 * VS Code's question about items that already stand where others go, by the others' names and where
 * they go: whether to replace them, or, where a folder meets a folder, to merge or replace; null for
 * neither.
 */
export async function askOverwrite(
	context: ExplorerFileContext,
	taken: readonly { readonly name: string; readonly path: string }[],
	merges: boolean,
): Promise<ExplorerOverwrite | null> {
	const { format } = context;
	const names = context.names(taken);
	const values = { count: taken.length, name: taken[0]?.name ?? '' };
	const replace = format(fileExplorerMessages.replaceConfirm);
	if (!merges) {
		const answer = await context.ask({
			detail: format(fileExplorerMessages.questionIrreversible),
			focus: 'cancel',
			message: format(fileExplorerMessages.replaceQuestion, values),
			names,
			primary: replace,
		});
		return answer.choice === 'primary' ? 'replace' : null;
	}
	const answer = await context.ask({
		detail: format(fileExplorerMessages.mergeDetail),
		focus: 'cancel',
		message: format(fileExplorerMessages.mergeQuestion, values),
		names,
		primary: format(fileExplorerMessages.mergeConfirm),
		secondary: replace,
	});
	if (answer.choice === 'primary') return 'merge';
	return answer.choice === 'secondary' ? 'replace' : null;
}
