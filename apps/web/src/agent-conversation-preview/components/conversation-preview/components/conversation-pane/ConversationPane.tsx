import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ViewProgress } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { AgentConversationView } from '../../../../../agent-conversation-view';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { PreviewNotice } from '../../../../PreviewNotice';
import type { PreviewReplay } from '../../../../PreviewReplay';
import type { PreviewScenarios } from '../../../../PreviewScenarios';
import type { PreviewSettings } from '../../../../PreviewSettings';
import { NoticeLine } from './components/notice-line/NoticeLine';
import styles from './ConversationPane.module.css';
import { useScenarioIsland } from './hooks/useScenarioIsland';

interface ConversationPaneProps {
	readonly notice: PreviewNotice;
	readonly opened: OpenedTranscript;
	readonly replay: PreviewReplay;
	readonly scenarios: PreviewScenarios;
	readonly settings: PreviewSettings;
}

/**
 * The chosen scenario, or else the chosen conversation or a replay of its longest turn, as wide as the
 * width switch says and hidden while the switch hides it; or what stands in its place. The page's
 * word on a press it cannot carry out shows over it.
 */
export function ConversationPane({
	notice,
	opened,
	replay,
	scenarios,
	settings,
}: ConversationPaneProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(opened.subscribe, opened.state);
	const replayed = useSyncExternalStore(replay.subscribe, replay.state).replay;
	const scenario = useSyncExternalStore(scenarios.subscribe, scenarios.state);
	const island = useScenarioIsland(scenario);
	const { hidden, internalSteps, touch, width } = useSyncExternalStore(
		settings.subscribe,
		settings.state,
	);
	const messages = agentConversationPreviewMessages;
	let content: ReactNode;
	if (scenario.kind === 'shown') {
		content = (
			<AgentConversationView
				key={`scenario-${String(scenario.serial)}`}
				feed={scenario.feed}
				hoverless={touch}
				island={island}
				ports={scenario.ports}
				revealRequest={null}
				showInternalSteps={internalSteps}
				trail={null}
			/>
		);
	} else {
		switch (state.kind) {
			case 'none':
				content = <p className={styles['status']}>{intl.formatMessage(messages.choose)}</p>;
				break;
			case 'opening':
				content = (
					<>
						<ViewProgress label={intl.formatMessage(messages.opening)} />
						<p className={styles['status']}>{intl.formatMessage(messages.opening)}</p>
					</>
				);
				break;
			case 'failed':
				content = (
					<div className={styles['status']}>
						<p className={styles['failure']}>{intl.formatMessage(messages.openFailed)}</p>
						<Button size='sm' type='button' variant='outline' onClick={() => opened.retry()}>
							{intl.formatMessage(messages.retry)}
						</Button>
					</div>
				);
				break;
			case 'shown': {
				const shown = replayed?.opening === state.opening ? replayed : null;
				content = (
					<AgentConversationView
						key={
							shown === null ? `record-${String(state.opening)}` : `replay-${String(shown.serial)}`
						}
						feed={shown?.feed ?? state.feed}
						hoverless={touch}
						ports={state.ports}
						revealRequest={state.revealRequest}
						showInternalSteps={internalSteps}
						trail={state.trail}
					/>
				);
				break;
			}
		}
	}
	return (
		<main className={styles['root']}>
			<div
				className={styles['frame']}
				data-width={width}
				hidden={hidden}
				style={{
					'--ob-comp-agent-conversation-preview-width':
						width === 'full' ? '100%' : `${String(width)}px`,
				}}
			>
				{content}
				<NoticeLine notice={notice} />
			</div>
		</main>
	);
}
