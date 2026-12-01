import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';

import { scmRefName } from '../model/scm-git-names';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import { SCM_NO_REFS_SKIPPED, scmRefEntries, scmShortCommit } from '../utils/scm-ref-entries';
import { scmRemoteEntries } from '../utils/scmRemoteEntries';
import { SCM_GIT_CANCELLED, type ScmGitCommandRun } from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

interface ScmTagCommands {
	/** Creates a tag at a commit, or at HEAD without one, after asking for its name and message. */
	createTag(
		context: ActionExecutionContext,
		repository: string,
		target?: string,
	): Promise<ActionResult<void>>;
	deleteTag(
		context: ActionExecutionContext,
		repository: string,
		name: string,
	): Promise<ActionResult<void>>;
	readonly runs: Readonly<
		Record<'create-tag' | 'delete-remote-tag' | 'delete-tag', ScmGitCommandRun>
	>;
}

/** VS Code's commands that create and delete tags. */
export function scmTagCommands(git: ScmGitCommandContext): ScmTagCommands {
	const { intl, quickInput, session } = git;

	/** `git.createTag`: an annotated tag, or a lightweight one without a message. */
	const createTag: ScmTagCommands['createTag'] = async (context, repository, target) => {
		const { signal } = context;
		const named = await quickInput.input({
			ignoreFocusOut: true,
			placeholder: intl.formatMessage(sourceControlMessages.tagName),
			prompt: intl.formatMessage(sourceControlMessages.tagNamePrompt),
			signal,
		});
		const name = named.kind === 'accepted' ? scmRefName(named.value) : '';
		if (name === '') return SCM_GIT_CANCELLED;
		const described = await quickInput.input({
			ignoreFocusOut: true,
			placeholder: intl.formatMessage(sourceControlMessages.tagMessage),
			prompt: intl.formatMessage(sourceControlMessages.tagMessagePrompt),
			signal,
		});
		// Dismissing the message still creates the tag, without one, as in VS Code.
		const message =
			described.kind === 'accepted' && described.value !== '' ? described.value : undefined;
		if (signal.aborted) return SCM_GIT_CANCELLED;
		const mutation = { message, name, op: 'tag-create', repository, target } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	const deleteTag: ScmTagCommands['deleteTag'] = async (context, repository, name) => {
		const mutation = { name, op: 'tag-delete', repository } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/** `git.deleteTag`. */
	const deletePicked: ScmGitCommandRun = async (context, repository) => {
		const picked = await git.pickLoaded<string>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.tagDeletePick) },
			async (signal) => {
				const read = await git.readRefs(repository, signal);
				if (read.kind === 'error') return read;
				const { refs } = read.value;
				const tags = scmRefEntries<string | null>(
					{ intl, kinds: ['tag'], refs, skipped: SCM_NO_REFS_SKIPPED },
					({ name }) => name,
				);
				return {
					kind: 'ok',
					value: tags.length === 0 ? [git.sayingEntry(sourceControlMessages.tagNone)] : tags,
				};
			},
		);
		return picked.kind === 'ended' ? picked.result : deleteTag(context, repository, picked.value);
	};

	/** `git.deleteRemoteTag`: deletes a tag at the only remote, or at the one picked. */
	const deleteRemoteTag: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		const pushable = remotes.value.filter(({ pushUrl }) => pushUrl !== null);
		const [only, ...others] = pushable;
		if (only === undefined) return git.tell(sourceControlMessages.remotePushNoRemotes, 'error');
		let remote = only.name;
		if (others.length > 0) {
			const outcome = await quickInput.pick({
				entries: scmRemoteEntries(pushable),
				placeholder: intl.formatMessage(sourceControlMessages.tagDeleteRemoteFrom),
				signal: context.signal,
			});
			if (outcome.kind === 'cancelled') return SCM_GIT_CANCELLED;
			remote = outcome.value;
		}
		const picked = await git.pickLoaded<string>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.tagDeleteRemotePick) },
			async (signal) => {
				const request = { remote, repository, requestId: gitRequestId() };
				const tags = await session.git.remoteTags(request, signal);
				if (tags.kind === 'error') return tags;
				const entries = tags.value.map(
					({ commit, name }): SourceControlPickEntry<string | null> => ({
						description: intl.formatMessage(sourceControlMessages.tagRemoteAt, {
							commit: scmShortCommit(commit),
						}),
						icon: { kind: 'product', name: 'tag' },
						id: name,
						kind: 'item',
						label: name,
						value: name,
					}),
				);
				return {
					kind: 'ok',
					value:
						entries.length === 0
							? [git.sayingEntry(sourceControlMessages.tagRemoteNone, { remote })]
							: entries,
				};
			},
		);
		if (picked.kind === 'ended') return picked.result;
		const mutation = {
			name: picked.value,
			op: 'tag-delete-remote',
			remote,
			repository,
		} as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	return {
		createTag,
		deleteTag,
		runs: {
			'create-tag': (context, repository) => createTag(context, repository),
			'delete-remote-tag': deleteRemoteTag,
			'delete-tag': deletePicked,
		},
	};
}
