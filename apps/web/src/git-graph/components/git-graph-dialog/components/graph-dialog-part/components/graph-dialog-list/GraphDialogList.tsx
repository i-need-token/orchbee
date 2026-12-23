import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { GraphDialogBlock } from '../../../../../../operations/types/graph-dialog';
import { shortCommit } from '../../../../../../operations/utils/shortCommit';
import styles from './GraphDialogList.module.css';

type ListBlock = Extract<GraphDialogBlock, { kind: 'commits' | 'files' }>;

interface GraphDialogListProps {
	readonly block: ListBlock;
}

interface ListedItem {
	/** What sets it apart from others of the same name. */
	readonly aside: string;
	readonly id: string;
	readonly name: string;
}

function itemsOf(block: ListBlock): readonly ListedItem[] {
	if (block.kind === 'commits') {
		return block.commits.map(({ commit, subject }) => {
			const short = shortCommit(commit);
			const named = subject !== null && subject !== '';
			return { aside: named ? short : '', id: commit, name: named ? subject : short };
		});
	}
	return block.files.map(({ folder, name }) => ({ aside: folder, id: `${folder}/${name}`, name }));
}

/** The commits or files a sentence of a dialog is about, and what follows from them. */
export function GraphDialogList({ block }: GraphDialogListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { kind, more, text, tone } = block;
	const after = kind === 'commits' ? block.after : undefined;
	return (
		<div className={styles['root']}>
			<p className={styles['text']} data-tone={tone}>
				{text}
			</p>
			<ul className={styles['list']} data-kind={kind}>
				{itemsOf(block).map(({ aside, id, name }) => (
					<li className={styles['item']} key={id}>
						<span className={styles['name']}>{name}</span>
						{aside === '' ? null : <span className={styles['aside']}>{aside}</span>}
					</li>
				))}
				{more > 0 ? (
					<li className={styles['more']}>
						{intl.formatMessage(gitGraphOperationsMessages.dialogMore, { count: more })}
					</li>
				) : null}
			</ul>
			{after === undefined ? null : <p className={styles['after']}>{after}</p>}
		</div>
	);
}
