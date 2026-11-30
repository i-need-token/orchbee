import type { GitMutation, GitMutationOutput } from '../../../file-session';
import { FILES_OPERATIONS, type FilesReply } from './files-contract';

/** The changes of commits, branches, stashes, tags and remotes, whose requests say them field by field. */
type GitHistoryMutation = Extract<
	GitMutation,
	{
		readonly op:
			| 'abort'
			| 'branch-create'
			| 'branch-delete'
			| 'branch-delete-remote'
			| 'branch-rename'
			| 'checkout'
			| 'cherry-pick'
			| 'merge'
			| 'rebase'
			| 'remote-add'
			| 'remote-remove'
			| 'stash-apply'
			| 'stash-clear'
			| 'stash-drop'
			| 'stash-pop'
			| 'stash-push'
			| 'tag-create'
			| 'tag-delete'
			| 'tag-delete-remote'
			| 'undo-commit';
	}
>;

interface ServerGitHistoryChange {
	readonly decode: (result: Uint8Array) => FilesReply<GitMutationOutput> | null;
	readonly record: Uint8Array | null;
}

interface ServerGitRequestIds {
	readonly requestId: string;
	readonly workspaceId: string;
}

function encode(mutation: GitHistoryMutation, ids: ServerGitRequestIds): Uint8Array | null {
	switch (mutation.op) {
		case 'abort':
			return FILES_OPERATIONS['git.abort'].encode({ ...mutation, ...ids, op: 'git.abort' });
		case 'branch-create': {
			const operation = FILES_OPERATIONS['git.branch-create'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-create' });
		}
		case 'branch-delete': {
			const operation = FILES_OPERATIONS['git.branch-delete'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-delete' });
		}
		case 'branch-delete-remote': {
			const operation = FILES_OPERATIONS['git.branch-delete-remote'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-delete-remote' });
		}
		case 'branch-rename': {
			const operation = FILES_OPERATIONS['git.branch-rename'];
			return operation.encode({ ...mutation, ...ids, op: 'git.branch-rename' });
		}
		case 'checkout':
			return FILES_OPERATIONS['git.checkout'].encode({ ...mutation, ...ids, op: 'git.checkout' });
		case 'cherry-pick': {
			const operation = FILES_OPERATIONS['git.cherry-pick'];
			return operation.encode({ ...mutation, ...ids, op: 'git.cherry-pick' });
		}
		case 'merge':
			return FILES_OPERATIONS['git.merge'].encode({ ...mutation, ...ids, op: 'git.merge' });
		case 'rebase':
			return FILES_OPERATIONS['git.rebase'].encode({ ...mutation, ...ids, op: 'git.rebase' });
		case 'remote-add': {
			const operation = FILES_OPERATIONS['git.remote-add'];
			return operation.encode({ ...mutation, ...ids, op: 'git.remote-add' });
		}
		case 'remote-remove': {
			const operation = FILES_OPERATIONS['git.remote-remove'];
			return operation.encode({ ...mutation, ...ids, op: 'git.remote-remove' });
		}
		case 'stash-apply': {
			const operation = FILES_OPERATIONS['git.stash-apply'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-apply' });
		}
		case 'stash-clear': {
			const operation = FILES_OPERATIONS['git.stash-clear'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-clear' });
		}
		case 'stash-drop': {
			const operation = FILES_OPERATIONS['git.stash-drop'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-drop' });
		}
		case 'stash-pop': {
			const operation = FILES_OPERATIONS['git.stash-pop'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-pop' });
		}
		case 'stash-push': {
			const operation = FILES_OPERATIONS['git.stash-push'];
			return operation.encode({ ...mutation, ...ids, op: 'git.stash-push' });
		}
		case 'tag-create': {
			const operation = FILES_OPERATIONS['git.tag-create'];
			return operation.encode({ ...mutation, ...ids, op: 'git.tag-create' });
		}
		case 'tag-delete': {
			const operation = FILES_OPERATIONS['git.tag-delete'];
			return operation.encode({ ...mutation, ...ids, op: 'git.tag-delete' });
		}
		case 'tag-delete-remote': {
			const operation = FILES_OPERATIONS['git.tag-delete-remote'];
			return operation.encode({ ...mutation, ...ids, op: 'git.tag-delete-remote' });
		}
		case 'undo-commit': {
			const operation = FILES_OPERATIONS['git.undo-commit'];
			return operation.encode({ ...mutation, ...ids, op: 'git.undo-commit' });
		}
	}
}

/** The request of such a change, and how its reply is read, which says only that it ran. */
export function serverGitHistoryChange(
	mutation: GitHistoryMutation,
	ids: ServerGitRequestIds,
): ServerGitHistoryChange {
	return {
		decode: (result) => FILES_OPERATIONS['git.abort'].decode(result),
		record: encode(mutation, ids),
	};
}
