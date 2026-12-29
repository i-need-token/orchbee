import { isFilePathWithin, type FilePathRules, type FileRoot } from '../../file-session';
import type { ScmGraphModel } from '../graph/ScmGraphModel';
import { forgetScmPathDecorations } from './scm-session-decorations';
import type { ScmClosedRepositories } from './ScmClosedRepositories';
import { scmWorkspaceOf } from './scmWorkspaceOf';
import type { SourceControlModel } from './SourceControlModel';

interface SourceControlPlaceOptions {
	readonly closed: ScmClosedRepositories;
	readonly graph: ScmGraphModel;
	readonly model: SourceControlModel;
}

/**
 * What Source Control shows of one session's files: the models behind its sections, which follow
 * the session while a view shows them, and between stay as they were for the next one.
 */
export class SourceControlPlace {
	/** The repositories closed in each Workspace, which its count of changes leaves out as well. */
	readonly closed: ScmClosedRepositories;
	readonly graph: ScmGraphModel;
	readonly model: SourceControlModel;

	constructor({ closed, graph, model }: SourceControlPlaceOptions) {
		this.closed = closed;
		this.graph = graph;
		this.model = model;
	}

	/** About how many bytes what it holds takes. */
	get weight(): number {
		return this.model.weight + this.graph.weight;
	}

	/** Whether every repository it shows is at this root, below it or around it. */
	isOf(root: FileRoot, rules: FilePathRules): boolean {
		return this.model.state.repositories.every(
			({ summary: { repository } }) =>
				root.state !== 'none' &&
				(isFilePathWithin(repository, root.path, rules) ||
					isFilePathWithin(root.path, repository, rules)),
		);
	}

	dispose(): void {
		this.graph.dispose();
		this.model.dispose();
	}

	/**
	 * Disposes it for a session whose files are in another place than what it shows, with what was
	 * known of them there; `moved` for ones that moved to another machine just now, where what the
	 * session's views follow is still of the machine they left.
	 */
	forget(moved: boolean): void {
		const { session } = this.model;
		this.dispose();
		forgetScmPathDecorations(session);
		const workspace = scmWorkspaceOf(session.git);
		if (moved || workspace.state.outdated) workspace.forget();
	}
}
