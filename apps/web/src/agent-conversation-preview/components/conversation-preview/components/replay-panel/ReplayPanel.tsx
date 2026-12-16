import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { PreviewReplay, ReplaySpeed } from '../../../../PreviewReplay';
import { SegmentedChoice } from '../segmented-choice/SegmentedChoice';
import styles from './ReplayPanel.module.css';

interface ReplayPanelProps {
	readonly opened: OpenedTranscript;
	readonly replay: PreviewReplay;
}

const SPEEDS: readonly ReplaySpeed[] = [1, 10, 100];

/**
 * The replay of the conversation's longest turn: how fast it goes, and starting, pausing, stepping
 * and stopping it. It starts once all of the record is read.
 */
export function ReplayPanel({ opened, replay }: ReplayPanelProps): ReactNode {
	const intl = useOrchbeeIntl();
	const shown = useSyncExternalStore(opened.subscribe, opened.state);
	const { replay: run, speed } = useSyncExternalStore(replay.subscribe, replay.state);
	const messages = agentConversationPreviewMessages;
	const title = intl.formatMessage(messages.replayTitle);
	const current = shown.kind === 'shown' && run?.opening === shown.opening ? run : null;
	let actions: ReactNode;
	if (current === null) {
		actions = (
			<Button
				disabled={shown.kind !== 'shown' || !shown.complete}
				size='xs'
				type='button'
				variant='outline'
				onClick={() => replay.start()}
			>
				{intl.formatMessage(messages.replayStart)}
			</Button>
		);
	} else {
		actions = (
			<>
				<Button
					disabled={current.ended}
					size='xs'
					type='button'
					variant='outline'
					onClick={() => (current.playing ? replay.pause() : replay.resume())}
				>
					{intl.formatMessage(current.playing ? messages.replayPause : messages.replayResume)}
				</Button>
				<Button
					disabled={current.ended}
					size='xs'
					type='button'
					variant='outline'
					onClick={() => replay.step()}
				>
					{intl.formatMessage(messages.replayStep)}
				</Button>
				<Button size='xs' type='button' variant='outline' onClick={() => replay.stop()}>
					{intl.formatMessage(messages.replayStop)}
				</Button>
			</>
		);
	}
	return (
		<section aria-label={title} className={styles['root']}>
			<h2 className={styles['title']}>{title}</h2>
			<SegmentedChoice<ReplaySpeed>
				label={intl.formatMessage(messages.replaySpeed)}
				options={SPEEDS.map((value) => ({
					label: intl.formatMessage(messages.replaySpeedTimes, { speed: value }),
					value,
				}))}
				value={speed}
				onChange={(value) => replay.setSpeed(value)}
			/>
			<div className={styles['actions']}>{actions}</div>
			{current?.ended === true ? (
				<p className={styles['status']}>{intl.formatMessage(messages.replayEnded)}</p>
			) : null}
		</section>
	);
}
