import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationPreviewMessages,
	agentObservationMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { AgentConversationSource } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import type { TranscriptSummary } from '../../../../../agent-transcripts';
import { fileSizeText } from '../../../../../code-editor';
import type { OpenedTranscript } from '../../../../OpenedTranscript';
import type { TranscriptLibrary } from '../../../../TranscriptLibrary';
import styles from './TranscriptList.module.css';

interface TranscriptListProps {
	readonly library: TranscriptLibrary;
	readonly opened: OpenedTranscript;
}

type ListEntry =
	| { readonly kind: 'group'; readonly key: string; readonly workspace: string | null }
	| { readonly kind: 'item'; readonly key: string; readonly summary: TranscriptSummary };

/** The heights of a folder's heading and a conversation's entry, as the stylesheet sets them. */
const GROUP_HEIGHT = 32;
const ITEM_HEIGHT = 48;
/** How far past the list's edges entries are drawn, so that a scroll meets entries already there. */
const OVERSCAN = 480;

const SOURCE_NAMES = {
	antigravity: agentObservationMessages.providerAntigravityCli,
	'claude-code': agentObservationMessages.providerClaudeCode,
	codex: agentObservationMessages.providerCodex,
} as const satisfies Record<AgentConversationSource, unknown>;

/** The conversations whose titles hold the filter, by folder, the newest folder and conversation first. */
function listEntries(summaries: readonly TranscriptSummary[], filter: string): ListEntry[] {
	const needle = filter.trim().toLocaleLowerCase();
	const groups = new Map<string | null, TranscriptSummary[]>();
	for (const summary of summaries) {
		if (needle !== '' && !(summary.title ?? '').toLocaleLowerCase().includes(needle)) continue;
		const group = groups.get(summary.workspace);
		if (group === undefined) groups.set(summary.workspace, [summary]);
		else group.push(summary);
	}
	const ordered = [...groups].map(([workspace, members]) => {
		members.sort((one, other) => other.updatedAt - one.updatedAt);
		return { members, newest: members[0]?.updatedAt ?? 0, workspace };
	});
	ordered.sort((one, other) => other.newest - one.newest);
	return ordered.flatMap(({ members, workspace }): ListEntry[] => [
		{ key: `g:${workspace ?? ''}`, kind: 'group', workspace },
		...members.map(
			(summary): ListEntry => ({ key: `i:${String(summary.fileId)}`, kind: 'item', summary }),
		),
	]);
}

/** The index of the first start past `value`. */
function after(starts: readonly number[], value: number): number {
	let low = 0;
	let high = starts.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((starts[middle] ?? 0) <= value) low = middle + 1;
		else high = middle;
	}
	return low;
}

function statusText(
	intl: IntlShape,
	library: ReturnType<TranscriptLibrary['state']>,
	shown: number,
): string {
	const messages = agentConversationPreviewMessages;
	if (!library.picked) return intl.formatMessage(messages.empty);
	if (library.failed) return intl.formatMessage(messages.listFailed);
	if (library.done < library.total) {
		return intl.formatMessage(messages.listing, { done: library.done, total: library.total });
	}
	return intl.formatMessage(messages.count, { count: shown });
}

/**
 * The conversations among the picked records, by folder, which a title filter narrows. It draws only
 * the entries near what shows, as a folder of records holds thousands of them.
 */
export function TranscriptList({ library, opened }: TranscriptListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(library.subscribe, library.state);
	const openedState = useSyncExternalStore(opened.subscribe, opened.state);
	const [filter, setFilter] = useState('');
	const [frame, setFrame] = useState({ height: 0, top: 0 });
	const entries = useMemo(() => listEntries(state.summaries, filter), [state.summaries, filter]);
	const layout = useMemo(() => {
		const starts: number[] = [];
		let total = 0;
		for (const entry of entries) {
			starts.push(total);
			total += entry.kind === 'group' ? GROUP_HEIGHT : ITEM_HEIGHT;
		}
		return { starts, total };
	}, [entries]);
	const scrollerReference = useMemoizedFn((element: HTMLDivElement | null) => {
		if (element === null) return undefined;
		const observer = new ResizeObserver(() =>
			setFrame({ height: element.clientHeight, top: element.scrollTop }),
		);
		observer.observe(element);
		return () => observer.disconnect();
	});
	const first = Math.max(0, after(layout.starts, frame.top - OVERSCAN) - 1);
	const last = after(layout.starts, frame.top + frame.height + OVERSCAN);
	const chosen = openedState.kind === 'none' ? null : openedState.summary.fileId;
	const messages = agentConversationPreviewMessages;
	const shown = entries.reduce((count, entry) => count + (entry.kind === 'item' ? 1 : 0), 0);
	return (
		<nav aria-label={intl.formatMessage(messages.title)} className={styles['root']}>
			<div className={styles['header']}>
				<Input
					aria-label={intl.formatMessage(messages.filter)}
					placeholder={intl.formatMessage(messages.filter)}
					value={filter}
					onChange={(event) => setFilter(event.currentTarget.value)}
				/>
				<p className={styles['status']}>{statusText(intl, state, shown)}</p>
			</div>
			<div
				ref={scrollerReference}
				className={styles['scroller']}
				onScroll={(event) =>
					setFrame({ height: event.currentTarget.clientHeight, top: event.currentTarget.scrollTop })
				}
			>
				<div
					className={styles['content']}
					style={{
						'--ob-comp-agent-conversation-preview-list-height': `${String(layout.total)}px`,
					}}
				>
					<div
						className={styles['window']}
						style={{
							'--ob-comp-agent-conversation-preview-list-offset': `${String(layout.starts[first] ?? 0)}px`,
						}}
					>
						{entries.slice(first, last).map((entry) => {
							if (entry.kind === 'group') {
								return (
									<p
										key={entry.key}
										className={styles['group']}
										title={entry.workspace ?? undefined}
									>
										{entry.workspace === null
											? intl.formatMessage(messages.noFolder)
											: withoutDirectionControls(entry.workspace)}
									</p>
								);
							}
							const { summary } = entry;
							const facts = [
								intl.formatMessage(SOURCE_NAMES[summary.source]),
								fileSizeText(intl, summary.size),
								...(summary.subagent ? [intl.formatMessage(messages.subagent)] : []),
							];
							return (
								<button
									key={entry.key}
									aria-current={summary.fileId === chosen ? 'true' : undefined}
									className={styles['item']}
									type='button'
									onClick={() => opened.open(summary)}
								>
									<span className={styles['line']}>
										<span className={styles['name']}>
											{summary.title === null
												? intl.formatMessage(messages.untitled)
												: withoutDirectionControls(summary.title)}
										</span>
										<span className={styles['time']}>
											{intl.formatDate(summary.updatedAt, {
												day: 'numeric',
												hour: '2-digit',
												minute: '2-digit',
												month: 'short',
											})}
										</span>
									</span>
									<span className={styles['facts']}>{facts.join(' · ')}</span>
								</button>
							);
						})}
					</div>
				</div>
			</div>
		</nav>
	);
}
