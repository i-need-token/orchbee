import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import type { ListHoverTarget } from '../../../../../list-hover';
import {
	RELEASE_NOTE_KIND_LABELS,
	ReleaseNoteText,
	type ReleaseHighlights,
} from '../../../../../release-notes';
import { SidebarCardFrame } from '../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../sidebar-card-line/SidebarCardLine';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import styles from './RailUpdateCard.module.css';

interface RailUpdateCardProps {
	/** The button beside the way to everything each version changed. */
	readonly action: React.ReactNode;
	/** What the update brings, or brought, as far as the card has room; at least one kind. */
	readonly highlights: readonly ReleaseHighlights[];
	/** Opens the page of everything each version changed. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	/** Why the last try stopped, or null. */
	readonly reason?: string | null | undefined;
	readonly signReference: React.RefObject<HTMLElement | null>;
	/** What a press does, the step under way, or that the update is done. */
	readonly title: string;
}

function signTargetAt(sign: HTMLElement): ListHoverTarget {
	return { element: sign, key: 'update', kind: 'card' };
}

/**
 * The card beside the sign of an update, one that waits or one that is done: what the update brings,
 * the way to all of it, and the sign's own action.
 */
export function RailUpdateCard({
	action,
	highlights,
	onShowReleaseNotes,
	reason = null,
	signReference,
	title,
}: RailUpdateCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const cardOf = (): React.ReactNode => (
		<>
			<SidebarCardFrame
				title={title}
				lines={highlights.map(({ entries, kind }) => (
					<SidebarCardLine key={kind} label={intl.formatMessage(RELEASE_NOTE_KIND_LABELS[kind])}>
						<ul className={styles['entries']}>
							{entries.map(({ id, language, words }) => (
								<li key={id} className={styles['entry']} lang={language}>
									<ReleaseNoteText spans={words} />
								</li>
							))}
						</ul>
					</SidebarCardLine>
				))}
			>
				{reason === null ? null : <span className={styles['reason']}>{reason}</span>}
			</SidebarCardFrame>
			<div className={styles['actions']}>
				{onShowReleaseNotes === undefined ? null : (
					<Button size='sm' type='button' variant='outline' onClick={onShowReleaseNotes}>
						{intl.formatMessage(releaseNotesMessages.viewAll)}
					</Button>
				)}
				{action}
			</div>
		</>
	);
	return (
		<SidebarHoverCard
			cardOf={cardOf}
			column='[data-slot="workbench-rail"]'
			listReference={signReference}
			targetAt={signTargetAt}
		/>
	);
}
