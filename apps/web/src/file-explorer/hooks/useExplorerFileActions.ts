import type { ActionCatalogId, ActionScope, TypedActionRuntime } from '@orchbee/actions';
import * as React from 'react';

import {
	FILE_EXPLORER_ACTION_IDS,
	type FileExplorerActionCatalog,
} from '../../file-explorer-actions';
import { registerExplorerFileActions } from '../actions/registerExplorerFileActions';
import type { ExplorerFileCommands } from '../model/ExplorerFileCommands';
import type { ExplorerFileDownloads } from '../model/ExplorerFileDownloads';

interface UseExplorerFileActionsOptions {
	/** The file operations of the tree the Actions act on; null while there is none. */
	readonly commands: ExplorerFileCommands | null;
	/** The tree's downloads; null where there are none. */
	readonly downloads: ExplorerFileDownloads | null;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<FileExplorerActionCatalog>;
}

/** The header's New File and New Folder, and the tree's paste, each running its Action. */
interface ExplorerFileActionPresses {
	readonly newFile: () => void;
	readonly newFolder: () => void;
	readonly paste: () => void;
}

/** The Explorer's file operations as Actions in its own scope, registered while it shows. */
export function useExplorerFileActions({
	commands,
	downloads,
	scope,
	typedRuntime,
}: UseExplorerFileActionsOptions): ExplorerFileActionPresses {
	React.useEffect(() => {
		const registrations = registerExplorerFileActions({ commands, downloads, scope, typedRuntime });
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [commands, downloads, scope, typedRuntime]);
	return React.useMemo(() => {
		// The handlers cannot fail, and an unavailable Action is a disabled button or a key that does
		// nothing, so no outcome shows.
		const run = (
			actionId: ActionCatalogId<FileExplorerActionCatalog>,
			source: 'button' | 'keyboard',
		): void => {
			typedRuntime.execute(actionId, undefined, { scope, source });
		};
		return {
			newFile: () => run(FILE_EXPLORER_ACTION_IDS.newFile, 'button'),
			newFolder: () => run(FILE_EXPLORER_ACTION_IDS.newFolder, 'button'),
			paste: () => run(FILE_EXPLORER_ACTION_IDS.paste, 'keyboard'),
		};
	}, [scope, typedRuntime]);
}
