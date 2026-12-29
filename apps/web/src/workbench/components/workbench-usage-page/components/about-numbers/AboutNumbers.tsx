import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { formatWorkbenchAgentProvider } from '../../../../utils/workbench-agent-names';
import { formatNames } from '../../utils/formatNames';
import styles from './AboutNumbers.module.css';

interface AboutNumbersProps {
	/** The day of the price list, as `YYYY-MM-DD`. */
	readonly priced: string;
}

/** The Agents whose records orchbee-files reads. */
const COUNTED = [
	'claude-code',
	'codex',
	'antigravity',
	'opencode',
	'omp',
	'pi',
	'gemini',
	'qwen-code',
	'kimi',
	'github-copilot',
	'grok',
	'cline',
] as const;

/** Where the numbers come from and what they are not, at the end of the page. */
export function AboutNumbers({ priced }: AboutNumbersProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const agents = COUNTED.map((agent) => formatWorkbenchAgentProvider(intl, agent));
	return (
		<section className={styles['root']}>
			<h3 className={styles['title']}>{intl.formatMessage(usagePageMessages.about)}</h3>
			<p>
				{intl.formatMessage(usagePageMessages.aboutPrice, {
					date: intl.formatDate(priced, { dateStyle: 'long', timeZone: 'UTC' }),
				})}
			</p>
			<p>{intl.formatMessage(usagePageMessages.aboutRecords)}</p>
			<p>
				{intl.formatMessage(usagePageMessages.aboutAgents, {
					agents: formatNames(intl, agents),
				})}
			</p>
		</section>
	);
}
