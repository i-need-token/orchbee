import {
	createTypedActionRuntime,
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
} from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileWorkspaceSession } from '../../file-session';
import { SCM_GIT_CATEGORY } from '../actions/scm-action-categories';
import { scmActionInput } from '../actions/scmActionInput';
import type { ScmTimelineVersion } from './scm-timeline-version';
import { SCM_TIMELINE_ACTION_IDS } from './scm-timeline-action-ids';

export interface ScmTimelineCommitInput {
	/** The commit's whole hash. */
	readonly commit: string;
}

export interface ScmTimelineMessageInput {
	readonly message: string;
}

export interface ScmTimelinePageInput extends ScmTimelineCommitInput {
	/** The repository's page on GitHub. */
	readonly repositoryUrl: string;
}

export interface ScmTimelineMailInput {
	readonly email: string;
}

interface ScmTimelineActionCatalog {
	readonly [SCM_TIMELINE_ACTION_IDS.copyHash]: ActionSignature<ScmTimelineCommitInput>;
	readonly [SCM_TIMELINE_ACTION_IDS.copyMessage]: ActionSignature<ScmTimelineMessageInput>;
	readonly [SCM_TIMELINE_ACTION_IDS.openOnGitHub]: ActionSignature<ScmTimelinePageInput>;
	readonly [SCM_TIMELINE_ACTION_IDS.selectForCompare]: ActionSignature<ScmTimelineVersion>;
	readonly [SCM_TIMELINE_ACTION_IDS.writeToAuthor]: ActionSignature<ScmTimelineMailInput>;
}

interface ScmTimelineActionsOptions {
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The versions chosen with Select for Compare, by the session they are of. */
	readonly selections: WeakMap<FileWorkspaceSession, ScmTimelineVersion>;
	readonly session: FileWorkspaceSession;
}

const TEXT = z.string().min(1);
const COMMIT = z.string().regex(/^[0-9a-f]+$/u);

const COMMIT_INPUT = scmActionInput<ScmTimelineCommitInput>(
	'ScmTimelineCommitInput',
	'expected-source-control-commit-hash-input',
	z.object({ commit: COMMIT }),
);

const MESSAGE_INPUT = scmActionInput<ScmTimelineMessageInput>(
	'ScmTimelineMessageInput',
	'expected-source-control-commit-message-input',
	z.object({ message: z.string() }),
);

const PAGE_INPUT = scmActionInput<ScmTimelinePageInput>(
	'ScmTimelinePageInput',
	'expected-source-control-commit-page-input',
	z.object({ commit: COMMIT, repositoryUrl: z.url({ protocol: /^https$/u }) }),
);

const MAIL_INPUT = scmActionInput<ScmTimelineMailInput>(
	'ScmTimelineMailInput',
	'expected-source-control-author-input',
	z.object({ email: TEXT }),
);

const VERSION_INPUT = scmActionInput<ScmTimelineVersion>(
	'ScmTimelineVersion',
	'expected-source-control-version-input',
	z.object({
		key: TEXT,
		name: TEXT,
		path: TEXT,
		pathKey: TEXT,
		ref: TEXT,
		repository: TEXT,
	}),
);

const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'source-control-timeline',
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

/** Registers what VS Code's Git and GitHub offer on the timeline's commits besides opening them. */
export function registerScmTimelineActions(
	runtime: ActionRuntime,
	scope: ActionScope,
	{ openExternal, selections, session }: ScmTimelineActionsOptions,
): ActionDisposable {
	const typed = createTypedActionRuntime<ScmTimelineActionCatalog>(runtime);
	const external = openExternal === undefined ? HIDDEN : ENABLED;
	const registrations = [
		// VS Code parity: git.timeline.copyCommitId.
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
				id: SCM_TIMELINE_ACTION_IDS.copyHash,
				input: COMMIT_INPUT,
				title: sourceControlMessages.timelineCopyHash,
			}),
		),
		// VS Code parity: git.timeline.copyCommitMessage.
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
				id: SCM_TIMELINE_ACTION_IDS.copyMessage,
				input: MESSAGE_INPUT,
				title: sourceControlMessages.timelineCopyMessage,
			}),
		),
		// VS Code parity: github.timeline.openOnGitHub.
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
				id: SCM_TIMELINE_ACTION_IDS.openOnGitHub,
				input: PAGE_INPUT,
				title: sourceControlMessages.timelineOpenOnGitHub,
			}),
		),
		// VS Code parity: git.timeline.selectForCompare.
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => ENABLED,
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, version): ActionResult<void> => {
						context.markCommitted();
						selections.set(session, version);
						return COMPLETED;
					},
				},
				id: SCM_TIMELINE_ACTION_IDS.selectForCompare,
				input: VERSION_INPUT,
				title: sourceControlMessages.timelineSelectForCompare,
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
				id: SCM_TIMELINE_ACTION_IDS.writeToAuthor,
				input: MAIL_INPUT,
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
