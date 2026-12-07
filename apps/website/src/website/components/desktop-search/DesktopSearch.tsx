import {
	agentObservationMessages,
	type MessageDescriptor,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { Codicon } from '../codicon/Codicon';
import { DesktopFileIcon, type DesktopFileType } from '../desktop-file-icon/DesktopFileIcon';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopSearch.module.css';

/** The Agent Search shows as its top hit: its state, its title, its Agent CLI and Workspace. */
export interface DesktopSearchAgent {
	readonly state: Extract<AgentState, 'attention'>;
	readonly title: string;
	readonly cli: string;
	readonly workspace: string;
}

/** A file Search found: its type, name and folder, and which of the two the query matched. */
export interface DesktopSearchFile {
	readonly type: DesktopFileType;
	readonly name: string;
	readonly folder: string;
	readonly matched: 'name' | 'folder';
}

/** How many results of each kind the query found besides the Agent and the files. */
interface DesktopSearchOtherCounts {
	readonly workspaces: number;
	readonly actions: number;
	readonly settings: number;
}

// The filters in the strip's order, after All.
const FILTERS = [
	['agents', workbenchMessages.searchFilterAgents],
	['workspaces', workbenchMessages.searchFilterWorkspaces],
	['actions', workbenchMessages.searchFilterActions],
	['settings', workbenchMessages.searchFilterSettings],
	['files', workbenchMessages.searchFilterFiles],
] as const satisfies readonly (readonly [string, MessageDescriptor])[];

// All lists this many results of a kind before the row that shows them all.
const KIND_CAP = 4;

/** `text` with the first stretch the query matched marked, as the product marks matched words. */
function marked(text: string, query: string): ReactNode {
	const start = text.toLowerCase().indexOf(query.toLowerCase());
	if (start === -1) return text;
	const end = start + query.length;
	return (
		<>
			{text.slice(0, start)}
			<span className={styles['match']}>{text.slice(start, end)}</span>
			{text.slice(end)}
		</>
	);
}

/**
 * The product's Search over the window that opened it, as the desktop application draws it while a
 * query has found an Agent that waits for the person and some files: the scrim over the window, and
 * the box a tenth of the window's height down and below the band of the window's controls,
 * centered, as wide as the window leaves it up to its own width. In it the field with the query and the count, the filter strip with All selected and
 * each kind's count, and the list: the Agent as the top hit, highlighted, with its state at the
 * row's end, then the files, a few of them and a row that shows them all; under the list the key
 * hints. Words that are product chrome follow the page language. Place it in a drawn desktop
 * window, whose controls stay over the scrim.
 */
export function DesktopSearch({
	query,
	agent,
	files,
	others,
}: {
	query: string;
	agent: DesktopSearchAgent;
	files: readonly DesktopSearchFile[];
	others: DesktopSearchOtherCounts;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const counts = { agents: 1, files: files.length, ...others };
	const total = counts.agents + counts.workspaces + counts.actions + counts.settings + counts.files;
	return (
		<>
			<div className={styles['scrim']} />
			<div className={styles['surface']}>
				<div className={styles['scope']}>
					<div className={styles['field']}>
						<Codicon name='search' />
						<span className={styles['input']}>{query}</span>
						<span className={styles['count']}>
							{t(workbenchMessages.searchResultsCount, { count: total })}
						</span>
					</div>
					<div className={styles['filters']}>
						<span className={styles['filter']} data-selected=''>
							{t(workbenchMessages.searchFilterAll)}
						</span>
						{FILTERS.map(([kind, label]) => (
							<span className={styles['filter']} key={kind}>
								{t(label)}
								<span className={styles['filterCount']}>{counts[kind]}</span>
							</span>
						))}
						<span className={styles['filterKeys']}>Tab / Shift+Tab</span>
					</div>
					<div className={styles['list']}>
						<Section label={t(workbenchMessages.searchGroupTop)} />
						<div className={styles['row']} data-highlighted=''>
							<span className={styles['rowIcon']}>
								<StateGlyph state={agent.state} host='desktop' />
							</span>
							<span className={styles['rowContent']}>
								<span className={styles['rowLabel']}>{marked(agent.title, query)}</span>
								<span className={styles['rowDescription']}>
									{agent.cli} · {agent.workspace}
								</span>
							</span>
							<span className={styles['rowEnd']}>
								{t(agentObservationMessages.statusNeedsAttention)}
							</span>
						</div>
						<Section label={t(workbenchMessages.searchFilterFiles)} />
						{files.slice(0, KIND_CAP).map((file) => (
							<div className={styles['row']} key={`${file.folder}/${file.name}`}>
								<span className={styles['rowIcon']}>
									<DesktopFileIcon type={file.type} />
								</span>
								<span className={styles['rowContent']}>
									<span className={styles['rowLabel']}>
										{file.matched === 'name' ? marked(file.name, query) : file.name}
									</span>
									<span className={styles['rowDescription']} data-folder=''>
										<bdi dir='ltr'>
											{file.matched === 'folder' ? marked(file.folder, query) : file.folder}
										</bdi>
									</span>
								</span>
							</div>
						))}
						{files.length > KIND_CAP ? (
							<div className={styles['row']} data-leads=''>
								<span className={styles['rowIcon']}>
									<Codicon name='chevron-right' />
								</span>
								<span className={styles['rowContent']}>
									<span className={styles['rowLabel']}>
										{t(workbenchMessages.searchShowAllFiles, { count: files.length })}
									</span>
								</span>
							</div>
						) : null}
					</div>
				</div>
				<div className={styles['footer']}>
					<Hint keys={['↑', '↓']} label={t(workbenchMessages.searchFooterSelect)} />
					<Hint keys={['Enter']} label={t(workbenchMessages.searchFooterGoToAgent)} />
					<Hint keys={['Tab']} label={t(workbenchMessages.searchFooterFilter)} />
					<Hint keys={['Esc']} label={t(workbenchMessages.searchFooterClose)} />
				</div>
			</div>
		</>
	);
}

/** A section's label, on its own line over the section's first row. */
function Section({ label }: { label: string }): ReactElement {
	return (
		<div className={styles['section']}>
			<span className={styles['sectionLabel']}>{label}</span>
		</div>
	);
}

/** One key hint of the footer: its keys, each on a key cap, and what pressing them does. */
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
