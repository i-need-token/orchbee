import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';
import { z } from 'zod';

import { SCM_GIT_CATEGORY } from './scm-action-categories';
import { SCM_COMMIT_ACTION_IDS } from './scm-commit-action-ids';
import { scmActionInput } from './scmActionInput';

export interface ScmCommitHashInput {
	/** The commit's whole hash. */
	readonly commit: string;
}

export interface ScmCommitMessageInput {
	readonly message: string;
}

export interface ScmCommitPageInput extends ScmCommitHashInput {
	/** The repository's page on GitHub. */
	readonly repositoryUrl: string;
}

export interface ScmCommitAuthorInput {
	readonly email: string;
}

export interface ScmCommitActionCatalog {
	readonly [SCM_COMMIT_ACTION_IDS.copyHash]: ActionSignature<ScmCommitHashInput>;
	readonly [SCM_COMMIT_ACTION_IDS.copyMessage]: ActionSignature<ScmCommitMessageInput>;
	readonly [SCM_COMMIT_ACTION_IDS.openOnGitHub]: ActionSignature<ScmCommitPageInput>;
	readonly [SCM_COMMIT_ACTION_IDS.writeToAuthor]: ActionSignature<ScmCommitAuthorInput>;
}

interface ScmCommitActionsOptions {
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
}

const COMMIT = z.string().regex(/^[0-9a-f]+$/u);

const HASH_INPUT = scmActionInput<ScmCommitHashInput>(
	'ScmCommitHashInput',
	'expected-source-control-commit-hash-input',
	z.object({ commit: COMMIT }),
);

const MESSAGE_INPUT = scmActionInput<ScmCommitMessageInput>(
	'ScmCommitMessageInput',
	'expected-source-control-commit-message-input',
	z.object({ message: z.string() }),
);

const PAGE_INPUT = scmActionInput<ScmCommitPageInput>(
	'ScmCommitPageInput',
	'expected-source-control-commit-page-input',
	z.object({ commit: COMMIT, repositoryUrl: z.url({ protocol: /^https$/u }) }),
);

const AUTHOR_INPUT = scmActionInput<ScmCommitAuthorInput>(
	'ScmCommitAuthorInput',
	'expected-source-control-author-input',
	z.object({ email: z.string().min(1) }),
);

const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'source-control-commit',
	mode: 'foreground',
} as const;

const COMPLETED: ActionResult<void> = { kind: 'completed' };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

/** VS Code keeps these out of its command palette, whose commands name no commit. */
const hiddenInSearch = (): ActionAvailability => HIDDEN;

async function copy(text: string): Promise<ActionResult<void>> {
	try {
		await navigator.clipboard.writeText(text);
		return COMPLETED;
	} catch {
		return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
	}
}

/** Registers what VS Code's Git and GitHub offer on a commit besides opening it. */
export function registerScmCommitActions(
	typed: TypedActionRuntime<ScmCommitActionCatalog>,
	scope: ActionScope,
	{ openExternal }: ScmCommitActionsOptions,
): ActionDisposable {
	const external = openExternal === undefined ? HIDDEN : ENABLED;
	const registrations = [
		// VS Code parity: git.timeline.copyCommitId, git.copyCommitId.
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => ENABLED,
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { commit }) => {
						context.markCommitted();
						return copy(commit);
					},
				},
				id: SCM_COMMIT_ACTION_IDS.copyHash,
				input: HASH_INPUT,
				title: sourceControlMessages.timelineCopyHash,
			}),
		),
		// VS Code parity: git.timeline.copyCommitMessage, git.copyCommitMessage.
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => ENABLED,
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { message }) => {
						context.markCommitted();
						return copy(message);
					},
				},
				id: SCM_COMMIT_ACTION_IDS.copyMessage,
				input: MESSAGE_INPUT,
				title: sourceControlMessages.timelineCopyMessage,
			}),
		),
		// VS Code parity: github.timeline.openOnGitHub, and Open on GitHub in a commit's hover.
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => external,
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { commit, repositoryUrl }): ActionResult<void> => {
						context.markCommitted();
						openExternal?.(`${repositoryUrl}/commit/${commit}`);
						return COMPLETED;
					},
				},
				id: SCM_COMMIT_ACTION_IDS.openOnGitHub,
				input: PAGE_INPUT,
				title: sourceControlMessages.timelineOpenOnGitHub,
			}),
		),
		// VS Code parity: the author's name in a commit's hover, a link that writes to the address.
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => external,
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { email }): ActionResult<void> => {
						context.markCommitted();
						openExternal?.(`mailto:${encodeURIComponent(email)}`);
						return COMPLETED;
					},
				},
				id: SCM_COMMIT_ACTION_IDS.writeToAuthor,
				input: AUTHOR_INPUT,
				title: sourceControlMessages.timelineWriteToAuthor,
			}),
		),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
