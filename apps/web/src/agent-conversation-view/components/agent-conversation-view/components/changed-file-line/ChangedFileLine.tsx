import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';

import type { FilePlace } from '../../../../../agent-conversation-policy';
import { isCutShort } from '../../utils/isCutShort';
import { ChangePopover } from '../change-popover/ChangePopover';

import styles from './ChangedFileLine.module.css';

/**
 * What a changed file's line opens: the change under it, with whether it shows; the change in a
 * popup; or nothing, for a line whose change always shows under it.
 */
type ChangedFileOpens =
	| { readonly kind: 'toggle'; readonly open: boolean; readonly toggle: (open: boolean) => void }
	| { readonly kind: 'popup'; readonly change: ReactNode }
	| null;

interface ChangedFileLineProps {
	/** The file's whole path, as the Agent named it, on which the list opens the file's menu. */
	readonly path: string;
	readonly place: FilePlace;
	readonly added: number | null;
	readonly removed: number | null;
	readonly created: boolean;
	readonly deleted: boolean;
	readonly movedTo: FilePlace | null;
	readonly opens: ChangedFileOpens;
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
	opens,
	path,
	place,
	removed,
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
	const whole = `${place.directory}${place.name}`;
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
			{opens === null ? null : (
				<ProductIcon
					name={opens.kind === 'toggle' && opens.open ? 'chevron-down' : 'chevron-right'}
					size='disclosure'
				/>
			)}
		</>
	);
	// The path's parts are boxes of their own, which would read with a pause between them.
	const label = [whole, tag, addedText, removedText].filter((part) => part !== null).join(' ');
	let line: ReactElement;
	if (opens === null) line = <div className={styles['root']} />;
	else if (opens.kind === 'toggle') {
		line = (
			<button
				aria-expanded={opens.open}
				aria-label={label}
				className={styles['root']}
				type='button'
				onClick={() => opens.toggle(!opens.open)}
			/>
		);
	} else line = <button aria-label={label} className={styles['root']} type='button' />;
	return (
		<Tooltip
			open={tooltipOpen}
			onOpenChange={(next) => setTooltipOpen(next && isCutShort(pathReference.current))}
		>
			{opens?.kind === 'popup' ? (
				<ChangePopover
					line={<TooltipTrigger render={line} />}
					lineContent={content}
					nativeButton
					title={whole}
				>
					{opens.change}
				</ChangePopover>
			) : (
				<TooltipTrigger render={line}>{content}</TooltipTrigger>
			)}
			<TooltipContent align='start' side='bottom'>
				{whole}
			</TooltipContent>
		</Tooltip>
	);
}
