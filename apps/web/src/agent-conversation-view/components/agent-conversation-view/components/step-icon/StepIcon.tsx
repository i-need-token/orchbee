import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { StepPresentation } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { stepIcon } from '../../utils/step-icons';
import styles from './StepIcon.module.css';

interface StepIconProps {
	readonly presentation: StepPresentation;
}

/** The outcomes that are a step's own failure, which its sign shows. */
const FAILURES: ReadonlySet<StepPresentation['outcome']['kind']> = new Set([
	'blocked',
	'exit-code',
	'failed',
	'timed-out',
]);

/**
 * What a step's line shows before its words: the icon of its kind, red where it failed, and while it
 * is under way or waits for the person, the hexagon of that state, as the Agent's own row shows it.
 */
export function StepIcon({ presentation }: StepIconProps): ReactNode {
	const { kind } = presentation.outcome;
	if (kind === 'running') return <AgentStateGlyph status={{ shape: 'hex', tone: 'working' }} />;
	if (kind === 'awaiting') return <AgentStateGlyph status={{ shape: 'hex', tone: 'attention' }} />;
	return (
		<span className={styles['root']} data-failed={FAILURES.has(kind) ? '' : undefined}>
			<ProductIcon name={stepIcon(presentation)} />
		</span>
	);
}
