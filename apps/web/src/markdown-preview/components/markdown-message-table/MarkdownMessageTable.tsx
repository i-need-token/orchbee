import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useContext, useMemo, type ReactNode } from 'react';

import { renderMarkdownElement, type MarkdownRenderers } from '../../markdown-elements';
import { MarkdownMessageFoldingContext } from '../../markdown-message-folding';
import styles from './MarkdownMessageTable.module.css';

interface MarkdownMessageTableProps {
	/** Its place among the message's tables, under which the view keeps it opened. */
	readonly block: string;
	readonly element: Element;
	/** How the table's images and text show, as the rest of the message's do. */
	readonly renderers: MarkdownRenderers;
}

/** The rows of a table's body. */
function bodyRows(table: Element): readonly Element[] {
	return Array.from(table.querySelectorAll(':scope > tbody > tr'));
}

/**
 * A table of an Agent's message across the column in a frame, its cells' text wrapping, folded to its
 * first rows when long; one too wide to fit even so scrolls sideways inside its frame.
 */
export function MarkdownMessageTable({
	block,
	element,
	renderers,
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
			<div className={styles['scroller']}>{renderMarkdownElement(shown, 0, renderers)}</div>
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
