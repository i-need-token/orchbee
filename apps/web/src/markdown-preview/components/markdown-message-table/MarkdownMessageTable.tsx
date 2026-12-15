import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useContext, useMemo, type ReactNode } from 'react';

import { renderMarkdownElement, type MarkdownImageRenderer } from '../../markdown-elements';
import { MarkdownMessageFoldingContext } from '../../markdown-message-folding';
import styles from './MarkdownMessageTable.module.css';

interface MarkdownMessageTableProps {
	/** Its place among the message's tables, under which the view keeps it opened. */
	readonly block: string;
	readonly element: Element;
	readonly renderImage: MarkdownImageRenderer;
}

/** The rows of a table's body. */
function bodyRows(table: Element): readonly Element[] {
	return Array.from(table.querySelectorAll(':scope > tbody > tr'));
}

/** A table of an Agent's message, folded to its first rows when long, that scrolls sideways when wide. */
export function MarkdownMessageTable({
	block,
	element,
	renderImage,
}: MarkdownMessageTableProps): ReactNode {
	const intl = useOrchbeeIntl();
	const folding = useContext(MarkdownMessageFoldingContext);
	const rows = useMemo(() => bodyRows(element).length, [element]);
	const limit = folding?.tableRows ?? Number.POSITIVE_INFINITY;
	const foldable = rows > limit;
	const folded = foldable && folding?.open.has(block) !== true;
	const shown = useMemo(() => {
		if (!folded) return element;
		const copy = element.cloneNode(true);
		if (!(copy instanceof Element)) return element;
		for (const row of bodyRows(copy).slice(limit)) row.remove();
		return copy;
	}, [element, folded, limit]);
	const toggle = useMemoizedFn(() => folding?.toggle(block, folded));
	return (
		<div className={styles['root']}>
			<div className={styles['scroller']}>{renderMarkdownElement(shown, 0, renderImage)}</div>
			{foldable ? (
				<button className={styles['toggle']} type='button' onClick={toggle}>
					{folded
						? intl.formatMessage(markdownPreviewMessages.showAllRows, { count: rows })
						: intl.formatMessage(markdownPreviewMessages.showLess)}
				</button>
			) : null}
		</div>
	);
}
