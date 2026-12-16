import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	type StepRow,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { valueEntries } from '../../../../utils/structured-data';
import styles from './ValueTree.module.css';

interface ValueTreeProps {
	readonly row: StepRow;
	/** The values a step's data holds, by name or place. */
	readonly entries: readonly (readonly [string, unknown])[];
	/** The part of the row under which its opened values are kept, apart from another tree's. */
	readonly part: string;
}

/** A folded value shows this many of the values it holds once opened, then how many more. */
const SHOWN_ENTRIES = 100;

function ValueEntries({ entries, part, row }: ValueTreeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const shown = entries.length > SHOWN_ENTRIES ? entries.slice(0, SHOWN_ENTRIES) : entries;
	return (
		<ul className={styles['tree']}>
			{shown.map(([name, value]) => (
				<ValueEntry key={name} name={name} part={`${part}/${name}`} row={row} value={value} />
			))}
			{entries.length > shown.length ? (
				<li className={styles['more']}>
					{intl.formatMessage(agentConversationMessages.detailsMoreItems, {
						count: entries.length - shown.length,
					})}
				</li>
			) : null}
		</ul>
	);
}

interface ValueEntryProps {
	readonly row: StepRow;
	readonly name: string;
	readonly value: unknown;
	readonly part: string;
}

/** One value by its name: a line, a long text folded to its start, or data that opens to its values. */
function ValueEntry({ name, part, row, value }: ValueEntryProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	const open = row.parts.has(part);
	const entries = valueEntries(value);
	if (entries !== null) {
		return (
			<li className={styles['entry']}>
				<button
					aria-expanded={open}
					className={styles['branch']}
					type='button'
					onClick={() => togglePart(row, part, !open)}
				>
					<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
					<span className={styles['name']}>{withoutDirectionControls(name)}</span>
					<span className={styles['count']}>
						{intl.formatMessage(agentConversationMessages.detailsItems, { count: entries.length })}
					</span>
				</button>
				{open ? <ValueEntries entries={entries} part={part} row={row} /> : null}
			</li>
		);
	}
	const text = typeof value === 'string' ? value : String(value);
	const limit = CONVERSATION_LIMITS.parameterCharacters;
	const long = text.length > limit;
	return (
		<li className={styles['entry']}>
			<div className={styles['leaf']}>
				<span className={styles['name']}>{withoutDirectionControls(name)}</span>
				<span
					className={styles['value']}
					data-kind={typeof value === 'string' ? 'text' : 'literal'}
				>
					{withoutDirectionControls(long && !open ? `${text.slice(0, limit)}…` : text)}
				</span>
			</div>
			{long ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, part, !open)}
				>
					{open
						? intl.formatMessage(agentConversationMessages.showLess)
						: intl.formatMessage(agentConversationMessages.detailsShowValue, {
								count: text.length,
							})}
				</button>
			) : null}
		</li>
	);
}

/**
 * A step's structured data, a value a line by its name: a long text folds to its start, and a value
 * that holds others folds to how many it holds, opening to them one level in.
 */
export function ValueTree({ entries, part, row }: ValueTreeProps): ReactNode {
	return (
		<div className={styles['root']}>
			<ValueEntries entries={entries} part={part} row={row} />
		</div>
	);
}
