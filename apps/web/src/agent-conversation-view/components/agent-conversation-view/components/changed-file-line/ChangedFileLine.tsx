import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type { FilePlace } from '../../../../../agent-conversation-policy';

import styles from './ChangedFileLine.module.css';

interface ChangedFileLineProps {
	/** The file's whole path, as the Agent named it, on which the list opens the file's menu. */
	readonly path: string;
	readonly place: FilePlace;
	readonly added: number | null;
	readonly removed: number | null;
	readonly created: boolean;
	readonly deleted: boolean;
	readonly movedTo: FilePlace | null;
	/** Whether the file's change shows under the line. */
	readonly open: boolean;
	/** Shows or hides the change; null for a line whose change always shows. */
	readonly toggle: ((open: boolean) => void) | null;
}

/** Whether the path's text, or a part of it, is cut short by its box. */
function isCutShort(element: HTMLElement | null): boolean {
	if (element === null) return false;
	return [element, ...element.querySelectorAll('*')].some(
		(node) => node.scrollWidth > node.clientWidth,
	);
}

/**
 * A changed file in one line: its folders in gray, which give way first when the line is short, its
 * name, what became of it, and its lines added and removed at the end. A line that opens takes the
 * hover fill, and names its whole path in a tooltip while the line cuts it short. The list opens the
 * file's menu on its path.
 */
export function ChangedFileLine({
	added,
	created,
	deleted,
	movedTo,
	open,
	path,
	place,
	removed,
	toggle,
}: ChangedFileLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const pathReference = useRef<HTMLSpanElement>(null);
	const [tooltipOpen, setTooltipOpen] = useState(false);
	let tag: string | null = null;
	if (deleted) tag = intl.formatMessage(agentConversationMessages.diffDeleted);
	else if (movedTo !== null) {
		tag = intl.formatMessage(agentConversationMessages.diffRenamedTo, { name: movedTo.name });
	} else if (created) tag = intl.formatMessage(agentConversationMessages.diffCreated);
	const addedText =
		added === null
			? null
			: intl.formatMessage(agentConversationMessages.linesAdded, { count: added });
	const removedText =
		removed === null
			? null
			: intl.formatMessage(agentConversationMessages.linesRemoved, { count: removed });
	const content = (
		<>
			<span ref={pathReference} className={styles['path']} data-file-path={path}>
				{place.directory === '' ? null : (
					<span className={styles['directory']}>{place.directory}</span>
				)}
				<span className={styles['name']}>{place.name}</span>
			</span>
			{tag === null ? null : <span className={styles['tag']}>{tag}</span>}
			<span className={styles['counts']}>
				{addedText === null ? null : <span className={styles['added']}>{addedText}</span>}
				{removedText === null ? null : <span className={styles['removed']}>{removedText}</span>}
			</span>
			{toggle === null ? null : (
				<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			)}
		</>
	);
	const line =
		toggle === null ? (
			<div className={styles['root']} />
		) : (
			<button
				aria-expanded={open}
				// The path's parts are boxes of their own, which would read with a pause between them.
				aria-label={[`${place.directory}${place.name}`, tag, addedText, removedText]
					.filter((part) => part !== null)
					.join(' ')}
				className={styles['root']}
				type='button'
				onClick={() => toggle(!open)}
			/>
		);
	return (
		<Tooltip
			open={tooltipOpen}
			onOpenChange={(next) => setTooltipOpen(next && isCutShort(pathReference.current))}
		>
			<TooltipTrigger render={line}>{content}</TooltipTrigger>
			<TooltipContent align='start' side='bottom'>
				{`${place.directory}${place.name}`}
			</TooltipContent>
		</Tooltip>
	);
}
