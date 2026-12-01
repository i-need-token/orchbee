import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './SearchWarnings.module.css';

interface SearchWarningsProps {
	/** The search stopped at the most results it takes, which the warnings say where nothing else does. */
	readonly limitHit?: boolean | undefined;
	readonly omittedLongLines: number;
	readonly symlinkLoops: readonly string[];
}

/** What a search that ended left out, as VS Code's search says it under the boxes. */
export function SearchWarnings({
	limitHit = false,
	omittedLongLines,
	symlinkLoops,
}: SearchWarningsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const warnings: string[] = [];
	if (limitHit) warnings.push(intl.formatMessage(fileSearchMessages.viewLimitHit));
	if (omittedLongLines > 0) {
		warnings.push(
			intl.formatMessage(fileSearchMessages.viewOmittedLongLines, { count: omittedLongLines }),
		);
	}
	for (const folder of symlinkLoops) {
		warnings.push(intl.formatMessage(fileSearchMessages.viewSymlinkLoops, { folder }));
	}
	return warnings.map((warning) => (
		<p className={styles['root']} key={warning}>
			<span className={styles['icon']}>
				<ProductIcon name='warning' />
			</span>
			<span>{warning}</span>
		</p>
	));
}
