import type { GitPort } from '../../file-session';
import { ScmIncomingChanges } from './ScmIncomingChanges';
import { scmWorkspaceOf } from './scmWorkspaceOf';

const changes = new WeakMap<GitPort, ScmIncomingChanges>();

/** The session's one set of incoming changes, read once however many views mark them. */
export function scmIncomingChangesOf(git: GitPort): ScmIncomingChanges {
	let incoming = changes.get(git);
	if (incoming === undefined) {
		incoming = new ScmIncomingChanges(git, scmWorkspaceOf(git));
		changes.set(git, incoming);
	}
	return incoming;
}
