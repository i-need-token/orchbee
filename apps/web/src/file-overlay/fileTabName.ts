import { markdownPreviewMessages, type IntlShape } from '@orchbee/i18n';

import type { FileTabInput } from './file-tab-inputs';

/**
 * What a tab of the file named `fileName` is called: by its file, by what VS Code calls the preview
 * of its file, or as its opener titled it, as VS Code's Git titles the editors it opens.
 */
export function fileTabName(input: FileTabInput, fileName: string, intl: IntlShape): string {
	switch (input.kind) {
		case 'change':
		case 'commit-diff':
		case 'multi-diff':
		case 'stash-diff':
			return input.title;
		case 'markdown-preview': {
			const { lockedTitle, title } = markdownPreviewMessages;
			return intl.formatMessage(input.locked ? lockedTitle : title, { name: fileName });
		}
		case 'commit-message':
		case 'file':
		case 'untitled':
			return fileName;
	}
}
