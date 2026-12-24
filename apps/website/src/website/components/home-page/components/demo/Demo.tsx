import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { AgentMark } from '../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../agent-mark/agent-mark-drawings';
import { Icon } from '../../../icon/Icon';
import { StateGlyph } from '../../../state-glyph/StateGlyph';
import { DemoWindow } from './components/demo-window/DemoWindow';
import styles from './Demo.module.css';

// What each scene shows, in the order they play, each with the state its Agents are in: the three
// lines are also the key to the hexagons in the window.
const SCENES = [
	{ line: messages.demoStart, state: 'working' },
	{ line: messages.demoNeedsYou, state: 'attention' },
	{ line: messages.demoAway, state: 'done' },
] as const;

// The Agents of the window's sidebar, which stay when the window closes, with their states meanwhile.
const AGENTS = [
	{ provider: 'Claude Code', states: '8:working 11:done' },
	{ provider: 'Codex', states: '8:working 10:done' },
	{ provider: 'OpenCode', states: '8:working 9:done' },
	{ provider: 'Antigravity CLI', states: '8:working 11:done' },
] as const;

// The demo: three short lines that say why a person would want Orchbee, over the product's window,
// which shows each of them in turn. `activateDemo` plays the scenes by themselves, and nothing depends
// on scrolling. Without script the window shows the end of the first scene and the lines are plain
// text.
export function Demo(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['demo']} aria-label={t(messages.demoLabel)} data-demo=''>
			<div className={styles['head']}>
				<ol className={styles['scenes']}>
					{SCENES.map(({ line, state }, index) => (
						<li key={line.id}>
							<button
								className={styles['scene']}
								type='button'
								disabled
								aria-current={index === 0 ? 'step' : undefined}
								data-demo-scene={index}
							>
								<span className={styles['track']}>
									<span className={styles['fill']} data-demo-fill='' />
								</span>
								<span className={styles['line']}>
									<StateGlyph state={state} host='desktop' />
									{t(line)}
								</span>
							</button>
						</li>
					))}
				</ol>
				<button
					className={styles['toggle']}
					type='button'
					hidden
					aria-label={t(messages.demoPause)}
					data-demo-toggle=''
					data-pause-label={t(messages.demoPause)}
					data-play-label={t(messages.demoPlay)}
				>
					<span className={styles['pause']}>
						<Icon name='pause' />
					</span>
					<span className={styles['play']}>
						<Icon name='play' />
					</span>
				</button>
			</div>
			<div className={styles['stage']}>
				<div className={styles['away']} aria-hidden='true' data-from={8} data-until={12} hidden>
					<ul className={styles['agents']}>
						{AGENTS.map(({ provider, states }) => {
							const mark = AGENT_MARK_DRAWINGS.get(provider);
							return (
								<li className={styles['agent']} key={provider}>
									{mark === undefined ? null : <AgentMark drawing={mark} large />}
									<StateGlyph state='working' states={states} host='desktop' />
								</li>
							);
						})}
					</ul>
					<p className={styles['note']} data-from={8} data-until={11}>
						{t(messages.demoAwayWorking)}
					</p>
					<p className={styles['note']} data-from={11} hidden>
						{t(messages.demoAwayDone)}
					</p>
				</div>
				<div className={styles['window']}>
					<DemoWindow label={t(messages.demoWindow)} />
				</div>
			</div>
		</section>
	);
}
