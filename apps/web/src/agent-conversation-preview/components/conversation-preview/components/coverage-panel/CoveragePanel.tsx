import { agentConversationPreviewMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

import type { CensusEntry, RecordLanding } from '../../../../../agent-conversation-coverage';
import type { CoverageScan, ScannedEntry } from '../../../../CoverageScan';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import { SegmentedChoice } from '../segmented-choice/SegmentedChoice';
import styles from './CoveragePanel.module.css';

const messages = agentConversationPreviewMessages;

const LANDING_LABELS = {
	background: messages.landingBackground,
	controls: messages.landingControls,
	details: messages.landingDetails,
	divider: messages.landingDivider,
	duplicate: messages.landingDuplicate,
	error: messages.landingError,
	fold: messages.landingFold,
	header: messages.landingHeader,
	internal: messages.landingInternal,
	later: messages.landingLater,
	message: messages.landingMessage,
	'model-context': messages.landingModelContext,
	notice: messages.landingNotice,
	plan: messages.landingPlan,
	question: messages.landingQuestion,
	step: messages.landingStep,
	subagent: messages.landingSubagent,
	text: messages.landingText,
	thinking: messages.landingThinking,
	trigger: messages.landingTrigger,
	unrecognized: messages.landingUnrecognized,
} as const satisfies Record<RecordLanding, unknown>;

type Scope = 'all' | 'conversation';

interface CoveragePanelProps {
	readonly library: TranscriptLibrary;
	readonly opened: OpenedTranscript;
	readonly scan: CoverageScan;
}

/** Unrecognized records first, then the most common. */
function ordered<Entry extends CensusEntry>(entries: readonly Entry[]): Entry[] {
	return [...entries].sort(
		(one, other) =>
			Number(other.landing === 'unrecognized') - Number(one.landing === 'unrecognized') ||
			other.count - one.count,
	);
}

function summaryLine(intl: IntlShape, entries: readonly CensusEntry[]): string {
	let unrecognized = 0;
	const types = new Set<string>();
	for (const entry of entries) {
		types.add(entry.type);
		if (entry.landing === 'unrecognized') unrecognized += entry.count;
	}
	return intl.formatMessage(messages.coverageSummary, { types: types.size, unrecognized });
}

/** The end of a record's path, which tells it apart without its folders. */
function fileLabel(file: File | undefined): string {
	if (file === undefined) return '';
	const path = file.webkitRelativePath === '' ? file.name : file.webkitRelativePath;
	return path.split('/').slice(-2).join('/');
}

/**
 * Whether everything shows: what types of record the open conversation and every picked record
 * hold, how many of each, and where each lands, with the unrecognized ones first. It names types
 * and counts only, never what a record says.
 */
export function CoveragePanel({ library, opened, scan }: CoveragePanelProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [scope, setScope] = useState<Scope>('conversation');
	const openedState = useSyncExternalStore(opened.subscribe, opened.state);
	const scanState = useSyncExternalStore(scan.subscribe, scan.state);
	const libraryState = useSyncExternalStore(library.subscribe, library.state);
	const title = intl.formatMessage(messages.coverageTitle);
	const landing = (entry: CensusEntry): string => intl.formatMessage(LANDING_LABELS[entry.landing]);

	const conversationBody = (): ReactNode => {
		if (openedState.kind !== 'shown') {
			return (
				<p className={styles['note']}>{intl.formatMessage(messages.coverageNoConversation)}</p>
			);
		}
		const { census } = openedState;
		if (census === null) {
			return <p className={styles['note']}>{intl.formatMessage(messages.coverageReading)}</p>;
		}
		return (
			<>
				<p className={styles['summary']}>{summaryLine(intl, census)}</p>
				<ul className={styles['entries']}>
					{ordered(census).map((entry) => (
						<li
							key={`${entry.landing} ${entry.type}`}
							className={styles['entry']}
							data-unrecognized={entry.landing === 'unrecognized' || undefined}
						>
							<span className={styles['type']}>{entry.type}</span>
							<span className={styles['count']}>{intl.formatNumber(entry.count)}</span>
							<span className={styles['landing']}>{landing(entry)}</span>
						</li>
					))}
				</ul>
			</>
		);
	};

	const openMost = (entry: ScannedEntry): void => {
		const summary = libraryState.summaries.find(({ fileId }) => fileId === entry.most.fileId);
		if (summary !== undefined) opened.open(summary);
	};

	const allBody = (): ReactNode => {
		const scanning = scanState.kind === 'scanning';
		const files = libraryState.summaries.length;
		return (
			<>
				<div className={styles['actions']}>
					{scanning ? (
						<Button size='xs' type='button' variant='outline' onClick={() => scan.cancel()}>
							{intl.formatMessage(messages.coverageStop)}
						</Button>
					) : (
						<Button
							disabled={files === 0}
							size='xs'
							type='button'
							variant='outline'
							onClick={() => scan.start()}
						>
							{intl.formatMessage(messages.coverageScan)}
						</Button>
					)}
				</div>
				{files === 0 && scanState.kind === 'idle' && (
					<p className={styles['note']}>{intl.formatMessage(messages.coverageNoRecords)}</p>
				)}
				{scanState.kind !== 'idle' && (
					<>
						<p className={styles['summary']}>
							{intl.formatMessage(messages.coverageScanned, {
								done: scanState.done,
								total: scanState.total,
							})}
							{scanState.failed > 0 &&
								` · ${intl.formatMessage(messages.coverageUnreadable, { count: scanState.failed })}`}
						</p>
						<p className={styles['summary']}>{summaryLine(intl, scanState.entries)}</p>
						<ul className={styles['entries']}>
							{ordered(scanState.entries).map((entry) => (
								<li
									key={`${entry.landing} ${entry.type}`}
									className={styles['entry']}
									data-unrecognized={entry.landing === 'unrecognized' || undefined}
								>
									<span className={styles['type']}>{entry.type}</span>
									<span className={styles['count']}>{intl.formatNumber(entry.count)}</span>
									<span className={styles['landing']}>{landing(entry)}</span>
									<button className={styles['most']} type='button' onClick={() => openMost(entry)}>
										{intl.formatMessage(messages.coverageMost, {
											count: entry.most.count,
											file: fileLabel(library.fileOf(entry.most.fileId)),
										})}
									</button>
								</li>
							))}
						</ul>
					</>
				)}
			</>
		);
	};

	return (
		<section aria-label={title} className={styles['root']}>
			<h2 className={styles['title']}>{title}</h2>
			<SegmentedChoice<Scope>
				label={intl.formatMessage(messages.coverageScope)}
				options={[
					{ label: intl.formatMessage(messages.coverageConversation), value: 'conversation' },
					{ label: intl.formatMessage(messages.coverageAll), value: 'all' },
				]}
				value={scope}
				onChange={setScope}
			/>
			{scope === 'conversation' ? conversationBody() : allBody()}
		</section>
	);
}
