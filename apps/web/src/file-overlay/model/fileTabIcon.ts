import type { FileTabInput } from '../file-tab-inputs';
import { isFileTabChangeList } from './file-tabs';

/** The icon a tab shows for what it is, as VS Code shows an editor's own; null for its file's. */
export function fileTabIcon(
	input: FileTabInput,
): 'diff-multiple' | 'git-graph' | 'output' | 'preview' | 'search' | null {
	if (isFileTabChangeList(input)) return 'diff-multiple';
	switch (input.kind) {
		case 'git-graph':
			return 'git-graph';
		case 'git-output':
			return 'output';
		case 'markdown-preview':
			return 'preview';
		case 'search-editor':
		case 'search-file':
			return 'search';
		default:
			return null;
	}
}
