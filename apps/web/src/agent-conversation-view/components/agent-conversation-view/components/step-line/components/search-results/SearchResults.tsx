import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	type StepRow,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { useConversationText } from '../../../../hooks/useConversationText';
import { OutputCutNote } from '../../../output-cut-note/OutputCutNote';
import styles from './SearchResults.module.css';

interface SearchResultsProps {
	readonly row: StepRow;
}

interface FirstResults {
	readonly lines: readonly string[];
	/** The results after them. */
	readonly rest: number;
}

/** A search's first results, a line each, and how many more lines with something on them follow. */
function firstResults(text: string, count: number): FirstResults {
	const lines: string[] = [];
	let rest = 0;
	let start = 0;
	while (start <= text.length) {
		const found = text.indexOf('\n', start);
		const end = found < 0 ? text.length : found;
		const line = text.slice(start, end).replace(/\r$/u, '');
		if (line.trim() !== '') {
			if (lines.length < count) lines.push(line);
			else rest += 1;
		}
		if (found < 0) break;
		start = found + 1;
	}
	return { lines, rest };
}

/**
 * What a search found, a match or a file a line as the tool printed it, up to a set number and then
 * how many more; where the Agent kept only how many it found, that number.
 */
export function SearchResults({ row }: SearchResultsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { presentation, step } = row;
	const content = useConversationText(step.output);
	if (step.output === null) {
		return presentation.matches === null ? null : (
			<p className={styles['note']}>
				{intl.formatMessage(agentConversationMessages.detailsTotalMatches, {
					count: presentation.matches,
				})}
			</p>
		);
	}
	if (content?.kind !== 'read') {
		return (
			<p className={styles['note']}>
				{intl.formatMessage(
					content?.kind === 'unreadable'
						? agentConversationMessages.unreadable
						: agentConversationMessages.reading,
				)}
			</p>
		);
	}
	const { lines, rest } = firstResults(content.text, CONVERSATION_LIMITS.searchResults);
	const limit = CONVERSATION_LIMITS.lineCharacters;
	return (
		<div className={styles['root']}>
			{lines.length === 0 ? (
				<p className={styles['note']}>{intl.formatMessage(agentConversationMessages.noOutput)}</p>
			) : (
				<div className={styles['box']}>
					{lines.map((line, index) => (
						// The results keep their order and have no identity of their own.
						<div key={index} className={styles['line']}>
							{withoutDirectionControls(line.length > limit ? line.slice(0, limit) : line)}
							{line.length > limit ? (
								<span className={styles['cut']}>
									{intl.formatMessage(agentConversationMessages.lineCut, {
										count: line.length - limit,
									})}
								</span>
							) : null}
						</div>
					))}
				</div>
			)}
			{rest > 0 ? (
				<p className={styles['note']}>
					{intl.formatMessage(
						presentation.kind === 'find'
							? agentConversationMessages.detailsMoreFiles
							: agentConversationMessages.detailsMoreMatches,
						{ count: rest },
					)}
				</p>
			) : null}
			{step.outputCut === null ? null : <OutputCutNote cut={step.outputCut} />}
		</div>
	);
}
