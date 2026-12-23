import type { ReactNode } from 'react';

import type { GitGraphModel } from '../../../../model/GitGraphModel';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import styles from './GitGraphCommitLink.module.css';

interface GitGraphCommitLinkProps {
	readonly commit: string;
	readonly model: GitGraphModel;
	/** Whether it is one of the facts about something, not a link in a text. */
	readonly quiet?: boolean | undefined;
	/** What it reads, in place of the commit's short name. */
	readonly text?: string | undefined;
}

/** A commit named in the details, which leads to its row. */
export function GitGraphCommitLink({
	commit,
	model,
	quiet = false,
	text = commit.slice(0, SHORT_COMMIT),
}: GitGraphCommitLinkProps): ReactNode {
	return (
		<button
			className={styles['root']}
			data-quiet={quiet ? '' : undefined}
			type='button'
			onClick={() => model.goTo(commit)}
		>
			{text}
		</button>
	);
}
