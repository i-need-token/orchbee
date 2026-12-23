import type { GitMutation } from '../../../file-session';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { upstreamOf } from '../facts/graph-points';

interface BranchReturn {
	readonly branch: GitMutation;
	/** Has it follow its remote branch again; none where that was gone before. */
	readonly upstream: readonly GitMutation[];
}

/** What brings back a branch as it was before it was deleted. */
export function branchReturn(
	repository: string,
	history: ReadHistory,
	reference: GraphReference,
): BranchReturn {
	const { commit: start, short: name } = reference;
	const upstream = upstreamOf(history, reference)?.name;
	return {
		branch: { checkout: false, name, op: 'branch-create', repository, start },
		upstream: upstream === undefined ? [] : [{ name, op: 'branch-upstream', repository, upstream }],
	};
}
