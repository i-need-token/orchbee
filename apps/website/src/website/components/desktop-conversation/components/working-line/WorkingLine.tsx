import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { cueOf, stillOf, trackOf } from '../../../figure/figure-attributes';
import type { Changing, Cue } from '../../../figure/tellStory';
import { StateGlyph } from '../../../state-glyph/StateGlyph';
import { ProcessLine } from '../process-line/ProcessLine';
import { StepWords, type DesktopAgentStep } from '../step-words/StepWords';
import styles from './WorkingLine.module.css';

/** What an Agent is at during `cue`: a step that goes on, or thinking. */
export interface DesktopAgentWork {
	readonly at: DesktopAgentStep | 'thinking';
	readonly cue: Cue;
}

/** The last line of a turn that goes on, under the hexagon of an Agent at work: what the Agent is at, one
 * thing after the other, and how long the turn has gone on (`clock`). */
export function WorkingLine({
	works,
	clock,
	cue,
}: {
	works: readonly DesktopAgentWork[];
	clock: Changing<string>;
	cue?: Cue | undefined;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<ProcessLine sign={<StateGlyph state='working' host='desktop' />} cue={cue}>
			{works.map(({ at, cue: during }) => (
				<span className={styles['work']} key={during.from} data-cut='' data-cue={cueOf(during)}>
					{at === 'thinking' ? (
						t(agentConversationMessages.activityThinking)
					) : (
						<StepWords step={at} now />
					)}
				</span>
			))}
			<span className={styles['clock']} data-clock={stillOf(clock)} data-clocks={trackOf(clock)} />
		</ProcessLine>
	);
}
