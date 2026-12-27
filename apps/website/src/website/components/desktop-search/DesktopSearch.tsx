import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { ProductIcon } from '../product-icon/ProductIcon';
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

/** A row of the list: what it is, its icon, its label, whose it is or where it lies, and at its end an
 * Agent's state in words. */
interface DesktopSearchResult {
	readonly kind: DesktopSearchKind;
	readonly icon: ReactNode;
	readonly label: string;
	readonly detail: string;
	readonly end?: string;
}

/**
 * The product's Search, as wide as its holder: the field with what a person typed (`query`), the filters
 * with how many of each kind match, what matches, the best match first (`found`), and the keys that work
 * in it. Its words are product chrome and follow the page language.
 */
export function DesktopSearch({
	query,
	found,
}: {
	query: string;
	found: readonly DesktopSearchResult[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const [top, ...others] = found;
	const kinds = KINDS.map((kind) => ({
		kind,
		rows: others.filter((result) => result.kind === kind),
	})).filter(({ rows }) => rows.length > 0);
	return (
		<div className={styles['surface']}>
			<div className={styles['field']}>
				<ProductIcon name='search' />
				<span className={styles['input']}>
					{query}
					<span className={styles['caret']} />
				</span>
				<span className={styles['count']}>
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
						<span className={styles['count']}>
							{found.filter((result) => result.kind === kind).length}
						</span>
					</span>
				))}
			</div>
			<div className={styles['list']}>
				{top === undefined ? null : (
					<Section title={t(workbenchMessages.searchGroupTop)} rows={[top]} query={query} chosen />
				)}
				{kinds.map(({ kind, rows }) => (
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
	);
}

/** The rows of one kind under its name; the keys act on the first where it is `chosen`. */
function Section({
	title,
	rows,
	query,
	chosen = false,
}: {
	title: string;
	rows: readonly DesktopSearchResult[];
	query: string;
	chosen?: boolean;
}): ReactElement {
	return (
		<>
			<span className={styles['section']}>{title}</span>
			{rows.map(({ icon, label, detail, end }, position) => (
				<span
					className={styles['row']}
					key={`${label} ${detail}`}
					data-active={chosen && position === 0 ? '' : undefined}
				>
					<span className={styles['icon']}>{icon}</span>
					<span className={styles['text']}>
						<span className={styles['label']}>
							<Matched text={label} query={query} />
						</span>
						<span className={styles['detail']}>
							<Matched text={detail} query={query} />
						</span>
					</span>
					{end === undefined ? null : <span className={styles['end']}>{end}</span>}
				</span>
			))}
		</>
	);
}

/** A text with the letters that match `query` in the product's color for them. */
function Matched({ text, query }: { text: string; query: string }): ReactElement {
	const from = text.toLowerCase().indexOf(query);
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
