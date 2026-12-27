import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitMutation } from '../../../file-session';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import {
	describeDeleteTag,
	describeNewTag,
	type DeleteTagChoices,
	type TagChoices,
} from '../describe/change-dialogs';
import { checkedName } from '../describe/graph-dialog-parts';
import { revisionOf, usualRemote } from '../facts/graph-points';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns } from '../types/graph-act';
import { targetPoint } from '../utils/graph-act-targets';

const messages = gitGraphOperationsMessages;

const TAGS = 'refs/tags/';

/** The acts on tags. */
export function tagActs(
	git: GraphGit,
): Pick<GraphActRuns, 'create-tag' | 'delete-tag' | 'push-tag'> {
	const { repository } = git;

	/** What a remote's tag of this name becomes: the one here, or none. */
	const onRemote = (remote: string, name: string, becomes: 'deleted' | 'pushed'): GitMutation => {
		const target = `${TAGS}${name}`;
		return {
			force: 'none',
			op: 'push-refs',
			refs: [becomes === 'pushed' ? { source: target, target } : { target }],
			remote,
			repository,
			setUpstream: false,
		};
	};

	const pushTag = async (
		context: ActionExecutionContext,
		remote: string,
		name: string,
	): Promise<ActionResult<void>> => {
		const result = await git.run(context, onRemote(remote, name, 'pushed'), 'push');
		if (result.kind === 'ok') {
			git.tell(messages.tagPushed, 'info', { name, remote });
			return COMPLETED;
		}
		return result.error.gitErrorCode === 'push-rejected'
			? git.tell(messages.tagTaken, 'warning', { name, remote })
			: git.settle(result.error);
	};

	return {
		'create-tag': async (context, target) => {
			const remote = git.history === null ? null : usualRemote(git.history);
			const answer = await git.ask<TagChoices>(
				context,
				{ message: '', name: '', push: false },
				(view, choices, change) => {
					const point = targetPoint(view.history, target);
					return point === null ? null : describeNewTag(view, point, remote, choices, change);
				},
			);
			const point = answer === null ? null : targetPoint(answer.view.history, target);
			if (answer === null || point === null) return CANCELLED;
			const { choices, view } = answer;
			const { name } = checkedName(view, 'tag', choices.name);
			const message = choices.message.trim();
			const created = await git.change(context, {
				message: message === '' ? undefined : message,
				name,
				op: 'tag-create',
				repository,
				target: revisionOf(view.history, point),
			});
			return created === COMPLETED && choices.push && remote !== null
				? pushTag(context, remote, name)
				: created;
		},
		'delete-tag': async (context, target) => {
			const remote = git.history === null ? null : usualRemote(git.history);
			const answer = await git.ask<DeleteTagChoices>(
				context,
				{ remote: false },
				(view, choices, change) => {
					const point = targetPoint(view.history, target);
					const reference = point?.reference ?? null;
					return point === null || reference === null
						? null
						: describeDeleteTag(view, { ...point, reference }, remote, choices, change);
				},
			);
			const tag =
				answer === null ? null : (targetPoint(answer.view.history, target)?.reference ?? null);
			if (answer === null || tag === null) return CANCELLED;
			const { commit, object, short: name } = tag;
			const deleted = await git.change(context, { name, op: 'tag-delete', repository });
			if (deleted !== COMPLETED) return deleted;
			const there = answer.choices.remote ? remote : null;
			const gone =
				there !== null &&
				(await git.change(context, onRemote(there, name, 'deleted'), 'push')) === COMPLETED;
			git.undo.offer(git.say(messages.tagDeleteDone, { name }), {
				kind: 'runs',
				mutations: [
					// What a tag with a message holds is an object of its own.
					{ name, op: 'tag-create', repository, target: object ?? commit },
					...(gone ? [onRemote(there, name, 'pushed')] : []),
				],
			});
			return COMPLETED;
		},
		'push-tag': async (context, target) => {
			const { history } = git;
			const usual = history === null ? null : usualRemote(history);
			const remote = target.kind === 'send' ? target.remote : usual;
			const tag = history === null ? null : (targetPoint(history, target)?.reference ?? null);
			return remote === null || tag === null ? UNCHANGED : pushTag(context, remote, tag.short);
		},
	};
}
