import type { GitPort } from '../../file-session';
import { ScmRemoteOperations } from './ScmRemoteOperations';

const operations = new WeakMap<GitPort, ScmRemoteOperations>();

/** The session's one record of its remote operations, which lives as long as its Git port. */
export function scmRemoteOperationsOf(git: GitPort): ScmRemoteOperations {
	let known = operations.get(git);
	if (known === undefined) {
		known = new ScmRemoteOperations();
		operations.set(git, known);
	}
	return known;
}
