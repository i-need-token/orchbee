import {
	fileOverlayMessages,
	fileSearchMessages,
	gitGraphMessages,
	markdownPreviewMessages,
	type IntlShape,
} from '@orchbee/i18n';

import type { FileTabInput } from './file-tab-inputs';

const SEARCH_EXTENSION = '.code-search';
/** The length of a search from which VS Code cuts it short in its editor's name. */
const LONG_SEARCH = 12;

/** What VS Code calls a search editor without a file: by what it searches for, cut short. */
function searchName(pattern: string, intl: IntlShape): string {
	const name = pattern.trim();
	if (name === '') return intl.formatMessage(fileSearchMessages.editorUntitled);
	return intl.formatMessage(fileSearchMessages.editorTitle, {
		name: name.length < LONG_SEARCH ? name : `${name.slice(0, LONG_SEARCH - 3)}...`,
	});
}

/** What names a tab: what it shows, and the words of a new file's first line. */
interface NamedFileTab {
	readonly input: FileTabInput;
	readonly words?: string | undefined;
}

/**
 * What a tab of the file named `fileName` is called: by its file, by what VS Code calls a search
 * editor, Git's output or the preview of its file, as the graph it shows, by the words of a new file's
 * first line, or as its opener titled it, as VS Code's Git titles the editors it opens.
 */
export function fileTabName(
	{ input, words }: NamedFileTab,
	fileName: string,
	intl: IntlShape,
): string {
	switch (input.kind) {
		case 'change':
		case 'commit-diff':
		case 'multi-diff':
		case 'stash-diff':
			return input.title;
		case 'git-graph':
			return input.title ?? intl.formatMessage(gitGraphMessages.title);
		case 'git-output':
			return intl.formatMessage(fileOverlayMessages.gitOutput);
		case 'markdown-preview': {
			const { lockedTitle, title } = markdownPreviewMessages;
			return intl.formatMessage(input.locked ? lockedTitle : title, { name: fileName });
		}
		case 'search-editor':
			return searchName(input.search.pattern, intl);
		case 'search-file':
			return intl.formatMessage(fileSearchMessages.editorTitle, {
				name: fileName.endsWith(SEARCH_EXTENSION)
					? fileName.slice(0, -SEARCH_EXTENSION.length)
					: fileName,
			});
		case 'untitled':
			return words ?? fileName;
		case 'commit-message':
		case 'file':
			return fileName;
	}
}
