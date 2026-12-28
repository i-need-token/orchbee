import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';

import type { FilePlace } from '../../../../../agent-conversation-policy';
import { isCutShort } from '../../utils/isCutShort';
import { LineCounts } from '../line-counts/LineCounts';
import styles from './ChangedFileLine.module.css';

/**
 * What a changed file's line opens: its changes under it, with whether they show; its changes in a
 * place of their own, a card or the pane, with whether that shows this file; or nothing, for a line
 * whose changes always show under it.
 */
type ChangedFileOpens =
	| { readonly kind: 'toggle'; readonly open: boolean; readonly toggle: (open: boolean) => void }
	| { readonly kind: 'changes'; readonly shown: boolean; readonly press: () => void }
	| null;

interface ChangedFileLineProps {
	/** The file's whole path, as the Agent named it, by which the list opens the file's menu. */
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
 * A changed file in one line, as the File Bar's lists of changes show one: its icon, its name, then
 * its folder in gray, which gives way first when the line is short, what became of it, and its lines
 * added and removed at the end. A line that folds what stands under it says so before its icon. One
 * that opens takes the hover fill, and names its whole path in a tooltip while the line cuts it short.
 * The list opens the file's menu anywhere on it.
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
	// The path's parts are boxes of their own, which would read with a pause between them.
	const label = [whole, tag, addedText, removedText].filter((part) => part !== null).join(' ');
	let line: ReactElement;
	if (opens === null) line = <div className={styles['root']} data-file-path={path} />;
	else if (opens.kind === 'toggle') {
		line = (
			<button
				aria-expanded={opens.open}
				aria-label={label}
				className={styles['root']}
				data-file-path={path}
				type='button'
				onClick={() => opens.toggle(!opens.open)}
			/>
		);
	} else {
		line = (
			<button
				aria-expanded={opens.shown}
				aria-label={label}
				className={styles['root']}
				data-file-path={path}
				data-shown={opens.shown ? '' : undefined}
				type='button'
				onClick={opens.press}
			/>
		);
	}
	return (
		<Tooltip
			open={tooltipOpen}
			onOpenChange={(next) => setTooltipOpen(next && isCutShort(pathReference.current))}
		>
			<TooltipTrigger render={line}>
				{opens?.kind === 'toggle' ? (
					<ProductIcon name={opens.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				) : null}
				<FileIcon name={place.name} path={path} />
				<span ref={pathReference} className={styles['path']}>
					<span className={styles['name']} data-struck-through={deleted ? '' : undefined}>
						{place.name}
					</span>
					{place.directory === '' ? null : (
						<span className={styles['directory']}>{place.directory.replace(/[\\/]$/u, '')}</span>
					)}
				</span>
				{tag === null ? null : <span className={styles['tag']}>{tag}</span>}
				<span className={styles['counts']}>
					<LineCounts added={added} removed={removed} />
				</span>
			</TooltipTrigger>
			<TooltipContent align='start' side='bottom'>
				{whole}
			</TooltipContent>
		</Tooltip>
	);
}
