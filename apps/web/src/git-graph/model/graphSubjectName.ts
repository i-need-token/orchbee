import type { GraphSubject } from './graphSubject';

/** Tells what the details are about from what they were about, though the history was read again. */
export function graphSubjectName(subject: GraphSubject): string {
	switch (subject.kind) {
		case 'commit':
			return subject.commit;
		case 'commits': {
			// Their files are those between the two at the ends, however many there are.
			const { commits } = subject;
			return `${commits[0] ?? ''} ${commits.length} ${commits.at(-1) ?? ''}`;
		}
		case 'comparison':
			return `${subject.comparison.from}..${subject.comparison.to ?? ''}`;
		case 'stash':
			return subject.stash.commit;
		case 'uncommitted':
			return subject.kind;
		case 'worktree':
			return subject.worktree.path;
	}
}
