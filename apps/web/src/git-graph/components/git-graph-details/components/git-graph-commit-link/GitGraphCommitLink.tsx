import type { ReactNode } from 'react';

import type { GitGraphModel } from '../../../../model/GitGraphModel';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import styles from './GitGraphCommitLink.module.css';

interface GitGraphCommitLinkProps {
	readonly commit: string;
	readonly model: GitGraphModel;
	/** What it reads, in place of the commit's short name. */
	readonly text?: string | undefined;
}

/** A commit named in the details, which leads to its row. */
export function GitGraphCommitLink({
	commit,
	model,
	text = commit.slice(0, SHORT_COMMIT),
}: GitGraphCommitLinkProps): ReactNode {
	return (
		<button className={styles['root']} type='button' onClick={() => model.goTo(commit)}>
			{text}
		</button>
	);
}
