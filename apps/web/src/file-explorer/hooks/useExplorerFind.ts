import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import { ExplorerFind } from '../model/ExplorerFind';
import type { ExplorerTree, ExplorerTreeState } from '../model/ExplorerTree';

/**
 * The provider that lets the Explorer's find look through the whole root with the session's file
 * lists, as VS Code's Explorer find looks through its file search: one for each tree the Explorer
 * shows, while its session offers `files-search`, and none otherwise, so the find looks only
 * through the loaded rows. It goes with its tree.
 */
export function useExplorerFind(
	tree: ExplorerTree | null,
	state: ExplorerTreeState,
	session: FileWorkspaceSession | null,
): ExplorerFind | null {
	const intl = useOrchbeeIntl();
	const warning = useMemoizedFn(() => intl.formatMessage(fileExplorerMessages.findSubset));
	const shown = state.kind === 'tree' ? state : null;
	const model = shown?.model ?? null;
	const root = shown?.root ?? null;
	const rules = shown?.rules ?? null;
	const search = session?.capabilities.has('files-search') === true ? session.search : null;
	const find = React.useMemo(
		() =>
			tree === null || model === null || root === null || rules === null || search === null
				? null
				: new ExplorerFind({ model, root, rules, search, tree, warning }),
		[model, root, rules, search, tree, warning],
	);
	React.useEffect(() => () => find?.dispose(), [find]);
	return find;
}
