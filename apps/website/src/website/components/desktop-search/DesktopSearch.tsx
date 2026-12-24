import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { Codicon } from '../codicon/Codicon';
import { cueOf, typedOf } from '../figure/figure-attributes';
import type { Cue, Typing } from '../figure/tellStory';
import styles from './DesktopSearch.module.css';

/** What a result is, in the order the list shows them. */
const KINDS = ['agents', 'workspaces', 'actions', 'settings', 'files'] as const;
type DesktopSearchKind = (typeof KINDS)[number];

const KIND_MESSAGES = {
	agents: workbenchMessages.searchFilterAgents,
	workspaces: workbenchMessages.searchFilterWorkspaces,
	actions: workbenchMessages.searchFilterActions,
	settings: workbenchMessages.searchFilterSettings,
	files: workbenchMessages.searchFilterFiles,
} as const;

/** A row of the list: its icon, its label, what it is or where it lies, and at its end its state in
 * words or the keys that do the same. */
interface DesktopSearchRow {
	readonly icon: ReactNode;
	readonly label: string;
	readonly detail?: string;
	readonly end?: string;
	readonly keys?: string;
}

interface DesktopSearchResult extends DesktopSearchRow {
	readonly kind: DesktopSearchKind;
}

/**
 * The product's Search over its window, which it dims: the field, the filters, the list and the keys
 * that work in it. Before anything is typed the list leads with the Agents that wait for the person
 * (`waiting`), then what else it suggests; from `finds` on it holds what matches `query`, the best match
 * first (`found`). Its words are product chrome and follow the page language. It is a DesktopWindow's
 * `over`.
 */
export function DesktopSearch({
	query,
	typing,
	waiting,
	suggested,
	found,
	finds,
	cue,
}: {
	query: string;
	typing: Typing;
	waiting: readonly DesktopSearchRow[];
	suggested: readonly DesktopSearchRow[];
	found: readonly DesktopSearchResult[];
	finds: Cue;
	cue: Cue;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const before: Cue = { from: 0, until: finds.from, shown: !finds.shown };
	const untyped: Cue = { from: 0, until: typing.from, shown: !typing.shown };
	const [top, ...others] = found;
	return (
		<div className={styles['layer']} data-cue={cueOf(cue)}>
			<div className={styles['surface']}>
				<div className={styles['field']}>
					<Codicon name='search' />
					<span className={styles['input']}>
						<span className={styles['query']} data-typed={typedOf(typing)}>
							{query}
						</span>
						<span className={styles['caret']} />
						<span className={styles['placeholder']} data-cut='' data-cue={cueOf(untyped)}>
							{t(workbenchMessages.searchInputAll)}
						</span>
					</span>
					<span className={styles['count']} data-cut='' data-cue={cueOf(finds)}>
						{t(workbenchMessages.searchResultsCount, { count: found.length })}
					</span>
				</div>
				<div className={styles['filters']}>
					<span className={styles['filter']} data-selected=''>
						{t(workbenchMessages.searchFilterAll)}
					</span>
					{KINDS.map((kind) => (
						<span className={styles['filter']} key={kind}>
							{t(KIND_MESSAGES[kind])}
							<span className={styles['matches']} data-cut='' data-cue={cueOf(finds)}>
								{found.filter((result) => result.kind === kind).length}
							</span>
						</span>
					))}
				</div>
				<div className={styles['list']} data-cut='' data-cue={cueOf(before)}>
					<Section title={t(workbenchMessages.searchGroupWaiting)} rows={waiting} highlighted />
					<Section title={t(workbenchMessages.searchGroupSuggested)} rows={suggested} />
				</div>
				<div className={styles['list']} data-cut='' data-cue={cueOf(finds)}>
					{top === undefined ? null : (
						<Section
							title={t(workbenchMessages.searchGroupTop)}
							rows={[top]}
							query={query}
							highlighted
						/>
					)}
					{KINDS.map((kind) => ({
						kind,
						rows: others.filter((result) => result.kind === kind),
					}))
						.filter(({ rows }) => rows.length > 0)
						.map(({ kind, rows }) => (
							<Section key={kind} title={t(KIND_MESSAGES[kind])} rows={rows} query={query} />
						))}
				</div>
				<div className={styles['footer']}>
					<Hint keys={['↑', '↓']} label={t(workbenchMessages.searchFooterSelect)} />
					<Hint keys={['Enter']} label={t(workbenchMessages.searchFooterGoToAgent)} />
					<Hint keys={['Tab']} label={t(workbenchMessages.searchFooterFilter)} />
					<Hint keys={['Esc']} label={t(workbenchMessages.searchFooterClose)} />
				</div>
			</div>
		</div>
	);
}

/** The rows of one kind under its name; the keys act on the first where it is `highlighted`. */
function Section({
	title,
	rows,
	query = '',
	highlighted = false,
}: {
	title: string;
	rows: readonly DesktopSearchRow[];
	query?: string;
	highlighted?: boolean;
}): ReactElement {
	return (
		<>
			<span className={styles['section']}>{title}</span>
			{rows.map(({ icon, label, detail, end, keys }, position) => (
				<span
					className={styles['row']}
					key={`${label} ${detail ?? ''}`}
					data-active={highlighted && position === 0 ? '' : undefined}
				>
					<span className={styles['icon']}>{icon}</span>
					<span className={styles['text']}>
						<span className={styles['label']}>
							<Matched text={label} query={query} />
						</span>
						{detail === undefined ? null : (
							<span className={styles['detail']}>
								<Matched text={detail} query={query} />
							</span>
						)}
					</span>
					{end === undefined ? null : <span className={styles['end']}>{end}</span>}
					{keys === undefined ? null : <kbd className={styles['key']}>{keys}</kbd>}
				</span>
			))}
		</>
	);
}

/** A text with the letters that match `query` in the product's color for them. */
function Matched({ text, query }: { text: string; query: string }): ReactElement {
	const from = query === '' ? -1 : text.toLowerCase().indexOf(query);
	if (from === -1) return <>{text}</>;
	const until = from + query.length;
	return (
		<>
			{text.slice(0, from)}
			<span className={styles['match']}>{text.slice(from, until)}</span>
			{text.slice(until)}
		</>
	);
}

function Hint({ keys, label }: { keys: readonly string[]; label: string }): ReactElement {
	return (
		<span className={styles['hint']}>
			<span className={styles['keys']}>
				{keys.map((key) => (
					<kbd className={styles['key']} key={key}>
						{key}
					</kbd>
				))}
			</span>
			{label}
		</span>
	);
}
