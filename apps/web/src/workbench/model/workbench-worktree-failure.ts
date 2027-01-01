import { workbenchMessages } from '@orchbee/i18n';

import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeInUse,
} from '../types/workbench-worktrees';

type WorktreeFailureDescriptor = (typeof workbenchMessages)[keyof typeof workbenchMessages];

interface WorktreeFailureMessage {
	readonly descriptor: WorktreeFailureDescriptor;
	readonly values?: Readonly<Record<string, string>>;
}

const WORKTREE_FAILURE_DESCRIPTORS: Readonly<
	Record<WorkbenchWorktreeFailureCause, WorktreeFailureDescriptor>
> = {
	'launch-request-too-large': workbenchMessages.launchRequestTooLarge,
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
 * What a failed Worktree command says: a creation or opening gives Git's reason, and a removal names
 * what is in use, where the Session says it.
 */
export function workbenchWorktreeFailureMessage(
	command: WorkbenchWorktreeCommand['kind'],
	{
		cause,
		gitReason,
		inUse,
	}: {
		readonly cause: WorkbenchWorktreeFailureCause;
		readonly gitReason?: string;
		readonly inUse?: WorkbenchWorktreeInUse;
	},
): WorktreeFailureMessage {
	const descriptor = workbenchWorktreeFailureDescriptor(command, cause);
	if (gitReason !== undefined && descriptor === workbenchMessages.worktreeCreateFailed) {
		return { descriptor: workbenchMessages.worktreeCreateRefused, values: { reason: gitReason } };
	}
	if (gitReason !== undefined && descriptor === workbenchMessages.worktreeOpenFailed) {
		return { descriptor: workbenchMessages.worktreeOpenRefused, values: { reason: gitReason } };
	}
	if (inUse === undefined || command === 'create' || command === 'open') return { descriptor };
	const { path, program } = inUse;
	// The system says who has a file open, and of a folder only that somebody does.
	if (path === null) return { descriptor: workbenchMessages.worktreeFailureFolderInUse };
	return program === null
		? { descriptor: workbenchMessages.worktreeFailureFileInUseUnnamed, values: { path } }
		: { descriptor: workbenchMessages.worktreeFailureFileInUse, values: { path, program } };
}
