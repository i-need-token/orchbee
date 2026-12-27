import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import type { GitGraphModel, GraphAskedTag } from '../../../../model/GitGraphModel';
import type { GraphReadState } from '../../../../model/GraphChangeReads';
import type { ReadHistory } from '../../../../model/shown-history';
import { formatGraphTime } from '../../../../utils/graph-time';
import { GitGraphMessage } from '../git-graph-message/GitGraphMessage';
import styles from './GitGraphTagFacts.module.css';

interface GitGraphTagFactsProps {
	/** The request for this tag's details, each time it is made; null while it was not asked for. */
	readonly asked: GraphAskedTag | null;
	readonly history: ReadHistory;
	readonly model: GitGraphModel;
	readonly onOpenLink: ((url: string) => void) | null;
	readonly tag: GraphReadState['tags'][number];
}

/**
 * What a tag on the commit says beyond its name, such as the notes of a release. One that says
 * nothing more shows only when it was asked for, with who made it and when.
 */
export function GitGraphTagFacts({
	asked,
	history,
	model,
	onOpenLink,
	tag: { message, messageTruncated, name, taggerName, timeMs },
}: GitGraphTagFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLElement>(null);
	// What was asked for by name comes into sight, however long the commit's own message is.
	useLayoutEffect(() => {
		if (asked !== null) root.current?.scrollIntoView({ block: 'nearest' });
	}, [asked]);
	const short = history.references.byName.get(name)?.short ?? name;
	const text = message?.trim() ?? '';
	const says = text !== '' && text !== short;
	if (!says && asked === null) return null;
	const made = [
		...(taggerName === null ? [] : [taggerName]),
		...(timeMs === null ? [] : [formatGraphTime(intl, timeMs, Date.now())]),
	];
	return (
		<section className={styles['root']} ref={root}>
			<h3 className={styles['tag']}>
				<span className={styles['label']} data-reference={name}>
					<ProductIcon name='tag' />
					<span className={styles['name']}>{short}</span>
				</span>
				<span className={styles['made']}>{made.join(' · ')}</span>
			</h3>
			{says ? (
				<GitGraphMessage history={history} model={model} text={text} onOpenLink={onOpenLink} />
			) : null}
			{messageTruncated ? (
				<p className={styles['made']}>{intl.formatMessage(gitGraphMessages.messageTruncated)}</p>
			) : null}
		</section>
	);
}
