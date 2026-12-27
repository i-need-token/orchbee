import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GitGraphModel } from '../../../../model/GitGraphModel';
import type { GraphReadState } from '../../../../model/GraphChangeReads';
import type { ReadHistory } from '../../../../model/shown-history';
import { formatGraphTime } from '../../../../utils/graph-time';
import { GitGraphMessage } from '../git-graph-message/GitGraphMessage';
import styles from './GitGraphTagFacts.module.css';

interface GitGraphTagFactsProps {
	readonly history: ReadHistory;
	readonly model: GitGraphModel;
	readonly onOpenLink: ((url: string) => void) | null;
	readonly tag: GraphReadState['tags'][number];
}

/** What a tag on the commit says beyond its name, such as the notes of a release. */
export function GitGraphTagFacts({
	history,
	model,
	onOpenLink,
	tag: { message, messageTruncated, name, taggerName, timeMs },
}: GitGraphTagFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const short = history.references.byName.get(name)?.short ?? name;
	const text = message?.trim() ?? '';
	if (text === '' || text === short) return null;
	const made = [
		...(taggerName === null ? [] : [taggerName]),
		...(timeMs === null ? [] : [formatGraphTime(intl, timeMs, Date.now())]),
	];
	return (
		<section className={styles['root']}>
			<h3 className={styles['tag']}>
				<span className={styles['label']} data-reference={name}>
					<ProductIcon name='tag' />
					<span className={styles['name']}>{short}</span>
				</span>
				<span className={styles['made']}>{made.join(' · ')}</span>
			</h3>
			<GitGraphMessage history={history} model={model} text={text} onOpenLink={onOpenLink} />
			{messageTruncated ? (
				<p className={styles['made']}>{intl.formatMessage(gitGraphMessages.messageTruncated)}</p>
			) : null}
		</section>
	);
}
