import type { IntlShape } from '@orchbee/i18n';

import type { GitGraphAim } from '../git-graph-actions';
import { readGraphColumns, writeGraphColumns } from './model/graph-columns-storage';
import { graphFileSearch } from './model/graph-find';
import {
	readGraphOptions,
	readGraphPanes,
	writeGraphOptions,
	writeGraphPanes,
	type GraphViewStorage,
} from './model/graph-view-storage';
import { GitGraphModel } from './model/GitGraphModel';
import { GitGraphCommands } from './operations/GitGraphCommands';
import type { GitGraphHost } from './types/git-graph-host';

interface OpenGitGraphOptions {
	readonly host: GitGraphHost;
	/** Read each time something is worded: the language can change while the graph is open. */
	readonly intl: () => IntlShape;
	/** The machine that has the repository, as the Server names it. */
	readonly machine: string;
	/** The repository's top folder. */
	readonly repository: string;
	/** Where the device keeps how graphs are shown; absent where it keeps nothing. */
	readonly storage: GraphViewStorage | undefined;
}

/**
 * The graph of one repository for as long as its tab is open, and a while after: what was read of it
 * and what can be done from it. Views come and go with the tab in front; it reads nothing before one
 * has a session follow it.
 */
export class OpenGitGraph {
	readonly commands: GitGraphCommands;
	readonly host: GitGraphHost;
	readonly model: GitGraphModel;

	public constructor({ host, intl, machine, repository, storage }: OpenGitGraphOptions) {
		const place = { machine, repository };
		this.host = host;
		this.model = new GitGraphModel({
			columns: readGraphColumns(storage),
			onColumns: (change) => writeGraphColumns(storage, change),
			onOptions: (options) => writeGraphOptions(storage, place, options),
			onPanes: (change) => writeGraphPanes(storage, change),
			options: readGraphOptions(storage, place),
			panes: readGraphPanes(storage),
			repository,
		});
		this.commands = new GitGraphCommands({ host, intl, model: this.model });
	}

	/** Goes to what someone wants to see of the repository. */
	public goTo(aim: GitGraphAim): void {
		if (aim.kind === 'commit') this.model.goToOld(aim.commit);
		else this.model.findOnly(graphFileSearch(aim.path));
	}

	public dispose(): void {
		this.commands.dispose();
		this.model.dispose();
	}
}
