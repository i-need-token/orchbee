import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useMemo, type ReactNode } from 'react';

import type { StepRow } from '../../../../../../../agent-conversation-policy';
import {
	useConversationText,
	type ConversationTextState,
} from '../../../../hooks/useConversationText';
import { structuredData } from '../../../../utils/structured-data';
import { CopyButton } from '../../../copy-button/CopyButton';
import { ImageThumbnails } from '../../../image-thumbnails/ImageThumbnails';
import { OutputCutNote } from '../../../output-cut-note/OutputCutNote';
import { OutputLines } from '../../../output-lines/OutputLines';
import { ValueTree } from '../value-tree/ValueTree';
import styles from './ToolDetails.module.css';

interface ToolDetailsProps {
	readonly row: StepRow;
}

/** What the step was given and gave back as recorded, once all of it is read; null until then. */
function rawData(
	input: ConversationTextState | null,
	output: ConversationTextState | null,
): string | null {
	const parts: string[] = [];
	for (const state of [input, output]) {
		if (state === null) continue;
		if (state.kind !== 'read') return null;
		parts.push(state.text);
	}
	return parts.length === 0 ? null : parts.join('\n\n');
}

/**
 * What a step of another tool was given and gave back: its parameters a line each, its result as
 * text, images or a tree, and a button that copies both as recorded. A plan shows its entries.
 */
export function ToolDetails({ row }: ToolDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { step } = row;
	const input = useConversationText(step.input);
	const output = useConversationText(step.output);
	const inputEntries = useMemo(() => structuredData(input), [input]);
	const outputEntries = useMemo(() => structuredData(output), [output]);
	if (step.plan !== null) {
		return (
			<ul className={styles['plan']}>
				{step.plan.map((entry, index) => (
					// A plan's entries keep their order and have no identity of their own.
					<li key={index} className={styles['entry']} data-status={entry.status}>
						<ProductIcon name={entry.status === 'completed' ? 'check' : 'circle-outline'} />
						<span>{entry.text}</span>
					</li>
				))}
			</ul>
		);
	}
	const raw = rawData(input, output);
	return (
		<div className={styles['root']}>
			{step.input === null ? null : (
				<section className={styles['section']}>
					<h4 className={styles['heading']}>
						{intl.formatMessage(agentConversationMessages.input)}
					</h4>
					<div className={styles['box']}>
						{inputEntries === null ? (
							<OutputLines
								quiet
								part='input'
								row={row}
								tail={false}
								terminal={false}
								text={step.input}
							/>
						) : (
							<ValueTree entries={inputEntries} part='in' row={row} />
						)}
					</div>
				</section>
			)}
			{step.output === null && step.images.length === 0 ? null : (
				<section className={styles['section']}>
					<h4 className={styles['heading']}>
						{intl.formatMessage(agentConversationMessages.output)}
					</h4>
					{step.images.length > 0 ? <ImageThumbnails align='start' images={step.images} /> : null}
					{step.output === null ? null : (
						<div className={styles['box']}>
							{outputEntries === null ? (
								<OutputLines
									quiet
									part='output'
									row={row}
									tail={false}
									terminal={false}
									text={step.output}
								/>
							) : (
								<ValueTree entries={outputEntries} part='out' row={row} />
							)}
						</div>
					)}
					{step.outputCut === null ? null : <OutputCutNote cut={step.outputCut} />}
				</section>
			)}
			{raw === null ? null : (
				<div className={styles['actions']}>
					<CopyButton
						label={intl.formatMessage(agentConversationMessages.detailsCopyRaw)}
						text={() => raw}
					/>
				</div>
			)}
		</div>
	);
}
