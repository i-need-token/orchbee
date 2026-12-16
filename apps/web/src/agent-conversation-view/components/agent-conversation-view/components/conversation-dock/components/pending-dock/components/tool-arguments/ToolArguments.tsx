import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import styles from './ToolArguments.module.css';

interface ToolArgumentsProps {
	/** The arguments as the Agent wrote them. */
	readonly input: string;
}

interface ToolArgument {
	readonly name: string;
	readonly value: string;
}

/** Each top-level argument of a JSON object with its value, which keeps its JSON where not text. */
function argumentsOf(input: string): readonly ToolArgument[] | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(input);
	} catch {
		return null;
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
	return Object.entries(parsed).map(([name, value]) => ({
		name,
		value: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
	}));
}

/**
 * The arguments a tool would be called with: each under its name where the Agent wrote a JSON
 * object, otherwise as the Agent wrote them. Every value shows in full.
 */
export function ToolArguments({ input }: ToolArgumentsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const entries = useMemo(() => argumentsOf(input), [input]);
	const label = intl.formatMessage(agentConversationRequestsMessages.arguments);
	if (entries === null) {
		return (
			<pre aria-label={label} className={styles['raw']}>
				{input}
			</pre>
		);
	}
	return (
		<dl aria-label={label} className={styles['list']}>
			{entries.map(({ name, value }) => (
				<div key={name} className={styles['entry']}>
					<dt className={styles['name']}>{name}</dt>
					<dd className={styles['value']}>{value}</dd>
				</div>
			))}
		</dl>
	);
}
