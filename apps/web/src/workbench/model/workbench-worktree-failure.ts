import { workbenchMessages } from '@orchbee/i18n';

import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeOutcome,
} from '../types/workbench-worktrees';
import { nativePath } from '../utils/nativePath';

type WorktreeFailureDescriptor = (typeof workbenchMessages)[keyof typeof workbenchMessages];

interface WorktreeFailureMessage {
	readonly descriptor: WorktreeFailureDescriptor;
	readonly values?: Readonly<Record<string, string>>;
}

const WORKTREE_FAILURE_DESCRIPTORS: Readonly<
	Record<WorkbenchWorktreeFailureCause, WorktreeFailureDescriptor>
> = {
	'launch-request-too-large': workbenchMessages.launchRequestTooLarge,
	// Both of these name a folder, which `workbenchWorktreeFailureMessage` adds.
	'branch-checked-out': workbenchMessages.worktreeCreateFailed,
	'folder-taken': workbenchMessages.worktreeCreateFailed,
	'checkout-in-use': workbenchMessages.worktreeFailureCheckoutInUse,
	'checkout-not-found': workbenchMessages.worktreeFailureFolderUnknown,
	'close-incomplete': workbenchMessages.worktreeFailureCloseIncomplete,
	'configuration-unavailable': workbenchMessages.worktreeFailureConfigurationUnavailable,
	denied: workbenchMessages.worktreeFailureDenied,
	'directory-in-use': workbenchMessages.worktreeFailureDirectoryInUse,
	dirty: workbenchMessages.worktreeFailureDirty,
	git: workbenchMessages.worktreeFailureGit,
	'git-failed': workbenchMessages.worktreeFailureGitFailed,
	internal: workbenchMessages.worktreeFailureInternal,
	'listing-unavailable': workbenchMessages.worktreeListingUnavailable,
	'main-checkout': workbenchMessages.worktreeFailureMainCheckout,
	'not-repository': workbenchMessages.worktreeNotRepository,
	'not-submitted': workbenchMessages.worktreeFailureNotSubmitted,
	'page-unsaved': workbenchMessages.contentLeaveUnanswered,
	'session-stopping': workbenchMessages.worktreeFailureSessionStopping,
	'source-changed': workbenchMessages.worktreeFailureSourceChanged,
	unsupported: workbenchMessages.worktreeFailureUnsupported,
	'worker-unavailable': workbenchMessages.worktreeFailureWorkerUnavailable,
};

/** Causes whose words fit any Worktree command; the rest describe only a removal. */
const WORKTREE_COMMAND_FAILURES: ReadonlySet<WorkbenchWorktreeFailureCause> = new Set([
	'launch-request-too-large',
	'configuration-unavailable',
	'denied',
	'internal',
	'listing-unavailable',
	'not-repository',
	'not-submitted',
	'session-stopping',
	'source-changed',
	'unsupported',
	'worker-unavailable',
]);

export function isWorkbenchWorktreeFailureCause(
	value: unknown,
): value is WorkbenchWorktreeFailureCause {
	return typeof value === 'string' && Object.hasOwn(WORKTREE_FAILURE_DESCRIPTORS, value);
}

/** Names why a Worktree command stopped; what Git refused in a creation or opening stays general. */
export function workbenchWorktreeFailureDescriptor(
	command: WorkbenchWorktreeCommand['kind'],
	cause: WorkbenchWorktreeFailureCause,
): WorktreeFailureDescriptor {
	if (command === 'create' || command === 'open') {
		if (cause === 'checkout-not-found') return workbenchMessages.worktreeFailureCheckoutNotFound;
		if (!WORKTREE_COMMAND_FAILURES.has(cause)) {
			return command === 'create'
				? workbenchMessages.worktreeCreateFailed
				: workbenchMessages.worktreeOpenFailed;
		}
	}
	return WORKTREE_FAILURE_DESCRIPTORS[cause];
}

/**
 * What a failed Worktree command says: a creation where its branch or folder is taken, or else, as an
 * opening, Git's reason, and a removal what is in use, each where the Session says it.
 */
export function workbenchWorktreeFailureMessage(
	command: WorkbenchWorktreeCommand,
	{
		cause,
		gitReason,
		inUse,
		path: taken,
		repository,
	}: Extract<WorkbenchWorktreeOutcome, { readonly kind: 'failed' }>,
): WorktreeFailureMessage {
	const descriptor = workbenchWorktreeFailureDescriptor(command.kind, cause);
	if (command.kind === 'create') {
		if (taken !== undefined && cause === 'branch-checked-out') {
			return {
				descriptor: workbenchMessages.worktreeBranchCheckedOut,
				values: { branch: command.branch, path: nativePath(taken) },
			};
		}
		if (taken !== undefined && cause === 'folder-taken') {
			return {
				descriptor: workbenchMessages.worktreeFolderTaken,
				values: { path: nativePath(taken) },
			};
		}
		if (gitReason === undefined || descriptor !== workbenchMessages.worktreeCreateFailed) {
			return { descriptor };
		}
		return repository === undefined
			? { descriptor: workbenchMessages.worktreeCreateRefused, values: { reason: gitReason } }
			: {
					descriptor: workbenchMessages.worktreeCreateRefusedIn,
					values: { reason: gitReason, repository },
				};
	}
	if (command.kind === 'open') {
		return gitReason !== undefined && descriptor === workbenchMessages.worktreeOpenFailed
			? { descriptor: workbenchMessages.worktreeOpenRefused, values: { reason: gitReason } }
			: { descriptor };
	}
	if (inUse === undefined) return { descriptor };
	const { program } = inUse;
	// The system says who has a file open, and of a folder only that somebody does.
	if (inUse.path === null) return { descriptor: workbenchMessages.worktreeFailureFolderInUse };
	// A worktree among several lies in the Workspace's folder under its repository's name.
	const separator = inUse.path.includes('\\') ? '\\' : '/';
	const path = repository === undefined ? inUse.path : `${repository}${separator}${inUse.path}`;
	return program === null
		? { descriptor: workbenchMessages.worktreeFailureFileInUseUnnamed, values: { path } }
		: { descriptor: workbenchMessages.worktreeFailureFileInUse, values: { path, program } };
}
