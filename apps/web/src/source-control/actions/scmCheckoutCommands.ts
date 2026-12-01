import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { FileResult, GitMutation, GitRef } from '../../file-session';
import { scmBranchName } from '../model/scm-git-names';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { SCM_NO_REFS_SKIPPED, scmRefEntries, scmShortCommit } from '../utils/scm-ref-entries';
import { askScmBranchName } from './askScmBranchName';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

type ScmCheckout = Extract<GitMutation, { readonly op: 'checkout' }>;

/** What a row of the Checkout to picker does. */
type ScmCheckoutChoice =
	| { readonly kind: 'branch' | 'branch-from'; readonly name: string }
	| { readonly kind: 'detached' }
	| { readonly kind: 'ref'; readonly ref: GitRef; readonly refs: readonly GitRef[] };

/** The stashing a checkout that would overwrite changes offers. */
interface ScmCheckoutStashing {
	readonly popLatest: ScmGitCommandRun;
	/** Stashes every change, untracked files included, after its questions. */
	readonly stashAll: ScmGitCommandRun;
}

/** Where a branch is created: at HEAD, at what its picker names, or at a commit. */
type ScmBranchStart = 'head' | 'picked' | { readonly commit: string };

interface ScmCheckoutCommands {
	/** Checks out what is named, and tells why it could not. */
	checkOut(context: ActionExecutionContext, checkout: ScmCheckout): Promise<ActionResult<void>>;
	/** Checks out a branch or a tag, or of a remote branch the one that tracks it. */
	checkOutReference(
		context: ActionExecutionContext,
		repository: string,
		reference: Pick<GitRef, 'name' | 'type'>,
	): Promise<ActionResult<void>>;
	/** Creates a branch, checked out, after asking for its name. */
	createBranch(
		context: ActionExecutionContext,
		repository: string,
		branch: { readonly start: ScmBranchStart; readonly typed: string },
	): Promise<ActionResult<void>>;
	readonly runs: Readonly<Record<'branch' | 'branch-from' | 'checkout', ScmGitCommandRun>>;
}

/** The answers to a checkout that would overwrite changes, the primary one first. */
const STASH = 0;
const MIGRATE = 1;
const OVERWRITTEN_ANSWERS = [
	sourceControlMessages.checkoutStash,
	sourceControlMessages.checkoutMigrate,
	sourceControlMessages.checkoutForce,
] as const;

/** The answer to a branch another worktree has checked out. */
const OPEN_WORKTREE_ANSWERS = [sourceControlMessages.openWorktree] as const;

/** What Git says when another worktree has the branch checked out. */
const BRANCH_USED = /'(.*?)' is already (?:checked out|used by worktree) at '(.*?)'/u;

/**
 * What VS Code's checkout of a reference runs: a remote branch checks out the branch that tracks it,
 * or creates one that does.
 */
function checkoutOf(
	repository: string,
	{ name, type }: Pick<GitRef, 'name' | 'type'>,
	refs: readonly GitRef[],
): ScmCheckout {
	const checkout = { detached: false, op: 'checkout', repository, track: false } as const;
	if (type !== 'remote-head') return { ...checkout, revision: name };
	const tracking = refs.find((ref) => ref.type === 'head' && ref.upstream === name);
	return tracking === undefined
		? { ...checkout, revision: name, track: true }
		: { ...checkout, revision: tracking.name };
}

/** VS Code's commands that check out a reference or a new branch. */
export function scmCheckoutCommands(
	git: ScmGitCommandContext,
	{ popLatest, stashAll }: ScmCheckoutStashing,
): ScmCheckoutCommands {
	const { intl, quickInput } = git;

	/** The commands VS Code's picker offers beside the references, which take the text typed. */
	const commandEntries = (name: string): readonly SourceControlPickEntry<ScmCheckoutChoice>[] => {
		const command = (
			id: string,
			label: MessageDescriptor,
			icon: 'add' | 'debug-disconnect',
			value: ScmCheckoutChoice,
		): SourceControlPickEntry<ScmCheckoutChoice> => ({
			icon: { kind: 'product', name: icon },
			id,
			kind: 'item',
			label: intl.formatMessage(label),
			value,
		});
		const messages = sourceControlMessages;
		return [
			command('branch', messages.checkoutCreateBranch, 'add', { kind: 'branch', name }),
			command('branch-from', messages.checkoutCreateBranchFrom, 'add', {
				kind: 'branch-from',
				name,
			}),
			command('detached', messages.checkoutDetached, 'debug-disconnect', { kind: 'detached' }),
		];
	};

	/** The picker of `git.checkout`: its commands come first until text is typed, and always show. */
	const pickCheckout = (context: ActionExecutionContext, repository: string, detached: boolean) =>
		git.pickUntilFailed<ScmCheckoutChoice>(context, (signal, fail) => {
			const reading = git.readRefs(repository, signal).then((result) => {
				if (result.kind === 'ok') return result.value.refs;
				fail(result.error);
				return [];
			});
			return quickInput.pick<ScmCheckoutChoice | null>({
				entries: [],
				placeholder: intl.formatMessage(
					detached
						? sourceControlMessages.checkoutDetachedPick
						: sourceControlMessages.checkoutPick,
				),
				provide: (text, show, providing) => {
					const commands = detached ? [] : commandEntries(text);
					show({ busy: true, entries: commands });
					void reading.then((refs) => {
						if (providing.aborted) return;
						const found = scmRefEntries<ScmCheckoutChoice>(
							{
								intl,
								kinds: detached ? ['head', 'remote-head'] : ['head', 'remote-head', 'tag'],
								refs,
								skipped: detached ? SCM_NO_REFS_SKIPPED : undefined,
								text: text.trim(),
							},
							(ref) => ({ kind: 'ref', ref, refs }),
						);
						const divided =
							found.length > 0 && commands.length > 0 ? [{ kind: 'separator' } as const] : [];
						show({
							entries: text === '' ? [...commands, ...found] : [...found, ...divided, ...commands],
							keepActive: false,
						});
					});
				},
				signal,
			});
		});

	/** Runs a checkout, which shows what it checks out meanwhile. */
	const attempt = (
		context: ActionExecutionContext,
		checkout: ScmCheckout,
	): Promise<FileResult<unknown>> => {
		const { detached, repository, revision } = checkout;
		const label = detached ? scmShortCommit(revision) : revision;
		return git.checkingOut(repository, label, () => git.run(context, checkout));
	};

	/** VS Code's question about a branch another worktree checked out, which offers to open that one. */
	const branchUsed = async (
		context: ActionExecutionContext,
		repository: string,
		values: { readonly branch: string; readonly path: string },
	): Promise<ActionResult<void>> => {
		const { session, worktrees } = git;
		if (worktrees === null) {
			return git.tell(sourceControlMessages.worktreeBranchUsed, 'error', values);
		}
		const answer = await git.ask(
			context,
			intl.formatMessage(sourceControlMessages.worktreeBranchUsed, values),
			OPEN_WORKTREE_ANSWERS,
		);
		if (answer === null) return SCM_GIT_UNCHANGED;
		const { path } = values;
		return worktrees.open({ path, repository, workspaceId: session.workspaceId });
	};

	/**
	 * Runs a checkout; one that would overwrite changes asks as VS Code does: stash them, take them
	 * along, or discard them.
	 */
	const runCheckout = async (
		context: ActionExecutionContext,
		checkout: ScmCheckout,
	): Promise<ActionResult<void>> => {
		const { repository } = checkout;
		const result = await attempt(context, checkout);
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		const { detail, gitErrorCode } = result.error;
		if (gitErrorCode === 'worktree-branch-already-used') {
			const [, branch, path] = BRANCH_USED.exec(detail ?? '') ?? [];
			return branch === undefined || path === undefined
				? git.settle(result.error)
				: branchUsed(context, repository, { branch, path });
		}
		if (gitErrorCode !== 'dirty-work-tree') return git.settle(result.error);
		const answer = await git.ask(
			context,
			intl.formatMessage(sourceControlMessages.checkoutOverwritten),
			OVERWRITTEN_ANSWERS,
		);
		if (answer === null) return SCM_GIT_UNCHANGED;
		if (answer === STASH || answer === MIGRATE) {
			const stashed = await stashAll(context, repository);
			// The checkout already ran and changed nothing, so declining leaves things as they were.
			if (stashed.kind === 'cancelled') return SCM_GIT_UNCHANGED;
			if (stashed.kind !== 'completed') return stashed;
		} else if (!(await git.discardAll(repository))) {
			return SCM_GIT_UNCHANGED;
		}
		const again = await attempt(context, checkout);
		if (again.kind === 'error') return git.settle(again.error);
		return answer === MIGRATE ? popLatest(context, repository) : SCM_GIT_COMPLETED;
	};

	/** VS Code's `_branch`. */
	const createBranch: ScmCheckoutCommands['createBranch'] = async (
		context,
		repository,
		{ start: from, typed },
	) => {
		let start = typeof from === 'string' ? undefined : from.commit;
		if (from === 'picked') {
			const head = git.summaryOf(repository)?.head.commit ?? '';
			const picked = await git.pickLoaded<string>(
				context,
				{ placeholder: intl.formatMessage(sourceControlMessages.branchFromPick) },
				async (signal) => {
					const read = await git.readRefs(repository, signal);
					if (read.kind === 'error') return read;
					const { refs } = read.value;
					const entries = scmRefEntries(
						{ intl, kinds: ['head', 'remote-head', 'tag'], refs },
						({ name }) => name,
					);
					return {
						kind: 'ok',
						value: [
							{
								description: scmShortCommit(head),
								id: 'HEAD',
								kind: 'item',
								label: 'HEAD',
								value: 'HEAD',
							},
							...entries,
						],
					};
				},
			);
			if (picked.kind === 'ended') return picked.result;
			start = picked.value === 'HEAD' ? undefined : picked.value;
		}
		const given = scmBranchName(typed);
		const name = given === '' ? await askScmBranchName(git, repository, context.signal) : given;
		if (name === null) return SCM_GIT_CANCELLED;
		const mutation = { checkout: true, name, op: 'branch-create', repository, start } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/** `git.checkout`, and `git.checkoutDetached` behind its item. */
	const checkoutPicked = async (
		context: ActionExecutionContext,
		repository: string,
		detached: boolean,
	): Promise<ActionResult<void>> => {
		const picked = await pickCheckout(context, repository, detached);
		if (picked.kind === 'ended') return picked.result;
		const choice = picked.value;
		switch (choice.kind) {
			case 'branch':
			case 'branch-from': {
				const start = choice.kind === 'branch' ? 'head' : 'picked';
				return createBranch(context, repository, { start, typed: choice.name });
			}
			case 'detached':
				return checkoutPicked(context, repository, true);
			case 'ref': {
				const { ref, refs } = choice;
				return runCheckout(
					context,
					detached
						? { detached, op: 'checkout', repository, revision: ref.commit, track: false }
						: checkoutOf(repository, ref, refs),
				);
			}
		}
	};

	const checkOut: ScmCheckoutCommands['checkOut'] = async (context, checkout) =>
		git.completed(await attempt(context, checkout));

	return {
		checkOut,
		checkOutReference: async (context, repository, reference) => {
			if (reference.type !== 'remote-head') {
				return checkOut(context, checkoutOf(repository, reference, []));
			}
			const read = await git.readRefs(repository, context.signal);
			return read.kind === 'ok'
				? checkOut(context, checkoutOf(repository, reference, read.value.refs))
				: git.settle(read.error);
		},
		createBranch,
		runs: {
			branch: (context, repository) =>
				createBranch(context, repository, { start: 'head', typed: '' }),
			'branch-from': (context, repository) =>
				createBranch(context, repository, { start: 'picked', typed: '' }),
			checkout: (context, repository) => checkoutPicked(context, repository, false),
		},
	};
}
