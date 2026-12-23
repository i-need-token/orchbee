import { gitGraphOperationsMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import { formatGraphTime } from '../../utils/graph-time';
import type { GraphPoint } from '../facts/graph-points';
import { shortCommit } from '../utils/shortCommit';

/** How long a subject may be within a sentence. */
const SUBJECT = 56;

/**
 * A space beside a full-width mark, or a second one: a name has one on each side where a language sets
 * it off from its characters, whatever it stands beside.
 */
const LOOSE_SPACE = / +(?=[ …，。；：！？、）”])|(?<=[（“]) +/gu;
const LETTERS = /^\p{L}+$/u;

type GraphWordValues = Readonly<Record<string, number | string>>;

/** The words an act is told in, with the commits and branches it is about named as people know them. */
export interface GraphWords {
	/** A commit by its subject, or by its short name while that is not known. */
	commit(commit: string): string;
	list(names: readonly string[]): string;
	/** A branch or tag by its name, any other commit as `commit` names it. */
	point(point: Pick<GraphPoint, 'commit' | 'reference'>): string;
	/** A branch, tag or commit by the name given. */
	name(name: string): string;
	say(message: MessageDescriptor, values?: GraphWordValues): string;
	time(timeMs: number): string;
}

/** A subject short enough for a sentence. */
function shortSubject(subject: string): string {
	const letters = [...subject];
	return letters.length <= SUBJECT
		? subject
		: `${letters
				.slice(0, SUBJECT - 1)
				.join('')
				.trimEnd()}…`;
}

export function graphWords(
	intl: () => IntlShape,
	subjectOf: (commit: string) => string | null,
): GraphWords {
	const say: GraphWords['say'] = (message, values) =>
		intl().formatMessage(message, values).replace(LOOSE_SPACE, '').trim();
	// Not trimmed: the spaces around it belong to the sentence it goes into.
	const name = (text: string): string =>
		intl().formatMessage(gitGraphOperationsMessages.referenceName, { name: text });
	const commitName = (commit: string): string => {
		const subject = subjectOf(commit);
		return subject === null || subject === ''
			? name(shortCommit(commit))
			: intl().formatMessage(gitGraphOperationsMessages.commitName, {
					subject: shortSubject(subject),
				});
	};
	return {
		commit: commitName,
		list: (names) =>
			intl()
				.formatListToParts(names, { type: 'conjunction' })
				// A word that joins names without spaces of its own is set off from them.
				.map(({ type, value }) =>
					type === 'literal' && LETTERS.test(value) ? ` ${value} ` : value,
				)
				.join(''),
		name,
		point: ({ commit, reference }) =>
			reference === null ? commitName(commit) : name(reference.short),
		say,
		time: (timeMs) => formatGraphTime(intl(), timeMs, Date.now()),
	};
}
