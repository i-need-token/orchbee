import { ProductIcon } from '@orchbee/ui/components';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

import { ChangePopover } from '../change-popover/ChangePopover';
import styles from './ProcessLine.module.css';

/** What a line shows in a popup on a click, as a change's line shows the change. */
interface ProcessLinePopup {
	/** Names what the popup shows. */
	readonly title: string;
	readonly content: ReactNode;
}

interface ProcessLineProps {
	/** What the line says: its verb in the line's color, and what it acted on more quietly. */
	readonly words: ReactNode;
	/** Facts after the words, quieter still: the lines a change made, how it ended, how long it took. */
	readonly facts?: ReactNode;
	/** Whether what the line opens to shows under it; null for a line that opens nothing in place. */
	readonly open: boolean | null;
	readonly onOpenChange?: (open: boolean) => void;
	/** What a click on the line shows in a popup instead, toward which the line then points. */
	readonly popup?: ProcessLinePopup | undefined;
	/** Whether what the line says waits for the person, which it says in their color. */
	readonly awaiting?: boolean;
}

/** Whether the person selected text in an element, as a drag over it does, rather than clicked it. */
function selectedIn(element: Element): boolean {
	const selection = element.ownerDocument.getSelection();
	return selection !== null && !selection.isCollapsed && selection.containsNode(element, true);
}

function chevron(open: boolean | null, popup: boolean): ReactNode {
	if (open === null && !popup) return null;
	return (
		<span className={styles['chevron']}>
			<ProductIcon name={open === true ? 'chevron-down' : 'chevron-right'} size='disclosure' />
		</span>
	);
}

/**
 * One line of a turn's process, as every line of it looks: small text that stands at the column's
 * start, its verb a step stronger than what it acted on and its facts quietest, on a line no taller
 * than a compact control, so that the lines sit close. A line that opens takes the hover fill under
 * the pointer and points the way it opens; it opens on a click, while a drag over it selects its text
 * as in any line. The list's tooltip names the words whole while the line cuts them short.
 */
export function ProcessLine({
	awaiting = false,
	facts = null,
	onOpenChange,
	open,
	popup,
	words,
}: ProcessLineProps): ReactNode {
	const content = (
		<>
			<span className={styles['words']} data-line-title=''>
				{words}
			</span>
			{facts}
			{chevron(open, popup !== undefined)}
		</>
	);
	if (popup !== undefined) {
		return (
			<ChangePopover
				line={<div className={styles['root']} data-awaiting={awaiting ? '' : undefined} />}
				lineContent={content}
				nativeButton={false}
				title={popup.title}
			>
				{popup.content}
			</ChangePopover>
		);
	}
	if (open === null || onOpenChange === undefined) {
		return (
			<div className={styles['root']} data-awaiting={awaiting ? '' : undefined}>
				{content}
			</div>
		);
	}
	const click = (event: MouseEvent<HTMLDivElement>): void => {
		if (!selectedIn(event.currentTarget)) onOpenChange(!open);
	};
	const keyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) {
			return;
		}
		event.preventDefault();
		onOpenChange(!open);
	};
	return (
		<div
			aria-expanded={open}
			className={styles['root']}
			data-awaiting={awaiting ? '' : undefined}
			role='button'
			tabIndex={0}
			onClick={click}
			onKeyDown={keyDown}
		>
			{content}
		</div>
	);
}
