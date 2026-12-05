import * as React from 'react';

import type { SearchMatchRange } from '../search-match';
import styles from './SearchMatchText.module.css';

interface SearchMatchTextProps {
	/** The spans a query matched, in order and apart, as a match gives them. */
	readonly ranges: readonly SearchMatchRange[] | undefined;
	readonly text: string;
}

/** A text with the spans a query matched in the link color, as every search and pick draws them. */
export function SearchMatchText({ ranges, text }: SearchMatchTextProps): React.ReactNode {
	if (ranges === undefined || ranges.length === 0) return text;
	const parts: React.ReactNode[] = [];
	let position = 0;
	for (const [start, end] of ranges) {
		if (end <= start || end <= position) continue;
		const from = Math.max(position, start);
		if (position < from) parts.push(text.slice(position, from));
		parts.push(
			<span className={styles['match']} key={from}>
				{text.slice(from, end)}
			</span>,
		);
		position = end;
	}
	if (position < text.length) parts.push(text.slice(position));
	return parts;
}
