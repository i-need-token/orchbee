import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import styles from './AgentMarquee.module.css';

// The Agents shown by their marks, out of more than thirty that Orchbee knows.
const AGENTS = [
	'Claude Code',
	'Codex',
	'Antigravity CLI',
	'Grok',
	'Oh My Pi',
	'Pi',
	'OpenCode',
	'GitHub Copilot',
	'Cursor',
	'Cline',
	'Amp',
	'Kilo Code',
	'Kimi',
	'Qwen Code',
	'Kiro CLI',
] as const;

/**
 * The marks and names of Agents in one row that drifts by without an end: the row stands twice, and
 * by the time the first has gone the second is in its place. Without motion one row stands still and
 * wraps.
 */
export function AgentMarquee(): ReactElement {
	return (
		<div className={styles['marquee']}>
			<div className={styles['track']}>
				<Row />
				<Row again />
			</div>
		</div>
	);
}

function Row({ again = false }: { again?: boolean }): ReactElement {
	return (
		<ul className={styles['row']} aria-hidden={again ? 'true' : undefined}>
			{AGENTS.map((name) => {
				const mark = AGENT_MARK_DRAWINGS.get(name);
				return (
					<li className={styles['agent']} key={name}>
						{mark === undefined ? null : <AgentMark drawing={mark} size='large' />}
						{name}
					</li>
				);
			})}
		</ul>
	);
}
