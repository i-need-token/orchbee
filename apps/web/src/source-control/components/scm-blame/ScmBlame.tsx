import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	createHoverCardHandle,
	HoverCard,
	HoverCardTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { FileOverlayBlamedEditor } from '../../../file-overlay';
import { formatTimelineTime, timelineTime } from '../../../file-timeline';
import { ScmBlameModel, type ScmCommittedLine } from '../../blame/ScmBlameModel';
import { ScmBlameDetails } from './components/scm-blame-details/ScmBlameDetails';
import { useScmBlameCommands, type ScmBlameCommandsOptions } from './hooks/useScmBlameCommands';
import styles from './ScmBlame.module.css';

/** VS Code's hover delay, in milliseconds. */
const HOVER_DELAY_MS = 300;

interface ScmBlameProps extends ScmBlameCommandsOptions {
	readonly editor: FileOverlayBlamedEditor;
}

/**
 * VS Code's blame of the line an editor's cursor is on, as its status bar says it: who last changed
 * the line and when, whose commit it opens and its hover tells of, or that the change is in no commit
 * yet. Nothing shows for a line that blame says nothing of.
 */
export function ScmBlame({ editor, ...options }: ScmBlameProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { openExternal, session } = options;
	const [hover] = useState(() => createHoverCardHandle<ScmCommittedLine>());
	const model = useMemo(() => new ScmBlameModel({ editor, session }), [editor, session]);
	useEffect(() => model.start(), [model]);
	const line = useSyncExternalStore(model.subscribe, model.line);
	const commands = useScmBlameCommands(options);
	if (line === null) return null;
	if (line.kind === 'uncommitted') {
		return (
			<span className={styles['slot']}>
				<Tooltip>
					<TooltipTrigger render={<span className={styles['value']} />}>
						<ProductIcon name='git-commit' />
						<span className={styles['text']}>
							{intl.formatMessage(
								line.staged
									? sourceControlMessages.blameNotCommittedStaged
									: sourceControlMessages.blameNotCommitted,
							)}
						</span>
					</TooltipTrigger>
					<TooltipContent side='top'>
						{intl.formatMessage(sourceControlMessages.blameTitle)}
					</TooltipContent>
				</Tooltip>
			</span>
		);
	}
	const { authorName, authorTimeMs } = line.commit;
	return (
		<span className={styles['slot']}>
			<HoverCardTrigger
				delay={HOVER_DELAY_MS}
				handle={hover}
				payload={line}
				render={
					<Button
						className={styles['item']}
						size='xs'
						variant='ghost'
						onClick={() => commands.openCommit(line)}
					/>
				}
			>
				<ProductIcon name='git-commit' />
				<span className={styles['text']}>
					{intl.formatMessage(sourceControlMessages.blameStatus, {
						author: authorName,
						time: formatTimelineTime(intl, timelineTime(authorTimeMs, Date.now()), 'full-ago'),
					})}
				</span>
			</HoverCardTrigger>
			<HoverCard handle={hover} side='top'>
				{(blamed) => (
					<ScmBlameDetails
						commands={commands}
						key={blamed.commit.commit}
						line={blamed}
						opensPages={openExternal !== undefined}
						session={session}
					/>
				)}
			</HoverCard>
		</span>
	);
}
