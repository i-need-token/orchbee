import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@orchbee/ui/components';
import type { ReactElement, ReactNode } from 'react';

import styles from './ChangePopover.module.css';

interface ChangePopoverProps {
	/** The line that names the change, which takes the props that open the popup. */
	readonly line: ReactElement;
	/** What the line shows, where the line's element does not hold it already. */
	readonly lineContent?: ReactNode;
	/** Whether the line is a native button; a line of the process is not. */
	readonly nativeButton: boolean;
	/** What the popup is titled by: the file's path, or how many files a step changed. */
	readonly title: string;
	/** The change, which shows only while the popup is open. */
	readonly children: ReactNode;
}

/**
 * A change to files, in a popup by the line that names it rather than in the conversation, so that
 * reading a diff never moves what is around it. The popup is no larger than a diff needs and scrolls
 * inside itself; it does not hold the page, closes on Escape or a click outside it, and gives the
 * keys back to the line.
 */
export function ChangePopover({
	children,
	line,
	lineContent,
	nativeButton,
	title,
}: ChangePopoverProps): ReactNode {
	return (
		<Popover>
			<PopoverTrigger nativeButton={nativeButton} render={line}>
				{lineContent}
			</PopoverTrigger>
			<PopoverContent align='start' className={styles['popup']} side='bottom'>
				<PopoverTitle className={styles['title']}>{title}</PopoverTitle>
				<div className={styles['body']}>{children}</div>
			</PopoverContent>
		</Popover>
	);
}
