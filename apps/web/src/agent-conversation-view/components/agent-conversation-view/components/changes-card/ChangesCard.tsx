import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useLayoutEffect, useRef, type ReactNode, type UIEvent } from 'react';

import type { ChangedFile, ChangesRow, StepRow } from '../../../../../agent-conversation-policy';
import type { ShownChangesCard } from '../../../../ShownChanges';
import { useConversationView } from '../../contexts/conversation-view-context';
import { changedPassages } from '../../utils/changedPassages';
import { pathNow, shownChanges } from '../../utils/shown-changes';
import { ChangeDiff } from '../change-diff/ChangeDiff';
import { ChangedFileLine } from '../changed-file-line/ChangedFileLine';
import styles from './ChangesCard.module.css';
import { CardAction } from './components/card-action/CardAction';

interface ChangesCardProps {
	readonly card: ShownChangesCard;
	/** What it shows: a file of the turn's list, or those a step changed. */
	readonly files: readonly ChangedFile[];
	/** The row it stands at, which keeps which long changes show all of their lines. */
	readonly row: ChangesRow | StepRow;
}

/** A file's name, with what the line that opened the card says already left out for a card of one file. */
function fileName(file: ChangedFile, alone: boolean): ReactNode {
	return (
		<ChangedFileLine
			added={alone ? null : file.added}
			created={!alone && file.created}
			deleted={file.deleted}
			movedTo={file.movedTo}
			opens={null}
			path={file.path}
			place={file.place}
			removed={alone ? null : file.removed}
		/>
	);
}

/**
 * What a file of a turn's list, or a step, changed, in a card right by what the person pressed: over
 * the conversation, which neither moves nor goes, as wide as its column, and no taller than there is
 * room for, clear of the list and the input box. Another file of the list takes the place of the one
 * it shows. It has the ways on to the file itself and to all that the turn changed.
 */
export function ChangesCard({ card, files, row }: ChangesCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { changes, closeChanges, enlargeChanges, ports, togglePart } = useConversationView();
	const { fit, past, serial } = card;
	const reader = useRef<HTMLDivElement>(null);
	// Another file starts at its first line, and one that a view left open where the person read it.
	useLayoutEffect(() => {
		const element = reader.current;
		if (element !== null) element.scrollTop = past;
	}, [past, serial]);
	const scrolled = useMemoizedFn(({ currentTarget }: UIEvent<HTMLDivElement>) =>
		changes.readCard(currentTarget.scrollTop),
	);
	const [first] = files;
	if (first === undefined) return null;
	const only = files.length === 1 ? first : null;
	const title = intl.formatMessage(agentConversationMessages.changesTitle, {
		count: files.length,
	});
	return (
		<section
			aria-label={only?.place.name ?? title}
			className={styles['root']}
			data-changes-card=''
			data-comes={serial > 0 ? '' : undefined}
			data-side={fit.side}
			style={
				{
					'--ob-comp-agent-conversation-changes-edge': `${String(fit.edge)}px`,
					'--ob-comp-agent-conversation-changes-room': `${String(fit.room)}px`,
				} satisfies React.CSSProperties
			}
		>
			<header className={styles['header']}>
				{only === null ? <h3 className={styles['title']}>{title}</h3> : fileName(only, true)}
				<div className={styles['actions']}>
					{only === null || only.deleted ? null : (
						<CardAction
							icon='go-to-file'
							label={intl.formatMessage(agentConversationMessages.changesOpenFile)}
							onPress={() => ports.openFile(pathNow(only), changedPassages(shownChanges(only)))}
						/>
					)}
					<CardAction
						icon='screen-full'
						label={intl.formatMessage(agentConversationMessages.changesAll)}
						onPress={enlargeChanges}
					/>
					<CardAction
						icon='close'
						label={intl.formatMessage(agentConversationMessages.changesClose)}
						onPress={closeChanges}
					/>
				</div>
			</header>
			<div
				ref={reader}
				className={styles['reader']}
				data-changes-reader=''
				tabIndex={0}
				onScroll={scrolled}
			>
				{files.map((file) => (
					<div key={file.path} className={styles['file']}>
						{only === null ? <div className={styles['name']}>{fileName(file, false)}</div> : null}
						{shownChanges(file).map((change, index) => {
							const part = `card:${file.path}\n${String(index)}`;
							return (
								// A file's changes keep the order the turn made them in.
								<div key={index} className={styles['change']}>
									<ChangeDiff
										flush
										all={row.parts.has(part)}
										change={change}
										onShowAll={(all) => togglePart(row, part, all)}
									/>
								</div>
							);
						})}
					</div>
				))}
			</div>
		</section>
	);
}
