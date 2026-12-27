import { gitGraphOperationsMessages } from '@orchbee/i18n';

import { scmBranchName } from '../../../source-control';
import type { GraphReference } from '../../model/graphReferences';
import type { PushState } from '../facts/push-state';
import type { GraphDialogContent } from '../types/graph-dialog';
import { gitCommand, MISSING_NAME } from './git-command-line';
import { commitsBlock, type GraphDialogView } from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

export interface PublishChoices {
	readonly name: string;
	readonly remote: string;
}

/** Making a branch on a remote for one that has none there. */
export function describePublish(
	view: GraphDialogView,
	branch: GraphReference,
	{ name, remote }: PublishChoices,
	change: (changed: Partial<PublishChoices>) => void,
): GraphDialogContent {
	const { history, words } = view;
	const { distances, graph, references } = history;
	const wanted = scmBranchName(name);
	const existing = references.all.find(
		(reference) => reference.remote === remote && reference.local === wanted,
	);
	// A push only ever adds to what the remote has under the name.
	const adds =
		existing !== undefined && distances.between(existing.commit, branch.commit)?.ahead === 0;
	const becomes =
		wanted === name.trim() ? undefined : words.say(messages.nameBecomes, { name: wanted });
	return {
		blocks: [
			...(graph.remotes.length > 1
				? [
						{
							id: 'remote',
							kind: 'choice' as const,
							label: words.say(messages.publishRemote),
							onChange: (value: string) => change({ remote: value }),
							options: graph.remotes.map((each) => ({ label: each.name, value: each.name })),
							value: remote,
						},
					]
				: []),
			{
				hint: adds ? words.say(messages.publishAdds, { name: existing.short }) : becomes,
				id: 'name',
				kind: 'text',
				label: words.say(messages.publishName, { remote }),
				missing: wanted === '' ? words.say(messages.nameEmpty) : undefined,
				onChange: (value) => change({ name: value }),
				problem:
					existing === undefined || adds
						? undefined
						: words.say(messages.publishOther, { name: existing.short }),
				value: name,
			},
		],
		command: gitCommand(
			'push',
			'--set-upstream',
			remote,
			wanted === branch.short ? wanted : `${branch.short}:${wanted === '' ? MISSING_NAME : wanted}`,
		),
		primary: { label: words.say(messages.publishSubmit) },
		summary: words.say(messages.publishSummary, { branch: branch.short }),
		title: words.say(messages.publishTitle, { branch: branch.short }),
	};
}

/** What a branch that went another way than its remote one can do. */
export type ApartAnswer = 'force' | 'pull' | 'switch';

/**
 * A branch and the remote one it follows that both have commits of their own: which ones a force push
 * would throw away, and the way to keep them. Where the remote ones are only earlier versions of the
 * branch's own, the force push is what a person wants.
 */
export function describeApart(
	view: GraphDialogView,
	branch: GraphReference,
	{ behind, upstream }: Extract<PushState, { kind: 'followed' }>,
	rewritten: boolean,
): GraphDialogContent<ApartAnswer> {
	const { history, words } = view;
	const names = { branch: branch.short, upstream: upstream.short };
	const count = behind.length;
	const here = history.references.current === branch;
	const force = {
		destructive: true,
		id: 'force' as const,
		label: words.say(messages.pushForce),
	};
	const commits = commitsBlock(
		view,
		behind.map((row) => history.index.nameOf(row)),
		{ id: 'commits', text: words.say(messages.dialogCommits), tone: 'plain' },
	);
	const target =
		upstream.local === branch.short ? branch.short : `${branch.short}:${upstream.local}`;
	const command = gitCommand('push', '--force-with-lease', upstream.remote, target);
	if (rewritten) {
		return {
			blocks: [commits],
			command,
			others: [{ id: 'pull', label: words.say(messages.pushPullAnyway) }],
			primary: { ...force, destructive: false },
			summary: words.say(messages.pushRewrittenSummary, names),
			title: words.say(messages.pushRewrittenTitle, names),
		};
	}
	return {
		blocks: [commits],
		command: here ? gitCommand('pull') : gitCommand('checkout', branch.short),
		others: [force],
		primary: here
			? { id: 'pull', label: words.say(messages.pushPullFirst) }
			: { id: 'switch', label: words.say(messages.switchTo, { name: branch.short }) },
		summary: words.say(here ? messages.pushSummary : messages.pushSwitchSummary, {
			...names,
			count,
		}),
		title: words.say(messages.pushTitle, { ...names, count }),
	};
}
