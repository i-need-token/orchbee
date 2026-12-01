import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';

import { scmRefName } from '../model/scm-git-names';
import { scmRemoteEntries } from '../utils/scmRemoteEntries';
import { SCM_GIT_CANCELLED, SCM_GIT_COMPLETED, type ScmGitCommandRun } from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/** What adding a remote came to: the remote's name, or what the command reports without one. */
type ScmAddedRemote =
	| { readonly kind: 'added'; readonly name: string }
	| { readonly kind: 'ended'; readonly result: ActionResult<void> };

interface ScmRemoteListCommands {
	/** `git.addRemote`, for the commands that go on with the remote. */
	readonly addRemote: (
		context: ActionExecutionContext,
		repository: string,
	) => Promise<ScmAddedRemote>;
	readonly runs: Readonly<Record<'add-remote' | 'remove-remote', ScmGitCommandRun>>;
}

/** VS Code's commands that change which remotes a repository has. */
export function scmRemoteListCommands(git: ScmGitCommandContext): ScmRemoteListCommands {
	const { intl, quickInput } = git;

	/** Asks for a URL and a name, adds the remote and fetches from it. */
	const addRemote = async (
		context: ActionExecutionContext,
		repository: string,
	): Promise<ScmAddedRemote> => {
		const { signal } = context;
		const remotes = await git.readRemotes(repository, signal);
		if (remotes.kind === 'error') return { kind: 'ended', result: git.settle(remotes.error) };
		const typed = await quickInput.pick<string>({
			entries: [],
			placeholder: intl.formatMessage(sourceControlMessages.remoteUrl),
			provide: (text, show) => {
				const label = intl.formatMessage(sourceControlMessages.remoteAddFromUrl);
				show({
					entries:
						text === '' ? [] : [{ description: text, id: 'url', kind: 'item', label, value: text }],
				});
			},
			signal,
		});
		const url = typed.kind === 'accepted' ? typed.value.trim() : '';
		if (url === '') return { kind: 'ended', result: SCM_GIT_CANCELLED };
		const taken = new Set(remotes.value.map(({ name }) => name));
		const ask = (refused: boolean) =>
			quickInput.input({
				ignoreFocusOut: true,
				placeholder: intl.formatMessage(sourceControlMessages.remoteName),
				prompt: intl.formatMessage(sourceControlMessages.remoteNamePrompt),
				signal,
				validate: async (value) => {
					if (value === '' && !refused) return null;
					if (scmRefName(value) === '') {
						const message = intl.formatMessage(sourceControlMessages.remoteNameInvalid);
						return { message, severity: 'error' };
					}
					if (!taken.has(value)) return null;
					const message = intl.formatMessage(sourceControlMessages.remoteNameExists, {
						remote: value,
					});
					return { message, severity: 'error' };
				},
			});
		// VS Code finds no fault with a name nobody typed until Enter.
		let named = await ask(false);
		if (named.kind === 'accepted' && named.value === '') named = await ask(true);
		const name = named.kind === 'accepted' ? scmRefName(named.value) : '';
		if (name === '') return { kind: 'ended', result: SCM_GIT_CANCELLED };
		const adding = { name, op: 'remote-add', repository, url } as const;
		const added = await git.run(context, adding, 'running');
		if (added.kind === 'error') return { kind: 'ended', result: git.settle(added.error) };
		const remote = { kind: 'named', name } as const;
		const fetching = { background: false, op: 'fetch', prune: false, remote, repository } as const;
		const fetched = await git.run(context, fetching);
		return fetched.kind === 'error'
			? { kind: 'ended', result: git.settle(fetched.error) }
			: { kind: 'added', name };
	};

	/** `git.removeRemote`. */
	const removeRemote: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) return git.tell(sourceControlMessages.remoteNone, 'error');
		const outcome = await quickInput.pick({
			entries: scmRemoteEntries(remotes.value),
			placeholder: intl.formatMessage(sourceControlMessages.remoteRemovePick),
			signal: context.signal,
		});
		if (outcome.kind === 'cancelled') return SCM_GIT_CANCELLED;
		const mutation = { name: outcome.value, op: 'remote-remove', repository } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	return {
		addRemote,
		runs: {
			'add-remote': async (context, repository) => {
				const added = await addRemote(context, repository);
				return added.kind === 'ended' ? added.result : SCM_GIT_COMPLETED;
			},
			'remove-remote': removeRemote,
		},
	};
}
