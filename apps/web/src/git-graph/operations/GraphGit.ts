import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type {
	FileError,
	FileResult,
	FileWorkspaceSession,
	GitGraph,
	GitMutation,
	GitRepositorySummary,
} from '../../file-session';
import { gitRequestId, tellGitFailure } from '../../source-control';
import { firstParentsOf } from '../graph/graph-queries';
import type { GitGraphModel } from '../model/GitGraphModel';
import type { GraphReference } from '../model/graphReferences';
import { readHistory, type ReadHistory } from '../model/shown-history';
import type { GitGraphHost } from '../types/git-graph-host';
import { COMPLETED, UNCHANGED } from './constants/graph-act-results';
import type { GraphDialogView } from './describe/graph-dialog-parts';
import { graphWords, type GraphWords } from './describe/graphWords';
import { headPoint, type GraphHead } from './facts/graph-points';
import { GraphActivity, type GraphActivityKind } from './GraphActivity';
import { GraphDialogs, type GraphAnswer } from './GraphDialogs';
import { GraphOperations, type StartedOperation } from './GraphOperations';
import { GraphReads } from './GraphReads';
import { GraphUndo, type GraphUndoStep } from './GraphUndo';
import type { GraphActKind, GraphActTarget } from './types/graph-act';
import type { GraphDialogContent } from './types/graph-dialog';
import {
	filesInTheWay,
	isInTheWay,
	isNothingToCommit,
	isStoppedByConflicts,
} from './utils/graph-git-failures';
import { operationWord, type StoppingOperation } from './utils/operationWord';

const messages = gitGraphOperationsMessages;

/** How many of the files in the way a card names. */
const NAMED_FILES = 2;
/** How many of the latest commits are read to see how far two branches are apart. */
const COMPARED_COMMITS = 10_000;
/** What Git calls the stash it makes for the time a change takes. */
const AUTOSTASH = /(?:^|: )autostash$/u;

type Change<Choices> = (changed: Partial<Choices>) => void;

/** A dialog's answer, with what it was described from last, so that what runs is what it said. */
type ViewedAnswer<Choices extends object, Other extends string> = GraphAnswer<Choices, Other> & {
	readonly view: GraphDialogView;
};

/** A change of the branch checked out. */
interface HeadChange {
	readonly activity: GraphActivityKind;
	/** What a card says once it is done; null for one that speaks for itself. */
	readonly done: string | null;
	/** The commit to choose once it is done, by how far it is below the branch's end then. */
	readonly follows?: number | undefined;
	/** The branch and where it was as the person agreed. */
	readonly head: GraphHead;
	readonly mutation: GitMutation;
	/** Whether the result waits for the person to commit it. */
	readonly pauses?: boolean | undefined;
	/** What waits for the person when it stops half-way; null where Git keeps nothing to go on with. */
	readonly stops: Pick<StartedOperation, 'operation' | 'title'> | null;
	/** What becomes of the files as it is undone; what the change itself did to them. */
	readonly undo?: Extract<GraphUndoStep, { kind: 'head' }>['mode'] | undefined;
}

/** A change of a branch that was made, as it is told and undone. */
interface BranchChange extends Pick<StartedOperation, 'branch' | 'done' | 'from'> {
	readonly mode: Extract<GraphUndoStep, { kind: 'head' }>['mode'];
}

interface GraphGitOptions {
	readonly host: GitGraphHost;
	readonly intl: () => IntlShape;
	readonly model: GitGraphModel;
	/** Does another act, which a card offered. */
	readonly perform: (act: GraphActKind, target: GraphActTarget) => void;
}

/**
 * What the acts of a graph share: the repository as the graph shows it, the dialog they ask in, the
 * changes they have Git make, and how they tell what came of it.
 */
export class GraphGit {
	readonly activity: GraphActivity;
	readonly dialogs = new GraphDialogs();
	readonly host: GitGraphHost;
	readonly model: GitGraphModel;
	readonly operations: GraphOperations;
	readonly perform: GraphGitOptions['perform'];
	readonly undo: GraphUndo;
	/** Words that name commits by what the graph has read of them. */
	readonly words: GraphWords;
	readonly #intl: () => IntlShape;

	public constructor({ host, intl, model, perform }: GraphGitOptions) {
		this.activity = new GraphActivity(intl);
		this.host = host;
		this.model = model;
		this.perform = perform;
		this.words = graphWords(intl, (commit) => model.summaries.of(commit)?.subject ?? null);
		this.operations = new GraphOperations(() => model.session, model.repository, this.words);
		this.undo = new GraphUndo(intl, host.notifications, (change) =>
			perform('undo', { change, kind: 'change' }),
		);
		this.#intl = intl;
	}

	public get history(): ReadHistory | null {
		return this.model.state().history;
	}

	public get repository(): string {
		return this.model.repository;
	}

	/** The session the graph reads through now; another one takes over once it closes. */
	public get session(): FileWorkspaceSession {
		return this.model.session;
	}

	public get summary(): GitRepositorySummary | null {
		return this.model.state().summary;
	}

	/**
	 * Asks in a dialog that `describe` gives from the repository as it is then, by `latest` where the
	 * graph may not show that yet; null of it says that what the dialog is about is gone.
	 */
	public async ask<Choices extends object, Other extends string = never>(
		context: ActionExecutionContext,
		choices: Choices,
		describe: (
			view: GraphDialogView,
			chosen: Choices,
			change: Change<Choices>,
		) => GraphDialogContent<Other> | string | null,
		latest: () => ReadHistory | null = () => this.history,
	): Promise<ViewedAnswer<Choices, Other> | null> {
		const history = latest();
		if (history === null) return null;
		const reads = new GraphReads(
			() => this.session.git,
			this.repository,
			this.model.summaries,
			() => this.dialogs.update(),
		);
		const words = graphWords(this.#intl, (commit) => reads.subject(commit));
		const viewOf = (shown: ReadHistory): GraphDialogView => ({
			history: shown,
			place: { repository: this.repository, rules: this.model.state().rules },
			reads,
			summary: this.summary,
			words,
		});
		let view = viewOf(history);
		try {
			const answer = await this.dialogs.ask<Choices, Other>(
				{
					choices,
					describe: (chosen, change) => {
						view = viewOf(latest() ?? view.history);
						return describe(view, chosen, change) ?? words.say(messages.dialogGone);
					},
				},
				context.signal,
			);
			return answer === null ? null : { ...answer, view };
		} finally {
			reads.dispose();
		}
	}

	/** Asks about something done to the branch checked out, which has to stay the same meanwhile. */
	public async askOnBranch<Choices extends object, Other extends string = never>(
		context: ActionExecutionContext,
		choices: Choices,
		describe: (
			view: GraphDialogView & { readonly head: GraphHead },
			chosen: Choices,
			change: Change<Choices>,
		) => GraphDialogContent<Other> | null,
		latest: () => ReadHistory | null = () => this.history,
	): Promise<(ViewedAnswer<Choices, Other> & { readonly head: GraphHead }) | null> {
		const history = latest();
		let head = history === null ? null : headPoint(history);
		if (head === null) return null;
		const { name } = head.reference;
		const answer = await this.ask<Choices, Other>(
			context,
			choices,
			(view, chosen, change) => {
				const now = headPoint(view.history);
				if (now === null) return view.words.say(messages.dialogChangedDetached);
				if (now.reference.name !== name) {
					return view.words.say(messages.dialogChanged, { branch: now.reference.short });
				}
				head = now;
				return describe({ ...view, head: now }, chosen, change);
			},
			latest,
		);
		return answer === null ? null : { ...answer, head };
	}

	/** Has Git make a change, then looks at the repository again. */
	public async run(
		context: ActionExecutionContext,
		mutation: GitMutation,
		activity: GraphActivityKind,
	): Promise<FileResult<unknown>> {
		context.markCommitted();
		try {
			return await this.activity.during(activity, () =>
				this.session.git.run(gitRequestId(), mutation, context.signal),
			);
		} finally {
			this.model.refresh();
		}
	}

	/** Has Git make a change that needs no more than to be told when it fails. */
	public async change(
		context: ActionExecutionContext,
		mutation: GitMutation,
		activity: GraphActivityKind = 'other',
	): Promise<ActionResult<void>> {
		const result = await this.run(context, mutation, activity);
		return result.kind === 'ok' ? COMPLETED : this.settle(result.error);
	}

	/** Has Git make changes in turn until one fails; how many were made, and what came of the last. */
	public async changeEach(
		context: ActionExecutionContext,
		mutations: readonly GitMutation[],
		activity: GraphActivityKind = 'other',
	): Promise<{ readonly made: number; readonly result: ActionResult<void> }> {
		context.markCommitted();
		try {
			return await this.activity.during(activity, async () => {
				for (const [made, mutation] of mutations.entries()) {
					const result = await this.session.git.run(gitRequestId(), mutation, context.signal);
					if (result.kind === 'error') return { made, result: this.settle(result.error) };
				}
				return { made: mutations.length, result: COMPLETED };
			});
		} finally {
			this.model.refresh();
		}
	}

	/** Where `HEAD` is now and which stashes there are, whatever the graph has read. */
	public now(signal: AbortSignal): Promise<FileResult<Pick<GitGraph, 'head' | 'stashes'>>> {
		return this.#readNow(1, signal);
	}

	/**
	 * The branch checked out and another one as they are now. The graph's own history, which knows the
	 * other branches as well, takes over once it shows these two elsewhere than it does yet.
	 */
	public async latestWith(
		name: string,
		signal: AbortSignal,
	): Promise<FileResult<() => ReadHistory>> {
		const result = await this.#readNow(COMPARED_COMMITS, signal, ['HEAD', name]);
		if (result.kind === 'error') return result;
		const read = readHistory(result.value, 'topological');
		const placesIn = (history: ReadHistory | null): string => {
			if (history === null) return '';
			const { branch, commit } = history.graph.head;
			return [branch, commit, history.references.byName.get(name)?.commit].join(' ');
		};
		const shown = placesIn(this.history);
		let older = shown !== placesIn(read);
		return {
			kind: 'ok',
			value: () => {
				const { history } = this;
				if (placesIn(history) !== shown) older = false;
				return older || history === null ? read : history;
			},
		};
	}

	/** Whether these branches and tags still name the commits the graph shows them at. */
	public async areStillThere(
		references: readonly Pick<GraphReference, 'commit' | 'name'>[],
		signal: AbortSignal,
	): Promise<boolean> {
		const result = await this.#readNow(1, signal);
		if (result.kind === 'error') return false;
		const now = new Map(result.value.refs.map(({ commit, name }) => [name, commit]));
		return references.every(({ commit, name }) => now.get(name) === commit);
	}

	/**
	 * Changes the branch checked out, unless it has moved since the person agreed. What is done is told
	 * with a way back; what stops half-way is left to the banner.
	 */
	public async changeHead(
		context: ActionExecutionContext,
		change: HeadChange,
	): Promise<ActionResult<void>> {
		const { activity, head, mutation } = change;
		const before = await this.now(context.signal);
		if (before.kind === 'error') return this.settle(before.error);
		const { head: now, stashes } = before.value;
		if (now.commit !== head.commit || now.branch !== head.reference.name) return this.tellStale();
		const result = await this.run(context, mutation, activity);
		return this.#headChanged(context, { ...change, stashes }, result);
	}

	/** Goes on with an operation in progress, or leaves out the commit it stopped at. */
	public async goOn(
		context: ActionExecutionContext,
		operation: StoppingOperation,
		action: 'continue' | 'skip',
	): Promise<ActionResult<void>> {
		const started = this.operations.started();
		const before = await this.now(context.signal);
		if (before.kind === 'error') return this.settle(before.error);
		this.operations.goesOn();
		const result = await this.run(
			context,
			{ action, op: 'sequence', operation, repository: this.repository },
			'other',
		);
		if (result.kind === 'error') {
			// The banner counts what is left to decide.
			return isStoppedByConflicts(result.error) ? COMPLETED : this.settle(result.error);
		}
		await this.#tellChanged(
			context,
			before.value.stashes,
			started === null ? null : { ...started, mode: 'keep' },
		);
		return COMPLETED;
	}

	/** An operation on the branch checked out, as the banner tells it while it waits half-way. */
	public stopping(
		operation: StoppingOperation,
		{ branch, name }: { readonly branch: string; readonly name: string },
	): Pick<StartedOperation, 'operation' | 'title'> {
		const word = operationWord(operation);
		return { operation, title: this.say(messages.bannerTitle, { branch, name, operation: word }) };
	}

	public say(message: MessageDescriptor, values?: Record<string, number | string>): string {
		return this.words.say(message, values);
	}

	/** Tells something on a card, which may offer another act. */
	public tell(
		message: MessageDescriptor,
		severity: 'error' | 'info' | 'warning',
		values?: Record<string, number | string>,
		offer?: {
			readonly act: GraphActKind;
			readonly label: MessageDescriptor;
			readonly target: GraphActTarget;
			readonly values?: Record<string, number | string> | undefined;
		},
	): ActionResult<void> {
		void this.host.notifications
			.notify({
				...(offer === undefined ? {} : { buttons: [this.say(offer.label, offer.values)] }),
				message: this.say(message, values),
				severity,
			})
			.then((answer) => {
				if (answer.kind === 'chosen' && offer !== undefined) this.perform(offer.act, offer.target);
			});
		return UNCHANGED;
	}

	/** Tells that the repository is no longer as the graph showed it, and shows it as it is. */
	public tellStale(): ActionResult<void> {
		this.model.refresh();
		return this.tell(messages.failureStale, 'warning');
	}

	/** Tells why something did not work, and what to do about it where that is known. */
	public settle(error: FileError): ActionResult<void> {
		if (error.code === 'stale-revision') this.tellStale();
		// What the dialogs let through is still more than one request holds.
		else if (error.code === 'invalid-request') this.tell(messages.failureLong, 'warning');
		else if (error.gitErrorCode === 'operation-in-progress') {
			this.tell(messages.failureOperation, 'warning');
		} else if (error.gitErrorCode === 'force-push-with-lease-rejected') {
			this.tell(messages.failureRemoteMoved, 'warning', undefined, {
				act: 'fetch-prune',
				label: messages.menuFetch,
				target: { kind: 'repository' },
			});
		} else if (isInTheWay(error)) this.#tellInTheWay(error);
		else tellGitFailure(this.host.notifications, this.#intl(), this.session, error);
		return { failure: { code: error.code }, kind: 'failed' };
	}

	public dispose(): void {
		this.dialogs.dispose();
		this.operations.dispose();
		this.undo.dispose();
	}

	#tellInTheWay(error: FileError): void {
		const files = filesInTheWay(error);
		this.tell(
			messages.failureDirty,
			'warning',
			{ count: files.length, files: this.words.list(files.slice(0, NAMED_FILES)) },
			{ act: 'stash', label: messages.menuStash, target: { kind: 'uncommitted' } },
		);
	}

	async #headChanged(
		context: ActionExecutionContext,
		{
			done,
			follows,
			head,
			mutation,
			pauses = false,
			stashes,
			stops,
			undo = 'keep',
		}: HeadChange & Pick<GitGraph, 'stashes'>,
		result: FileResult<unknown>,
	): Promise<ActionResult<void>> {
		const { commit: from, reference } = head;
		const { name: branch, short } = reference;
		const started = stops === null ? null : { ...stops, branch, done, from };
		if (result.kind === 'error') {
			const { error } = result;
			if (isStoppedByConflicts(error)) {
				if (started === null) return this.settle(error);
				this.operations.start(started);
				return COMPLETED;
			}
			if (!isNothingToCommit(error)) return this.settle(error);
			const undoes = mutation.op === 'revert';
			const message = undoes ? messages.failureNothingToUndo : messages.failureNothingToCopy;
			return this.tell(message, 'info', { branch: short });
		}
		if (pauses) {
			// What the person commits is as much in progress as what stopped.
			if (started !== null) this.operations.start(started);
			return COMPLETED;
		}
		await this.#tellChanged(context, stashes, { branch, done, from, mode: undo });
		if (follows !== undefined) {
			const commit = await this.#commitBelow(follows, context.signal);
			if (commit !== null) this.model.goToOnceRead(commit);
		}
		return COMPLETED;
	}

	/** The repository as it is now, with as many of the latest commits that these reach. */
	async #readNow(
		commits: number,
		signal: AbortSignal,
		revisions: readonly string[] = ['HEAD'],
	): Promise<FileResult<GitGraph>> {
		const result = await this.session.git.graph(
			{ commits, repository: this.repository, revisions },
			signal,
		);
		if (result.kind === 'error') return result;
		// Only a request that names an earlier answer is told that nothing changed.
		return result.value.kind === 'graph'
			? { kind: 'ok', value: result.value }
			: { error: { code: 'failed' }, kind: 'error' };
	}

	/** The commit that is this far below the branch's end, counted along first parents. */
	async #commitBelow(depth: number, signal: AbortSignal): Promise<string | null> {
		const result = await this.#readNow(depth + 1, signal);
		if (result.kind === 'error') return null;
		const { graph, index } = readHistory(result.value, 'topological');
		const rows = firstParentsOf(graph.commits, index.rowOf(graph.head.commit ?? ''), depth + 1);
		const row = rows[depth];
		return row === undefined ? null : index.nameOf(row);
	}

	/**
	 * Says that the branch was changed, with a way back, unless it is where it was; and that the
	 * uncommitted changes, which Git set aside meanwhile, did not come back without conflicts.
	 */
	async #tellChanged(
		{ signal }: ActionExecutionContext,
		before: GitGraph['stashes'],
		change: BranchChange | null,
	): Promise<void> {
		const now = await this.now(signal);
		if (now.kind === 'error') return;
		const {
			head: { branch, commit: to },
			stashes: [latest],
		} = now.value;
		// Git deletes the stash it made for a while, unless what is in it did not fit any more.
		const isLeft =
			latest !== undefined &&
			AUTOSTASH.test(latest.message) &&
			before.every(({ commit }) => commit !== latest.commit);
		const aside = isLeft ? latest.commit : null;
		const step =
			change === null || to === null || to === change.from || branch !== change.branch
				? null
				: ({ aside, branch, from: change.from, kind: 'head', mode: change.mode, to } as const);
		const done = change?.done ?? null;
		if (aside === null) {
			if (step !== null && done !== null) this.undo.offer(done, step);
			return;
		}
		const values = { done: done ?? 'none' };
		const target = { kind: 'uncommitted' } as const;
		if (step === null) {
			const show = { act: 'show-changes', label: messages.bannerOpen, target } as const;
			this.tell(messages.asideConflicts, 'warning', values, show);
			return;
		}
		this.undo.offer(this.say(messages.asideConflicts, values), step, {
			label: this.say(messages.bannerOpen),
			run: () => this.perform('show-changes', target),
		});
	}
}
