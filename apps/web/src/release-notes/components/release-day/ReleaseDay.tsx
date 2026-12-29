import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import styles from './ReleaseDay.module.css';

/** The day a version was released: a calendar day, the same one everywhere. */
export function ReleaseDay({ date }: { readonly date: string }): React.ReactNode {
	return (
		<time className={styles['root']} dateTime={date}>
			{useOrchbeeIntl().formatDate(date, { dateStyle: 'medium', timeZone: 'UTC' })}
		</time>
	);
}
