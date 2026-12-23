import type { GitGraphMutation, GitMutationOutput } from '../../../file-session';
import { FILES_OPERATIONS, type FilesReply } from './files-contract';

interface ServerGitGraphChange {
	readonly decode: (result: Uint8Array) => FilesReply<GitMutationOutput> | null;
	readonly record: Uint8Array | null;
}

interface ServerGitRequestIds {
	readonly requestId: string;
	readonly workspaceId: string;
}

function encode(mutation: GitGraphMutation, ids: ServerGitRequestIds): Uint8Array | null {
	switch (mutation.op) {
		case 'branch-fetch': {
			const operation = FILES_OPERATIONS['git.branch-fetch'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-fetch' });
		}
		case 'branch-move': {
			const operation = FILES_OPERATIONS['git.branch-move'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-move' });
		}
		case 'branch-rename-from': {
			const operation = FILES_OPERATIONS['git.branch-rename-from'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-rename-from' });
		}
		case 'branch-upstream': {
			// On the wire `git.branch-upstream` is an older request, which cannot unset an upstream.
			const operation = FILES_OPERATIONS['git.branch-track'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-track' });
		}
		case 'merge-with': {
			const operation = FILES_OPERATIONS['git.merge-with'];
			return operation.encode({ ...mutation, ...ids, op: 'git.merge-with' });
		}
		case 'pick': {
			const commits = [...mutation.commits];
			return FILES_OPERATIONS['git.pick'].encode({ ...mutation, ...ids, commits, op: 'git.pick' });
		}
		case 'push-refs': {
			const operation = FILES_OPERATIONS['git.push-refs'];
			const refs = [...mutation.refs];
			return operation.encode({ ...mutation, ...ids, op: 'git.push-refs', refs });
		}
		case 'rebase-onto': {
			const operation = FILES_OPERATIONS['git.rebase-onto'];
			return operation.encode({ ...mutation, ...ids, op: 'git.rebase-onto' });
		}
		case 'reset':
			return FILES_OPERATIONS['git.reset'].encode({ ...mutation, ...ids, op: 'git.reset' });
		case 'revert': {
			const operation = FILES_OPERATIONS['git.revert'];
			const commits = [...mutation.commits];
			return operation.encode({ ...mutation, ...ids, commits, op: 'git.revert' });
		}
		case 'rewrite': {
			const operation = FILES_OPERATIONS['git.rewrite'];
			const steps = [...mutation.steps];
			return operation.encode({ ...mutation, ...ids, op: 'git.rewrite', steps });
		}
		case 'sequence': {
			const operation = FILES_OPERATIONS['git.sequence'];
			return operation.encode({ ...mutation, ...ids, op: 'git.sequence' });
		}
		case 'stash-branch': {
			const operation = FILES_OPERATIONS['git.stash-branch'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-branch' });
		}
		case 'stash-store': {
			const operation = FILES_OPERATIONS['git.stash-store'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-store' });
		}
	}
}

/** The request of a change a graph adds, and how its reply is read, which says only that it ran. */
export function serverGitGraphChange(
	mutation: GitGraphMutation,
	ids: ServerGitRequestIds,
): ServerGitGraphChange {
	return {
		decode: (result) => FILES_OPERATIONS['git.reset'].decode(result),
		record: encode(mutation, ids),
	};
}
