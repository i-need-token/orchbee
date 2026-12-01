import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

/** What a tab's tooltip tells after its path. */
interface NotedFileTab {
	/** Its file is gone from disk. */
	readonly deleted: boolean;
	/** How Git decorates its file; null for none. */
	readonly git: { readonly tooltip: string } | null;
	/** It shows a version of a file that cannot be edited. */
	readonly readonly: boolean;
}

/** What VS Code's decorations of a tab say after its path, each once. */
export function fileTabNotes(
	{ deleted, git, readonly }: NotedFileTab,
	intl: IntlShape,
): readonly string[] {
	const notes = new Set<string>();
	if (git !== null && git.tooltip !== '') notes.add(git.tooltip);
	if (deleted) notes.add(intl.formatMessage(fileOverlayMessages.deletedTab));
	if (readonly) notes.add(intl.formatMessage(fileOverlayMessages.readonlyTab));
	return [...notes];
}
