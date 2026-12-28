import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import styles from './AgentMarks.module.css';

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

// The rest of the Agents the product can start, in the order it offers them.
const OTHER_AGENTS = [
	'OpenClaw',
	'Gemini CLI',
	'Hermes',
	'CodeBuddy Code',
	'Command Code',
	'Letta',
	'Droid',
	'Qoder CLI',
	'Devin',
	'Mastracode',
	'Reasonix',
	'Snow CLI',
	'AtomCode',
	'DevEco Code',
	'Doubao CLI',
	'J-Code',
	'Maki',
	'MiMo Code',
	'MiniMax Code',
	'MothX',
	'Muse',
	'Prime Agent',
] as const;

/** The marks of Agents, each over its name, and as the last of them the button that shows those of all
 * the others and takes them away again. */
export function AgentMarks(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<ul className={styles['marks']} data-agent-marks=''>
			{AGENTS.map((name) => (
				<Agent key={name} name={name} />
			))}
			{OTHER_AGENTS.map((name) => (
				<Agent key={name} name={name} hidden />
			))}
			<li className={styles['item']}>
				<button className={styles['agent']} type='button' disabled aria-expanded='false'>
					<svg className={styles['sign']} viewBox='-2.77 -2.77 29.54 29.54' aria-hidden='true'>
						<rect className={styles['tile']} width='24' height='24' rx='6' />
						<path className={styles['dots']} d='M6.5 12h.01M12 12h.01M17.5 12h.01' />
						<path className={styles['chevron']} d='M7.5 14.25 12 9.75l4.5 4.5' />
					</svg>
					<span className={styles['more']}>{t(messages.agentsMore)}</span>
					<span className={styles['fewer']}>{t(messages.agentsFewer)}</span>
				</button>
			</li>
		</ul>
	);
}

function Agent({ name, hidden }: { name: string; hidden?: boolean }): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(name);
	return (
		<li className={styles['item']} hidden={hidden}>
			<span className={styles['agent']}>
				{mark === undefined ? null : <AgentMark drawing={mark} size='large' />}
				{name}
			</span>
		</li>
	);
}
