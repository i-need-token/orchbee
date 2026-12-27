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
	/**
	 * What the line's column of signs shows before its words: the kind of a step, or the state of what
	 * is under way. A line that stands for a whole process has none, and starts where the answer does.
	 */
	readonly icon?: ReactNode;
	/** What the line says: its verb in the line's color, and what it acted on a step stronger. */
	readonly words: ReactNode;
	/** Facts after the words, quieter still: the lines a change made, how it ended, how long it took. */
	readonly facts?: ReactNode;
	/** Whether what the line opens to shows under it; null for a line that opens nothing in place. */
	readonly open: boolean | null;
	readonly onOpenChange?: (open: boolean) => void;
	/** What a click on the line shows in a popup instead. */
	readonly popup?: ProcessLinePopup | undefined;
}

/** Whether the person selected text in an element, as a drag over it does, rather than clicked it. */
function selectedIn(element: Element): boolean {
	const selection = element.ownerDocument.getSelection();
	return selection !== null && !selection.isCollapsed && selection.containsNode(element, true);
}

/**
 * One line of a turn's process, as every line of it looks: small text on a line no taller than a
 * compact control, so that the lines sit close, with a sign of what the line is in a column of its
 * own, its verb quiet and what it acted on a step stronger, since that is what tells one line from
 * the next. A line that opens takes the hover fill under the pointer and then points the way it
 * opens, so that a column of lines is not a column of arrows; an open one, and one without a sign,
 * always does. It opens on a click, while a drag over it selects its text as in any line. The list's
 * tooltip names the words whole while the line cuts them short.
 */
export function ProcessLine({
	facts = null,
	icon,
	onOpenChange,
	open,
	popup,
	words,
}: ProcessLineProps): ReactNode {
	const content = (
		<>
			{icon === undefined ? null : <span className={styles['icon']}>{icon}</span>}
			<span className={styles['words']} data-line-title=''>
				{words}
			</span>
			{facts}
			{open === null && popup === undefined ? null : (
				<span className={styles['chevron']}>
					<ProductIcon name={open === true ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</span>
			)}
		</>
	);
	const signed = icon === undefined ? undefined : '';
	if (popup !== undefined) {
		return (
			<ChangePopover
				line={<div className={styles['root']} data-signed={signed} />}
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
			<div className={styles['root']} data-signed={signed}>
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
			data-signed={signed}
			role='button'
			tabIndex={0}
			onClick={click}
			onKeyDown={keyDown}
		>
			{content}
		</div>
	);
}
