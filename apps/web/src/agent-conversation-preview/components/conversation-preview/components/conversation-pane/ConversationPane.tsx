import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ViewProgress } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { AgentConversationView } from '../../../../../agent-conversation-view';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { PreviewReplay } from '../../../../PreviewReplay';
import type { PreviewSettings } from '../../../../PreviewSettings';
import styles from './ConversationPane.module.css';

interface ConversationPaneProps {
	readonly opened: OpenedTranscript;
	readonly replay: PreviewReplay;
	readonly settings: PreviewSettings;
}

/**
 * The chosen conversation, or a replay of its longest turn, as wide as the width switch says and
 * hidden while the switch hides it; or what stands in its place.
 */
export function ConversationPane({ opened, replay, settings }: ConversationPaneProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(opened.subscribe, opened.state);
	const replayed = useSyncExternalStore(replay.subscribe, replay.state).replay;
	const { hidden, internalSteps, width } = useSyncExternalStore(settings.subscribe, settings.state);
	const messages = agentConversationPreviewMessages;
	let content: ReactNode;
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
					ports={state.ports}
					revealRequest={state.revealRequest}
					showInternalSteps={internalSteps}
					trail={state.trail}
				/>
			);
			break;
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
			</div>
		</main>
	);
}
