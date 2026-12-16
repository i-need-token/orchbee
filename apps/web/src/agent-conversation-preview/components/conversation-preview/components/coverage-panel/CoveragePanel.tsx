import { agentConversationPreviewMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

import type { CensusEntry } from '../../../../../agent-conversation-coverage';
import {
	CONVERSATION_FORMS,
	type ConversationForm,
} from '../../../../../agent-conversation-policy';
import type { CoverageScan, ScannedEntry, ScannedForm } from '../../../../CoverageScan';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import { SegmentedChoice } from '../segmented-choice/SegmentedChoice';
import { FormList } from './components/form-list/FormList';
import styles from './CoveragePanel.module.css';
import { FORM_LABELS, LANDING_LABELS } from './utils/conversation-form-labels';

const messages = agentConversationPreviewMessages;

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

/** The example of a form last brought into sight, in the opening it belongs to. */
interface ShownExample {
	readonly opening: number;
	readonly form: ConversationForm;
	readonly at: number;
}

/**
 * Whether everything shows: what types of record the open conversation and every picked record
 * hold, how many of each, and where each lands, with the unrecognized ones first; then the forms
 * the view showed of them, each with a way to its examples. It names types, forms and counts only,
 * never what a record says.
 */
export function CoveragePanel({ library, opened, scan }: CoveragePanelProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [scope, setScope] = useState<Scope>('conversation');
	const [shown, setShown] = useState<ShownExample | null>(null);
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
		const { census, forms, opening } = openedState;
		if (census === null) {
			return <p className={styles['note']}>{intl.formatMessage(messages.coverageReading)}</p>;
		}
		const showExample = (form: ConversationForm): void => {
			const examples = forms?.find((count) => count.form === form)?.examples ?? [];
			const at =
				shown?.opening === opening && shown.form === form ? (shown.at + 1) % examples.length : 0;
			const place = examples[at];
			if (place === undefined) return;
			opened.reveal({ kind: 'place', place });
			setShown({ at, form, opening });
		};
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
				<h3 className={styles['section']}>{intl.formatMessage(messages.coverageForms)}</h3>
				{forms === null ? (
					<p className={styles['note']}>{intl.formatMessage(messages.coverageFormsReading)}</p>
				) : (
					<FormList
						action={(form) => {
							const examples = forms.find((count) => count.form === form)?.examples.length ?? 0;
							const current = shown?.opening === opening && shown.form === form ? shown : null;
							return {
								label:
									current === null
										? intl.formatMessage(messages.coverageExample)
										: intl.formatMessage(messages.coverageNextExample, {
												at: ((current.at + 1) % examples) + 1,
												count: examples,
											}),
								run: () => showExample(form),
							};
						}}
						forms={forms}
					/>
				)}
			</>
		);
	};

	const openMost = (entry: ScannedEntry): void => {
		const summary = libraryState.summaries.find(({ fileId }) => fileId === entry.most.fileId);
		if (summary !== undefined) opened.open(summary);
	};

	const openFormMost = (form: ScannedForm): void => {
		const summary = libraryState.summaries.find(({ fileId }) => fileId === form.most.fileId);
		if (summary !== undefined) opened.open(summary, form.form);
	};

	const neverSeen = (forms: readonly ScannedForm[]): string => {
		const seen = new Set(forms.map(({ form }) => form));
		return CONVERSATION_FORMS.filter((form) => !seen.has(form))
			.map((form) => intl.formatMessage(FORM_LABELS[form]))
			.join(intl.formatMessage(messages.coverageFormSeparator));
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
						<h3 className={styles['section']}>{intl.formatMessage(messages.coverageForms)}</h3>
						<FormList
							action={(form) => {
								const scanned = scanState.forms.find((one) => one.form === form);
								return scanned === undefined
									? null
									: {
											label: intl.formatMessage(messages.coverageFormMost, {
												count: scanned.most.count,
												file: fileLabel(library.fileOf(scanned.most.fileId)),
											}),
											run: () => openFormMost(scanned),
										};
							}}
							forms={scanState.forms}
						/>
						{scanState.kind === 'done' && scanState.forms.length < CONVERSATION_FORMS.length ? (
							<p className={styles['note']}>
								{intl.formatMessage(messages.coverageNeverSeen, {
									forms: neverSeen(scanState.forms),
								})}
							</p>
						) : null}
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
