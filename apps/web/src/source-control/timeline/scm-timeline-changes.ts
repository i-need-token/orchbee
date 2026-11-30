import type { GitRepositorySummary } from '../../file-session';
import type { ScmResource } from '../model/scm-resource';
import type { ScmWorkspaceState } from '../model/ScmWorkspace';

/** What of a repository its timelines are made of. */
interface RepositoryMark {
	/** The staged changes; null before its first status. */
	readonly index: readonly ScmResource[] | null;
	readonly summary: GitRepositorySummary;
}

/** What of each repository its timelines are made of, by the repository. */
export type ScmTimelineMarks = ReadonlyMap<string, RepositoryMark>;

export function scmTimelineMarks({ repositories }: ScmWorkspaceState): ScmTimelineMarks {
	return new Map(
		repositories.map(({ groups, summary }) => [
			summary.repository,
			{ index: groups?.index ?? null, summary },
		]),
	);
}

function sameIndex(one: RepositoryMark['index'], other: RepositoryMark['index']): boolean {
	if (one === other) return true;
	if (one === null || other === null || one.length !== other.length) return false;
	return one.every((resource, index) => {
		const match = other[index];
		return (
			match !== undefined &&
			resource.path === match.path &&
			resource.status === match.status &&
			resource.original === match.original
		);
	});
}

function sameMark(one: RepositoryMark, other: RepositoryMark): boolean {
	const { head, operation, upstream } = one.summary;
	return (
		sameIndex(one.index, other.index) &&
		(one.summary === other.summary ||
			(head.branch === other.summary.head.branch &&
				head.commit === other.summary.head.commit &&
				operation === other.summary.operation &&
				upstream?.name === other.summary.upstream?.name &&
				upstream?.ahead === other.summary.upstream?.ahead &&
				upstream?.behind === other.summary.upstream?.behind))
	);
}

/** The repositories whose timelines changed, came or went between two looks. */
export function changedScmTimelines(
	before: ScmTimelineMarks,
	after: ScmTimelineMarks,
): readonly string[] {
	const gone = [...before.keys()].filter((repository) => !after.has(repository));
	const changed = [...after].flatMap(([repository, mark]) => {
		const known = before.get(repository);
		return known !== undefined && sameMark(known, mark) ? [] : [repository];
	});
	return [...gone, ...changed];
}
