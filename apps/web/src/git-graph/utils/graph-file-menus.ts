import { gitGraphMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { ChangedFilesPlace } from '../../changed-files';
import { relativeFilePath } from '../../file-session';
import type { GraphChange } from '../model/GraphChangeReads';
import type { GraphMenuGroup } from '../types/graph-menu';

interface GraphPathMenuRequest {
	readonly onCopy: (text: string) => void;
	/** Shows only the commits that changed a file or folder, by its path in the repository. */
	readonly onFind: (path: string) => void;
	readonly place: ChangedFilesPlace;
}

interface GraphFileMenuRequest extends GraphPathMenuRequest {
	readonly change: GraphChange;
	readonly onOpenChange: () => void;
	readonly onOpenFile: () => void;
	/** Opens the file as the change left it; null where the change leaves none, or the file as it is now. */
	readonly onOpenVersion: (() => void) | null;
}

/** What can be done with a file or folder by its path alone. */
function pathGroups(
	intl: IntlShape,
	{ onCopy, onFind, place: { root, rules } }: GraphPathMenuRequest,
	path: string,
	find: MessageDescriptor,
): readonly GraphMenuGroup[] {
	const relative = root === null ? path : relativeFilePath(path, root, rules);
	return [
		[
			{
				icon: 'list-filter',
				id: 'find-commits',
				label: intl.formatMessage(find),
				run: () => onFind(relative.replaceAll(rules.separator, '/')),
			},
		],
		[
			{
				icon: 'copy',
				id: 'copy-path',
				label: intl.formatMessage(gitGraphMessages.copyPath),
				run: () => onCopy(path),
			},
			{
				icon: 'copy',
				id: 'copy-relative-path',
				label: intl.formatMessage(gitGraphMessages.copyRelativePath),
				run: () => onCopy(relative),
			},
		],
	];
}

/** What can be done with a folder that something changed in. */
export function graphFolderMenu(
	intl: IntlShape,
	request: GraphPathMenuRequest,
	path: string,
): readonly GraphMenuGroup[] {
	return pathGroups(intl, request, path, gitGraphMessages.openFolderHistory);
}

/** What can be done with a file that changed. */
export function graphFileMenu(
	intl: IntlShape,
	request: GraphFileMenuRequest,
): readonly GraphMenuGroup[] {
	const { change, onOpenChange, onOpenFile, onOpenVersion } = request;
	const say = (message: keyof typeof gitGraphMessages): string =>
		intl.formatMessage(gitGraphMessages[message]);
	return [
		[
			{
				icon: 'compare-changes',
				id: 'open-change',
				label: say('openChange'),
				run: onOpenChange,
			},
			...(onOpenVersion === null
				? []
				: [
						{
							icon: 'history' as const,
							id: 'open-version',
							label: say('openVersion'),
							run: onOpenVersion,
						},
					]),
			{ icon: 'go-to-file', id: 'open-file', label: say('openFile'), run: onOpenFile },
		],
		...pathGroups(intl, request, change.change.path, gitGraphMessages.openFileHistory),
	];
}
