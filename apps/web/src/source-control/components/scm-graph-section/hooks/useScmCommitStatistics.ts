import { useEffect, useState } from 'react';

import type { GitPort, GitStatistics } from '../../../../file-session';
import { readScmCommit } from '../../../blame/readScmCommit';

/**
 * How much a commit changed, which Git counts only once a person looks at it: a page of commits with
 * their counts takes a large repository seconds. Null when Git cannot say.
 */
export function useScmCommitStatistics(
	git: GitPort,
	{ commit, repository }: { readonly commit: string; readonly repository: string },
): GitStatistics | 'counting' | null {
	const [counted, setCounted] = useState<{
		readonly commit: string;
		readonly statistics: GitStatistics | null;
	} | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		void readScmCommit(git, { commit, repository }, signal).then((read) => {
			if (signal.aborted) return;
			setCounted({ commit, statistics: read.kind === 'ok' ? read.value.statistics : null });
		});
		return () => controller.abort();
	}, [commit, git, repository]);
	return counted?.commit === commit ? counted.statistics : 'counting';
}
