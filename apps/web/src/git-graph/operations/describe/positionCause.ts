import { gitGraphOperationsMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { GraphWords } from './graphWords';

const messages = gitGraphOperationsMessages;

/** What moved a branch, by how Git's record of it starts, which is English in every language. */
const CAUSES: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^commit \(amend\)/u, messages.positionAmend],
	[/^commit \(cherry-pick\)|^cherry-pick/u, messages.positionPick],
	[/^commit/u, messages.positionCommit],
	[/^revert/u, messages.positionRevert],
	[/^pull/u, messages.positionPull],
	[/^rebase/u, messages.positionRebase],
	[/^reset:|^branch: Reset to/iu, messages.positionReset],
	[/^branch: Created|^clone:/iu, messages.positionCreate],
	[/^branch: renamed/iu, messages.positionRename],
	[/^fetch/u, messages.positionFetch],
];

const MERGED = /^merge (?<name>\S+):/u;

/** What moved a branch, in plain words; Git's own where a program wrote something else. */
export function positionCause(words: GraphWords, message: string): string {
	const name = MERGED.exec(message)?.groups?.['name'];
	if (name !== undefined) return words.say(messages.positionMerge, { name });
	const cause = CAUSES.find(([pattern]) => pattern.test(message))?.[1];
	return cause === undefined ? message : words.say(cause);
}
