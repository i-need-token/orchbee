import {
	createTypedActionRuntime,
	type ActionAvailability,
	type ActionDisposable,
	type ActionInvocationSource,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { gitGraphOperationsMessages, sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import { runWithSessionKept } from '../../source-control';
import type { GitGraphModel } from '../model/GitGraphModel';
import type { GitGraphHost } from '../types/git-graph-host';
import type { GraphMenuGroup, GraphMenuTarget } from '../types/graph-menu';
import { applyActs } from './acts/applyActs';
import { branchActs } from './acts/branchActs';
import { changeActs } from './acts/changeActs';
import { joinActs } from './acts/joinActs';
import { moveActs } from './acts/moveActs';
import { openActs } from './acts/openActs';
import { operationActs } from './acts/operationActs';
import { graphActId, registerGraphActs, type GraphActCatalog } from './acts/graph-act-registration';
import { remoteActs } from './acts/remoteActs';
import { rewriteActs } from './acts/rewriteActs';
import { switchActs } from './acts/switchActs';
import { tagActs } from './acts/tagActs';
import { dropMenu } from './dropMenu';
import { upstreamOf } from './facts/graph-points';
import { graphActAvailability, type GraphActGround } from './facts/graphActAvailability';
import type { GraphActivity } from './GraphActivity';
import type { GraphDialogs } from './GraphDialogs';
import { GraphGit } from './GraphGit';
import { graphMenu } from './graphMenu';
import type { GraphOperations } from './GraphOperations';
import type { GraphActKind, GraphActRuns, GraphActTarget } from './types/graph-act';
import type { GraphActAvailability } from './types/graph-act-availability';

const messages = gitGraphOperationsMessages;

/** Something the view shows as it changes. */
type Shown<Store extends { readonly state: unknown; readonly subscribe: unknown }> = Pick<
	Store,
	'state' | 'subscribe'
>;

interface GitGraphCommandsOptions {
	readonly host: GitGraphHost;
	/** Read each time something is worded: the language can change while the commands live. */
	readonly intl: () => IntlShape;
	readonly model: GitGraphModel;
}

const REPOSITORY: GraphActTarget = { kind: 'repository' };

/** Why a repository without a remote cannot do what its buttons say. */
const NO_REMOTES = new Map([
	['fetch', sourceControlMessages.remoteFetchNoRemotes],
	['pull', sourceControlMessages.remotePullNoRemotes],
	['push', sourceControlMessages.remotePushNoRemotes],
]);

/**
 * What a person can do to a repository from its graph: the menus, the toolbar's buttons, the dialog
 * that asks and the banner of an operation in progress. Each act is an Action while this lives.
 */
export class GitGraphCommands {
	/** What Git does now, in words; null while it does nothing. */
	readonly activity: Shown<GraphActivity>;
	readonly dialog: Shown<GraphDialogs>;
	/** The operation in progress, for the banner; null while there is none. */
	readonly operation: Shown<GraphOperations>;
	readonly #git: GraphGit;
	readonly #model: GitGraphModel;
	readonly #registration: ActionDisposable;
	readonly #scope: GitGraphHost['actionScope'];
	readonly #stop: () => void;
	readonly #typed: TypedActionRuntime<GraphActCatalog>;

	public constructor({ host, intl, model }: GitGraphCommandsOptions) {
		this.#model = model;
		this.#scope = host.actionScope;
		this.#typed = createTypedActionRuntime<GraphActCatalog>(host.actionRuntime);
		const git = new GraphGit({
			host,
			intl,
			model,
			perform: (act, target) => this.#performOrTell(act, target, 'button'),
		});
		this.#git = git;
		this.activity = git.activity;
		this.dialog = git.dialogs;
		this.operation = git.operations;
		const switches = switchActs(git);
		const runs: GraphActRuns = {
			...applyActs(git),
			...branchActs(git),
			...changeActs(git),
			...joinActs(git),
			...moveActs(git),
			...openActs(git),
			...operationActs(git),
			...remoteActs(git, switches.switch),
			...rewriteActs(git),
			...switches,
			...tagActs(git),
		};
		this.#registration = registerGraphActs(this.#typed, this.#scope, {
			availability: (act, { repository, target }) =>
				repository === model.repository
					? this.#actionAvailability(act, target)
					: { kind: 'hidden' },
			kept: (run) => runWithSessionKept(host.gitSessions, model.session, run),
			runs,
		});
		let { history, summary } = model.state();
		git.operations.update(summary);
		this.#stop = model.subscribe(() => {
			const now = model.state();
			if (now.history === history && now.summary === summary) return;
			if (now.summary !== summary) git.operations.update(now.summary);
			if (now.history !== history && now.history !== null) git.undo.watch(now.history);
			({ history, summary } = now);
			git.dialogs.update();
		});
	}

	/**
	 * The menu of a part of the graph; empty where nothing can be done to it. `view` are the rows of a
	 * branch's menu about how the graph shows it, which stand after its acts.
	 */
	public menu(target: GraphMenuTarget, view: GraphMenuGroup = []): readonly GraphMenuGroup[] {
		const ground = this.#ground();
		if (ground === null) return [];
		const options = {
			availability: (act: GraphActKind, on: GraphActTarget) =>
				graphActAvailability(ground, act, on),
			ground,
			run: (act: GraphActKind, on: GraphActTarget) => this.#perform(act, on, 'context-menu'),
			view,
			words: this.#git.words,
		};
		if (target.kind === 'drop') return dropMenu(options, target);
		const [only, ...others] = target.kind === 'commits' ? target.commits : [];
		const single = only === undefined || others.length > 0;
		return graphMenu(options, single ? target : { commit: only, kind: 'commit' });
	}

	/** Switches to a branch, or goes to the working tree that has it. */
	public switchTo(reference: string): void {
		const target: GraphActTarget = { kind: 'reference', name: reference };
		const place = this.#availability('show-place', target).kind;
		this.#performOrTell(place === 'enabled' ? 'show-place' : 'switch', target, 'pointer');
	}

	public fetch(): void {
		this.#performOrTell('fetch', REPOSITORY, 'button');
	}

	public pull(): void {
		this.#performOrTell('pull', REPOSITORY, 'button');
	}

	public push(): void {
		this.#performOrTell('push', REPOSITORY, 'button');
	}

	/** Shows where the conflicts of the operation in progress are resolved. */
	public openConflicts(): void {
		this.#performOrTell('show-changes', { kind: 'uncommitted' }, 'button');
	}

	/** Goes on with the operation in progress. */
	public continue(): void {
		this.#performOrTell('continue', REPOSITORY, 'button');
	}

	/** Goes on with it without the commit it stopped at. */
	public skip(): void {
		this.#performOrTell('skip', REPOSITORY, 'button');
	}

	/** Asks whether to give it up. */
	public abort(): void {
		this.#performOrTell('abort', REPOSITORY, 'button');
	}

	/** Puts text on the clipboard, and says whether it got there. */
	public readonly copy = (text: string): Promise<boolean> => this.#git.host.copyText(text);

	public dispose(): void {
		this.#stop();
		this.#registration.dispose();
		this.#git.dispose();
	}

	#ground(): GraphActGround | null {
		const { away, history, live, summary } = this.#model.state();
		if (history === null) return null;
		const { host } = this.#git;
		return {
			away: away !== null,
			history,
			live,
			opens: { links: host.openLink !== null, worktrees: host.worktrees !== null },
			places: host.places(),
			summary,
		};
	}

	#availability(act: GraphActKind, target: GraphActTarget): GraphActAvailability {
		const ground = this.#ground();
		return ground === null ? { kind: 'hidden' } : graphActAvailability(ground, act, target);
	}

	#actionAvailability(act: GraphActKind, target: GraphActTarget): ActionAvailability {
		const able = this.#availability(act, target);
		return able.kind === 'disabled'
			? { kind: 'disabled', reason: { ...able.reason, values: able.values } }
			: able;
	}

	#perform(act: GraphActKind, target: GraphActTarget, source: ActionInvocationSource): void {
		const { repository } = this.#model;
		this.#typed.execute(graphActId(act), { repository, target }, { scope: this.#scope, source });
	}

	/** For a button that does not know whether it can do its work now: it says why it cannot. */
	#performOrTell(act: GraphActKind, target: GraphActTarget, source: ActionInvocationSource): void {
		const able = this.#availability(act, target);
		if (able.kind === 'disabled') this.#tellRefusal(act, able);
		else this.#perform(act, target, source);
	}

	#tellRefusal(
		act: GraphActKind,
		{ reason, values }: Extract<GraphActAvailability, { kind: 'disabled' }>,
	): void {
		const git = this.#git;
		const noRemotes = reason === messages.refusedNoRemote ? NO_REMOTES.get(act) : undefined;
		const { history } = this.#model.state();
		const current = history?.references.current ?? null;
		const upstream = history === null || current === null ? null : upstreamOf(history, current);
		if (noRemotes !== undefined) {
			git.tell(noRemotes, 'info');
		} else if (upstream !== null && reason === messages.refusedUpToDate) {
			git.tell(messages.pushNothing, 'info', { upstream: upstream.short });
		} else if (upstream !== null && reason === messages.refusedPullFirst) {
			git.tell(
				messages.failureBehind,
				'info',
				{ upstream: upstream.short },
				{ act: 'pull', label: messages.pushPull, target: REPOSITORY },
			);
		} else {
			git.tell(messages.refusedSentence, 'info', { reason: git.say(reason, values) });
		}
	}
}
