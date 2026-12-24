import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GitStatistics } from '../../../file-session';
import { formatTimelineTime, timelineTime } from '../../../file-timeline';
import styles from './ScmCommitDetails.module.css';

/** A command the details offer, which shows `text` beside its icon, or its icon alone. */
export interface ScmCommitDetailsCommand {
	readonly icon: ProductIconName | null;
	readonly label: string;
	readonly onRun: () => void;
	readonly text: string | null;
}

interface ScmCommitDetailsProps {
	readonly author: string;
	readonly commands: readonly ScmCommitDetailsCommand[];
	readonly message: string;
	/** Writes to the author; null without an address or a way to open one. */
	readonly onMail: (() => void) | null;
	/** The references on the commit. */
	readonly references?: ReactNode;
	/** How much it changed; `counting` holds the line's place until Git has counted. */
	readonly statistics: GitStatistics | 'counting' | null;
	readonly timestamp: number;
}

function Statistics({
	statistics: { deletions, files, insertions },
}: {
	readonly statistics: GitStatistics;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<>
			<span>
				{intl.formatMessage(sourceControlMessages.timelineFilesChanged, { count: files })}
			</span>
			{insertions === 0 ? null : (
				<span className={styles['insertions']}>
					{intl.formatMessage(sourceControlMessages.timelineInsertions, { count: insertions })}
				</span>
			)}
			{deletions === 0 ? null : (
				<span className={styles['deletions']}>
					{intl.formatMessage(sourceControlMessages.timelineDeletions, { count: deletions })}
				</span>
			)}
		</>
	);
}

/**
 * What VS Code's hover says of a commit: who made it and when, its whole message, how much it
 * changed, the references on it, and the commands on it.
 */
export function ScmCommitDetails({
	author,
	commands,
	message,
	onMail,
	references = null,
	statistics,
	timestamp,
}: ScmCommitDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const date = intl.formatDate(timestamp, {
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		month: 'long',
		year: 'numeric',
	});
	const time = formatTimelineTime(intl, timelineTime(timestamp, Date.now()), 'full-ago');
	return (
		<div className={styles['root']}>
			<p className={styles['head']}>
				<ProductIcon name='account' />
				{onMail === null ? (
					<strong className={styles['author']}>{author}</strong>
				) : (
					<button className={styles['author']} type='button' onClick={onMail}>
						{author}
					</button>
				)}
				<ProductIcon name='history' />
				<span>{intl.formatMessage(sourceControlMessages.timelineDate, { date, time })}</span>
			</p>
			<p className={styles['message']}>{message}</p>
			{statistics === null ? null : (
				<p className={styles['statistics']}>
					{statistics === 'counting' ? '\u00A0' : <Statistics statistics={statistics} />}
				</p>
			)}
			{references === null ? null : <div className={styles['references']}>{references}</div>}
			{commands.length === 0 ? null : (
				<div className={styles['commands']}>
					{commands.map(({ icon, label, onRun, text }) => (
						<Tooltip key={label}>
							<TooltipTrigger
								render={
									<Button
										aria-label={label}
										size={text === null ? 'icon-xs' : 'xs'}
										variant='ghost'
										onClick={onRun}
									/>
								}
							>
								{icon === null ? null : <ProductIcon name={icon} />}
								{text}
							</TooltipTrigger>
							<TooltipContent>{label}</TooltipContent>
						</Tooltip>
					))}
				</div>
			)}
		</div>
	);
}
