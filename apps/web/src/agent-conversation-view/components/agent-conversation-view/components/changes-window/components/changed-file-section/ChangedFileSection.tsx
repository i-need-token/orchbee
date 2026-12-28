import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { memo, useRef, type ReactNode, type RefObject } from 'react';

import type { ChangedFile } from '../../../../../../../agent-conversation-policy';
import { guessedLines, shownChanges } from '../../../../utils/shown-changes';
import { CardAction } from '../../../card-action/CardAction';
import { ChangeDiff } from '../../../change-diff/ChangeDiff';
import { ChangedFileLine } from '../../../changed-file-line/ChangedFileLine';
import { useNearSight } from '../../hooks/useNearSight';
import styles from './ChangedFileSection.module.css';

interface ChangedFileSectionProps {
	readonly file: ChangedFile;
	/** What the window keeps the file's own state under. */
	readonly name: string;
	/** Whether its name stands above its changes; else the window's head has it. */
	readonly named: boolean;
	/** Whether its changes show under its name. */
	readonly open: boolean;
	/** Whether it draws its changes before it is near sight, as those the window opens at. */
	readonly atOnce: boolean;
	/** The part of the window that scrolls. */
	readonly room: RefObject<HTMLElement | null>;
	/** The changes whose every line shows, by their place among the file's. */
	readonly whole: ReadonlySet<string>;
	readonly onOpenChange: (name: string, open: boolean) => void;
	readonly onOpenFile: (file: ChangedFile) => void;
	readonly onShowAll: (name: string, change: string, all: boolean) => void;
}

/**
 * One file in the window of a turn's changes: its name, which stays above them as they scroll by and
 * folds them, a way to the file itself where it changed, and the changes in the order made. They are
 * read and drawn once they come near sight.
 */
export const ChangedFileSection = memo(function ChangedFileSection({
	atOnce,
	file,
	name,
	named,
	onOpenChange,
	onOpenFile,
	onShowAll,
	open,
	room,
	whole,
}: ChangedFileSectionProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLElement>(null);
	const near = useNearSight(root, room, atOnce);
	const changes = shownChanges(file);
	const toggle = useMemoizedFn((next: boolean) => onOpenChange(name, next));
	return (
		<section ref={root} className={styles['root']} data-changed-file={file.path}>
			{named ? (
				<div className={styles['name']} data-changed-file-name=''>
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
						<CardAction
							icon='go-to-file'
							label={intl.formatMessage(agentConversationMessages.changesOpenFile)}
							onPress={() => onOpenFile(file)}
						/>
					)}
				</div>
			) : null}
			{open && near
				? changes.map((change, index) => {
						const place = String(index);
						return (
							// A file's changes keep the order the turn made them in.
							<div key={index} className={styles['change']} data-change={index}>
								<ChangeDiff
									flush
									all={whole.has(place)}
									change={change}
									onShowAll={(all) => onShowAll(name, place, all)}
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
