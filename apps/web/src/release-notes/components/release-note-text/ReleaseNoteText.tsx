import type { ReleaseNoteSpan } from '@orchbee/release-notes';
import type * as React from 'react';

import styles from './ReleaseNoteText.module.css';

/** The words of a note with the marks they carry: code, emphasis and links. */
export function ReleaseNoteText({
	spans,
}: {
	readonly spans: readonly ReleaseNoteSpan[];
}): React.ReactNode {
	return spans.map((span, index) => {
		switch (span.kind) {
			case 'code':
				return (
					<code key={index} className={styles['code']}>
						{span.text}
					</code>
				);
			case 'emphasis':
				return (
					<strong key={index} className={styles['emphasis']}>
						{span.text}
					</strong>
				);
			case 'link':
				return (
					<a
						key={index}
						className={styles['link']}
						href={span.href}
						rel='noreferrer'
						target='_blank'
					>
						{span.text}
					</a>
				);
			case 'text':
				return span.text;
		}
	});
}
