import { useMemo, type ReactNode } from 'react';

import type { GitGraphModel } from '../../../../model/GitGraphModel';
import type { ReadHistory } from '../../../../model/shown-history';
import { messageParts } from '../../../../utils/commit-message';
import { GitGraphCommitLink } from '../git-graph-commit-link/GitGraphCommitLink';
import styles from './GitGraphMessage.module.css';

interface GitGraphMessageProps {
	readonly history: ReadHistory;
	readonly model: GitGraphModel;
	/** Opens a page; null where the window cannot. */
	readonly onOpenLink: ((url: string) => void) | null;
	readonly text: string;
}

/** What a commit's message says, where the commits it names lead to their rows. */
export function GitGraphMessage({
	history: { index },
	model,
	onOpenLink,
	text,
}: GitGraphMessageProps): ReactNode {
	const parts = useMemo(
		() => messageParts(text, (digits) => index.rowsStartingWith(digits, 2).length === 1),
		[index, text],
	);
	return (
		<p className={styles['root']}>
			{parts.map((part, at) => {
				const key = `${at}:${part.text}`;
				if (part.kind === 'commit') {
					const [row = 0] = index.rowsStartingWith(part.text, 1);
					return (
						<GitGraphCommitLink
							commit={index.nameOf(row)}
							key={key}
							model={model}
							text={part.text}
						/>
					);
				}
				return part.kind === 'url' && onOpenLink !== null ? (
					<button
						className={styles['link']}
						key={key}
						type='button'
						onClick={() => onOpenLink(part.text)}
					>
						{part.text}
					</button>
				) : (
					part.text
				);
			})}
		</p>
	);
}
