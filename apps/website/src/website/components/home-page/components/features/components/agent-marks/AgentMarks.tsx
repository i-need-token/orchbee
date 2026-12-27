import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import styles from './AgentMarks.module.css';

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

/** The marks of Agents, each over its name: a row of eight over one of seven, and on a narrower page as
 * many to a row as make it full. */
export function AgentMarks(): ReactElement {
	return (
		<ul className={styles['marks']}>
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
