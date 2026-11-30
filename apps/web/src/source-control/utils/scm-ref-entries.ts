import { sourceControlMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import type { GitRef, GitRepositorySummary } from '../../file-session';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { scmRelativeTime } from './scmRelativeTime';

/** How many characters of a commit VS Code shows. */
const SHORT_COMMIT = 7;

/** VS Code's icon and separator for each kind of reference. */
const KINDS = {
	head: { icon: 'git-branch', title: sourceControlMessages.refsBranches },
	'remote-head': { icon: 'cloud', title: sourceControlMessages.refsRemoteBranches },
	tag: { icon: 'tag', title: sourceControlMessages.refsTags },
} as const satisfies Record<
	GitRef['type'],
	{ readonly icon: ProductIconName; readonly title: MessageDescriptor }
>;

/** The reference VS Code's pickers leave out, which names the remote's default branch again. */
const REMOTE_HEAD = 'origin/HEAD';
const SKIPPED: ReadonlySet<string> = new Set([REMOTE_HEAD]);
const NONE: ReadonlySet<string> = new Set();

export function scmShortCommit(commit: string): string {
	return commit.slice(0, SHORT_COMMIT);
}

/** VS Code's description and detail of a reference: how far it is from its upstream, and its commit. */
function scmRefDescription(intl: IntlShape, ref: GitRef, nowMs: number): string {
	const commit = scmShortCommit(ref.commit);
	const { details, tracking } = ref;
	if (details === null) {
		switch (ref.type) {
			case 'head':
				return commit;
			case 'remote-head':
				return intl.formatMessage(sourceControlMessages.refRemoteBranchAt, { commit });
			case 'tag':
				return intl.formatMessage(sourceControlMessages.refTagAt, { commit });
		}
	}
	const parts = [
		tracking === null ? '' : `${tracking.behind}↓ ${tracking.ahead}↑`,
		scmRelativeTime(intl, details.commitTimeMs, nowMs),
		details.authorName,
		commit,
		details.subject,
	];
	return parts.filter((part) => part !== '').join(' • ');
}

interface ScmRefEntriesOptions {
	readonly intl: IntlShape;
	/** The kinds of references listed, in this order. */
	readonly kinds: readonly GitRef['type'][];
	readonly refs: readonly GitRef[];
	/** The names of references left out; absent, VS Code's `origin/HEAD`. */
	readonly skipped?: ReadonlySet<string> | undefined;
	/** Lists only the references whose names hold this text, in any case. */
	readonly text?: string | undefined;
}

/** References as VS Code's pickers list them, each kind under its separator. */
export function scmRefEntries<Value>(
	{ intl, kinds, refs, skipped = SKIPPED, text = '' }: ScmRefEntriesOptions,
	valueOf: (ref: GitRef) => Value,
): readonly SourceControlPickEntry<Value>[] {
	const now = Date.now();
	const sought = text.toLowerCase();
	return kinds.flatMap((kind): readonly SourceControlPickEntry<Value>[] => {
		const { icon, title } = KINDS[kind];
		const listed = refs.filter(
			({ name, type }) =>
				type === kind && !skipped.has(name) && name.toLowerCase().includes(sought),
		);
		if (listed.length === 0) return [];
		return [
			{ kind: 'separator', label: intl.formatMessage(title) },
			...listed.map(
				(ref): SourceControlPickEntry<Value> => ({
					description: scmRefDescription(intl, ref, now),
					icon: { kind: 'product', name: icon },
					id: `${kind}:${ref.name}`,
					kind: 'item',
					label: ref.name,
					value: valueOf(ref),
				}),
			),
		];
	});
}

/** The names a picker of other branches leaves out: the current branch's and its upstream's. */
export function scmOtherRefsSkipped({ head, upstream }: GitRepositorySummary): ReadonlySet<string> {
	const skipped = new Set(SKIPPED);
	if (head.branch !== null) skipped.add(head.branch);
	if (upstream !== null) skipped.add(upstream.name);
	return skipped;
}

/** Leaves nothing out, as the picker of a detached checkout, which lists `origin/HEAD` too. */
export const SCM_NO_REFS_SKIPPED = NONE;
