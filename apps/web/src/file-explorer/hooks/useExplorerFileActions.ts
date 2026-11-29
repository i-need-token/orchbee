import type { ActionCatalogId, ActionScope, TypedActionRuntime } from '@orchbee/actions';
import * as React from 'react';

import {
	FILE_EXPLORER_ACTION_IDS,
	type FileExplorerActionCatalog,
} from '../../file-explorer-actions';
import { registerExplorerFileActions } from '../actions/registerExplorerFileActions';
import type { ExplorerFileCommands } from '../model/ExplorerFileCommands';

interface UseExplorerFileActionsOptions {
	/** The file operations of the tree the Actions act on; null while there is none. */
	readonly commands: ExplorerFileCommands | null;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<FileExplorerActionCatalog>;
}

/** The header's New File and New Folder, each running its Action as a press. */
interface ExplorerFileActionPresses {
	readonly newFile: () => void;
	readonly newFolder: () => void;
}

/** The Explorer's file operations as Actions in its own scope, registered while it shows. */
export function useExplorerFileActions({
	commands,
	scope,
	typedRuntime,
}: UseExplorerFileActionsOptions): ExplorerFileActionPresses {
	React.useEffect(() => {
		const registrations = registerExplorerFileActions({ commands, scope, typedRuntime });
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [commands, scope, typedRuntime]);
	return React.useMemo(() => {
		// The handlers cannot fail, and an unavailable Action is a disabled button, so no outcome shows.
		const press = (actionId: ActionCatalogId<FileExplorerActionCatalog>): void => {
			typedRuntime.execute(actionId, undefined, { scope, source: 'button' });
		};
		return {
			newFile: () => press(FILE_EXPLORER_ACTION_IDS.newFile),
			newFolder: () => press(FILE_EXPLORER_ACTION_IDS.newFolder),
		};
	}, [scope, typedRuntime]);
}
