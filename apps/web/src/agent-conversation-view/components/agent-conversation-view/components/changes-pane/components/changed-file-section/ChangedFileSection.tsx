import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { memo, useRef, type ReactNode, type RefObject } from 'react';

import {
	type ChangedFile,
	CONVERSATION_LIMITS,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { changedPassages } from '../../../../utils/changedPassages';
import { ChangeDiff } from '../../../change-diff/ChangeDiff';
import { ChangedFileLine } from '../../../changed-file-line/ChangedFileLine';
import { useNearSight } from '../../hooks/useNearSight';
import styles from './ChangedFileSection.module.css';

interface ChangedFileSectionProps {
	readonly file: ChangedFile;
	/** What the pane keeps the file's own state under. */
	readonly name: string;
	/** Whether its changes show under its name. */
	readonly open: boolean;
	/** Whether it draws its changes before it is near sight, as what the pane opens at. */
	readonly atOnce: boolean;
	/** The part of the pane that scrolls. */
	readonly room: RefObject<HTMLElement | null>;
	/** The changes whose every line shows, by the file's name and their place in it. */
	readonly whole: ReadonlySet<string>;
	readonly onOpenChange: (name: string, open: boolean) => void;
	readonly onShowAll: (change: string, all: boolean) => void;
}

/** The changes to show of a file: each the turn made, or only its deletion where it ended so. */
function shownChanges(file: ChangedFile): ChangedFile['changes'] {
	const last = file.changes.at(-1);
	return file.deleted && last !== undefined ? [last] : file.changes;
}

/** About how many lines a file's changes come to, for the room they take before they are drawn. */
function guessedLines(changes: ChangedFile['changes']): number {
	let lines = 0;
	for (const { added, removed } of changes) {
		lines += Math.min((added ?? 0) + (removed ?? 0), CONVERSATION_LIMITS.paneLines) + 1;
	}
	return lines;
}

/**
 * One file in the pane of a turn's changes: its name, which stays above them as they scroll by and
 * folds them, a way to the file itself where it changed, and the changes in the order made. They are
 * read and drawn once they come near sight.
 */
export const ChangedFileSection = memo(function ChangedFileSection({
	atOnce,
	file,
	name,
	onOpenChange,
	onShowAll,
	open,
	room,
	whole,
}: ChangedFileSectionProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports } = useConversationView();
	const root = useRef<HTMLElement>(null);
	const near = useNearSight(root, room, atOnce);
	const changes = shownChanges(file);
	const toggle = useMemoizedFn((next: boolean) => onOpenChange(name, next));
	const now = file.changes.reduce((path, { movedTo }) => movedTo ?? path, file.path);
	const openFile = intl.formatMessage(agentConversationMessages.changesOpenFile);
	return (
		<section ref={root} className={styles['root']} data-changed-file={file.path}>
			<div className={styles['name']}>
				<ChangedFileLine
					added={file.added}
					created={file.created}
					deleted={file.deleted}
					movedTo={file.movedTo}
					opens={{ kind: 'toggle', open, toggle }}
					path={file.path}
					place={file.place}
					removed={file.removed}
				/>
				{file.deleted ? null : (
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									aria-label={openFile}
									size='icon-xs'
									variant='ghost'
									onClick={() => ports.openFile(now, changedPassages(changes))}
								/>
							}
						>
							<ProductIcon name='go-to-file' />
						</TooltipTrigger>
						<TooltipContent>{openFile}</TooltipContent>
					</Tooltip>
				)}
			</div>
			{open && near
				? changes.map((change, index) => {
						const key = `${name}\n${String(index)}`;
						return (
							// A file's changes keep the order the turn made them in.
							<div key={index} className={styles['change']} data-change={index}>
								<ChangeDiff
									flush
									all={whole.has(key)}
									change={change}
									onShowAll={(all) => onShowAll(key, all)}
								/>
							</div>
						);
					})
				: null}
			{open && !near ? (
				<div
					className={styles['room']}
					style={
						{
							'--ob-comp-agent-conversation-change-height': `${String(guessedLines(changes))}lh`,
						} satisfies React.CSSProperties
					}
				/>
			) : null}
		</section>
	);
});
