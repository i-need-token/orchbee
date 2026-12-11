import { codeEditorMessages } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorMergeConflicts } from '../../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../../file-session';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../../hooks/useFileTabTitleButtons';
import { MERGE_CONFLICT_ACTION_IDS } from '../../utils/merge-conflict-action-ids';
import { useFileTabMergeConflictActions } from './hooks/useFileTabMergeConflictActions';

interface FileTabMergeConflictsProps {
	readonly mergeConflicts: CodeEditorMergeConflicts;
	readonly name: string;
	/** The file whose sides Compare Current Conflict shows; null where the text is no file's own. */
	readonly resource: FileResource | null;
	/** The tab whose text it is, from whose files Compare Current Conflict reads the sides. */
	readonly tabId: string;
	/** Whether the text takes edits, as accepting a side makes. */
	readonly writable: boolean;
}

const ITEMS: readonly FileTabTitleItem[] = [
	{
		actionId: MERGE_CONFLICT_ACTION_IDS.goToPrevious,
		icon: 'arrow-up',
		id: 'merge-conflict.previous',
		input: undefined,
		label: codeEditorMessages.mergeConflictPrevious,
	},
	{
		actionId: MERGE_CONFLICT_ACTION_IDS.goToNext,
		icon: 'arrow-down',
		id: 'merge-conflict.next',
		input: undefined,
		label: codeEditorMessages.mergeConflictNext,
	},
];

/**
 * VS Code's merge conflict commands on the active tab's text editor while its text has conflicts, with
 * Previous and Next Conflict in the tab's title, ahead of Git's. It draws nothing.
 */
export function FileTabMergeConflicts({
	mergeConflicts,
	name,
	resource,
	tabId,
	writable,
}: FileTabMergeConflictsProps): ReactNode {
	const exist = useSyncExternalStore(mergeConflicts.subscribe, mergeConflicts.exist);
	useFileTabMergeConflictActions(
		exist ? { mergeConflicts, name, resource, tabId, writable } : null,
	);
	// VS Code's navigation@1 and @2, the latter before Git's by its title.
	useFileTabTitleButtons(ITEMS, 1);
	return null;
}
