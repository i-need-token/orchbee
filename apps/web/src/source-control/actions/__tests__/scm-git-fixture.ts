import { ActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl } from '@orchbee/i18n';
import { vi, type Mock } from 'vitest';

import {
	MemoryFileSessionPort,
	type FileCapability,
	type GitMutation,
	type GitRef,
	type GitRemote,
	type GitRepositorySummary,
	type GitStatusEntry,
	type GitSummary,
} from '../../../file-session';
import type { UserSettingsControl, UserSettingsResult } from '../../../user-settings';
import { ScmClosedRepositories } from '../../model/ScmClosedRepositories';
import { ScmCommitInputs } from '../../model/ScmCommitInputs';
import { SourceControlModel } from '../../model/SourceControlModel';
import type {
	SourceControlNotifications,
	SourceControlPickEntry,
	SourceControlPickRequest,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../../types/source-control-ports';
import { scmGitActions, type ScmGitCommands } from '../scmGitActions';

const WORKSPACE = 'workspace-1';
export const REPOSITORY = '/w';
const ORIGIN: GitRemote = {
	fetchUrl: 'https://example.invalid/w.git',
	name: 'origin',
	pushUrl: 'https://example.invalid/w.git',
};

const STAGED: GitStatusEntry = {
	original: null,
	path: `${REPOSITORY}/staged.ts`,
	submodule: false,
	x: 'M',
	y: '.',
};

/** A reference without details, as a page without them lists it. */
export function gitRef(type: GitRef['type'], name: string, change: Partial<GitRef> = {}): GitRef {
	return {
		commit: 'b'.repeat(40),
		details: null,
		name,
		tracking: null,
		type,
		upstream: null,
		...change,
	};
}

function summary(repository: Partial<GitRepositorySummary>): GitSummary {
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory: null,
				counts: { index: 1, merge: 0, untracked: 0, workingTree: 0 },
				head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
				kind: 'root',
				operation: 'none',
				repository: REPOSITORY,
				revision: 1,
				stale: false,
				submodules: null,
				truncated: false,
				upstream: { ahead: 1, behind: 1, commit: 'b'.repeat(40), name: 'origin/main' },
				warm: true,
				...repository,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	};
}

/**
 * How a test answers a pick or a field: the id of the row to accept, with the text typed before it,
 * or the text of a field; null to dismiss it, or hold it open.
 */
type QuickAnswer = string | null | 'hold' | { readonly id: string; readonly text: string };

/** The rows a pick shows for a text, once every one of them came. */
async function shownEntries<Value>(
	{ entries, load, provide }: SourceControlPickRequest<Value>,
	text: string,
): Promise<readonly SourceControlPickEntry<Value>[]> {
	const { signal } = new AbortController();
	if (load !== undefined) return load(signal);
	if (provide === undefined) return entries;
	return new Promise((resolve) => {
		provide(
			text,
			(update) => {
				if (update.busy !== true) resolve(update.entries);
			},
			signal,
		);
	});
}

/** A quick input that answers as `answer` says, recording what each question asked and showed. */
function scriptedQuickInput(answer: (asked: number) => QuickAnswer) {
	const asked: string[] = [];
	const refused: string[] = [];
	const rows: string[][] = [];
	const held = <Result>(signal: AbortSignal | undefined, result: Result): Promise<Result> =>
		new Promise((resolve) => {
			signal?.addEventListener('abort', () => resolve(result), { once: true });
		});
	const quickInput: SourceControlQuickInput = {
		input: async ({ placeholder, signal, validate }) => {
			asked.push(placeholder ?? '');
			const chosen = answer(asked.length);
			if (chosen === 'hold') return held(signal, { kind: 'cancelled' } as const);
			if (typeof chosen !== 'string') return { kind: 'cancelled' };
			const checked = await validate?.(chosen, new AbortController().signal);
			if (checked?.severity === 'error') {
				refused.push(checked.message);
				return { kind: 'cancelled' };
			}
			return { kind: 'accepted', value: chosen };
		},
		pick: async (request) => {
			asked.push(request.title ?? request.placeholder ?? '');
			const chosen = answer(asked.length);
			if (chosen === 'hold') return held(request.signal, { kind: 'cancelled' } as const);
			const { id, text } =
				chosen === null || typeof chosen === 'string' ? { id: chosen, text: '' } : chosen;
			const entries = await shownEntries(request, text);
			rows.push(entries.flatMap((entry) => (entry.kind === 'item' ? [entry.label] : [])));
			const entry = entries.find((each) => each.kind === 'item' && each.id === id);
			return entry?.kind === 'item'
				? { kind: 'accepted', value: entry.value }
				: { kind: 'cancelled' };
		},
		pickMany: () => Promise.resolve({ kind: 'cancelled' }),
	};
	return { asked, quickInput, refused, rows };
}

interface SourceControlOptions {
	readonly answering?: 'immediate' | 'manual';
	/** The index each modal question is answered with; null, its Cancel; `hold` keeps it open. */
	readonly ask?: number | null | 'hold';
	readonly capabilities?: readonly FileCapability[];
	readonly pick?: (asked: number) => QuickAnswer;
	readonly refs?: readonly GitRef[];
	readonly remotes?: readonly GitRemote[];
	readonly repository?: Partial<GitRepositorySummary>;
	/** The repository's status; absent, one staged file. */
	readonly status?: readonly GitStatusEntry[];
	/** The files whose text is not on disk. */
	readonly unsaved?: readonly string[];
	/** The worktree flows; absent, the machine has none. */
	readonly worktrees?: SourceControlWorktrees;
}

interface SourceControlFixture {
	/** What each quick input asked, in order. */
	readonly asked: readonly string[];
	readonly commands: ScmGitCommands;
	readonly discardAll: Mock<(repository: string) => Promise<boolean>>;
	readonly model: SourceControlModel;
	readonly notifications: { readonly notify: Mock<SourceControlNotifications['notify']> };
	readonly port: MemoryFileSessionPort;
	readonly questions: { readonly ask: Mock<SourceControlQuestions['ask']> };
	/** The changes that ran, in order. */
	readonly ran: () => readonly GitMutation[];
	/** What a field's check said of a text it refused. */
	readonly refused: readonly string[];
	/** The rows each pick showed. */
	readonly rows: readonly (readonly string[])[];
	readonly settings: { readonly set: Mock<UserSettingsControl['set']> };
	/** What the notifications told, in order. */
	readonly told: () => readonly string[];
	readonly unsavedFiles: { readonly save: Mock<SourceControlUnsavedFiles['save']> };
}

/** Source Control over one repository with a staged file and `origin`, its questions scripted. */
export async function sourceControl(
	options: SourceControlOptions = {},
): Promise<SourceControlFixture> {
	const { remotes = [ORIGIN] } = options;
	const port = new MemoryFileSessionPort({
		answering: options.answering ?? 'immediate',
		capabilities: options.capabilities ?? ['files', 'files-history'],
	});
	port.makeDirectory(REPOSITORY);
	port.setRoot(WORKSPACE, REPOSITORY);
	port.git.setStatus(REPOSITORY, 1, options.status ?? [STAGED]);
	port.git.setSummary(WORKSPACE, summary(options.repository ?? {}));
	port.git.setRefs(REPOSITORY, options.refs ?? [], remotes);
	const session = port.open(WORKSPACE);
	// Settings that never arrive keep the Git ones at their defaults; a test reads what was answered.
	const unavailable = (): Promise<UserSettingsResult> => Promise.resolve({ kind: 'unavailable' });
	const settings = {
		edit: unavailable,
		getSnapshot: () => ({ available: false, failure: null, pending: false, snapshot: null }),
		refresh: unavailable,
		restore: unavailable,
		set: vi.fn<UserSettingsControl['set']>(unavailable),
		subscribe: () => () => undefined,
	} satisfies UserSettingsControl;
	const model = new SourceControlModel({
		closed: new ScmClosedRepositories(undefined),
		compareNames: (one, other) => one.localeCompare(other),
		memory: {
			changes: null,
			discovered: [],
			inputs: new ScmCommitInputs(undefined, WORKSPACE),
		},
		session,
		settings,
		statusText: (status) => status,
		storage: undefined,
	});
	model.wake();
	await vi.waitFor(() => {
		port.flush();
		if (model.state.remotes.get(REPOSITORY)?.length !== remotes.length) throw new Error('unread');
		if (model.state.repositories[0]?.groups === null) throw new Error('unread');
	});
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('source-control');
	const notifications = {
		notify: vi.fn<SourceControlNotifications['notify']>(() =>
			Promise.resolve({ kind: 'dismissed' }),
		),
		showChanges: () => undefined,
		showGitOutput: () => undefined,
	};
	const { ask = null } = options;
	const questions = {
		ask: vi.fn<SourceControlQuestions['ask']>((_question, signal) =>
			ask === 'hold'
				? new Promise((resolve) => {
						signal.addEventListener('abort', () => resolve(null), { once: true });
					})
				: Promise.resolve(ask),
		),
	};
	const unsavedFiles = {
		list: () => options.unsaved ?? [],
		save: vi.fn<SourceControlUnsavedFiles['save']>(() => Promise.resolve()),
	} satisfies SourceControlUnsavedFiles;
	const discardAll = vi.fn<(repository: string) => Promise<boolean>>(() => Promise.resolve(true));
	const { asked, quickInput, refused, rows } = scriptedQuickInput(options.pick ?? (() => null));
	const actions = scmGitActions(runtime, scope);
	actions.register({
		discardAll,
		gitSessions: { each: () => () => undefined, keep: () => () => undefined },
		intl: createOrchbeeIntl('en-US'),
		model,
		notifications,
		questions,
		quickInput,
		session,
		storage: undefined,
		unsavedFiles,
		worktrees: options.worktrees ?? null,
	});
	return {
		asked,
		commands: actions.commands,
		discardAll,
		model,
		notifications,
		port,
		questions,
		ran: () => port.git.runs().map(({ mutation }) => mutation),
		refused,
		rows,
		settings,
		told: () => notifications.notify.mock.calls.map(([{ message }]) => message),
		unsavedFiles,
	};
}
