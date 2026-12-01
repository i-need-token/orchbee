import type { GitPort } from '../../file-session';
import { scmWorkspaceOf } from './scmWorkspaceOf';

/** The files a Workspace's Source Control lists changes of. */
interface ScmChangedFiles {
	/** Their paths, each once; null while they are read for the first time. */
	list(): readonly string[] | null;
	/** Reads the files and calls `listener` after they may have changed, until the returned call. */
	subscribe(listener: () => void): () => void;
}

/** The files that VS Code's Search only in Changed Files searches: those of every group's changes. */
export function scmChangedFiles(git: GitPort): ScmChangedFiles {
	const workspace = scmWorkspaceOf(git);
	return {
		list: () => {
			const { repositories, summary } = workspace.state;
			if (summary === null) return null;
			const paths = new Set<string>();
			for (const { groups, loading, summary: repository } of repositories) {
				const changes = groups === null ? [] : Object.values(groups).flat();
				const { index, merge, untracked, workingTree } = repository.counts;
				const changed = index + merge + untracked + workingTree > 0;
				if (changed && loading && changes.length === 0) return null;
				for (const { path } of changes) paths.add(path);
			}
			return [...paths];
		},
		subscribe: (listener) => workspace.observe(listener, { status: true }),
	};
}
