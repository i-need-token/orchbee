import { fileTimelineMessages, type IntlShape } from '@orchbee/i18n';
import { createElement } from 'react';

import { FILE_OVERLAY_ACTION_IDS } from '../../file-overlay';
import {
	filePathKey,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
	type LocalHistoryEntry,
} from '../../file-session';
import { LOCAL_HISTORY_ACTION_IDS } from '../actions/local-history-action-ids';
import { TIMELINE_ACTION_IDS } from '../actions/timeline-action-ids';
import { LocalHistoryDetails } from '../components/local-history-details/LocalHistoryDetails';
import { LOCAL_HISTORY_SOURCE_ID } from '../constants/timeline-sources';
import { timelineItemKey } from '../model/timeline-rows';
import type {
	TimelineChange,
	TimelineCommand,
	TimelineItem,
	TimelineLoad,
	TimelineOpenInput,
	TimelineSource,
	TimelineTarget,
} from '../types/timeline';
import {
	localHistorySide,
	openLocalHistoryContents,
	openLocalHistoryEntriesDiff,
	openLocalHistoryFileDiff,
} from './local-history-openings';
import {
	localHistoryDate,
	localHistoryEntryLabel,
	type LocalHistoryVersion,
} from './local-history-titles';
import type { LocalHistoryCommands } from './LocalHistoryCommands';

interface LocalHistoryTimelineSourceOptions {
	readonly commands: LocalHistoryCommands;
	readonly intl: IntlShape;
	readonly session: FileWorkspaceSession;
}

/**
 * The timeline of a file's local history: the versions its saves, restores, moves and renames in
 * Orchbee left, which its menu compares, shows, restores, names and deletes as VS Code's does.
 */
export class LocalHistoryTimelineSource implements TimelineSource {
	readonly id = LOCAL_HISTORY_SOURCE_ID;
	readonly title = fileTimelineMessages.localHistory;
	readonly workspace = false;
	readonly #options: LocalHistoryTimelineSourceOptions;
	/**
	 * The path rules of the machine that holds the Workspace's files, which say whose path changed;
	 * null until they arrive, and again while the session follows the files to another machine.
	 */
	#rules: FilePathRules | null = null;
	/** The entries behind the items, which the commands for several items take. */
	readonly #versions = new WeakMap<TimelineItem, LocalHistoryVersion>();

	constructor(options: LocalHistoryTimelineSourceOptions) {
		this.#options = options;
	}

	readonly available = (): boolean => true;

	readonly load = (target: TimelineTarget): TimelineLoad | null => {
		if (target.kind !== 'file') return null;
		if (target.directory) return () => Promise.resolve({ items: [], next: null });
		const { resource } = target;
		return async (_limit, signal) => {
			const result = await this.#options.session.history.list(resource.path, signal);
			if (result.kind === 'error') throw new Error(result.error.code);
			const versions = result.value.map((entry) => ({ entry, resource }));
			return {
				items: versions.map((version, index) => this.#item(version, versions[index - 1] ?? null)),
				next: null,
			};
		};
	};

	readonly subscribe = (listener: (change: TimelineChange) => void): (() => void) => {
		const { session } = this.#options;
		// Each snapshot gives the rules of the machine the session serves the Workspace's files from.
		const unfollow = session.subscribe((event) => {
			if (event.kind === 'snapshot') this.#rules = event.rules;
			else if (event.kind === 'gap') this.#rules = null;
		});
		const unsubscribe = session.history.subscribe((path) =>
			listener({ kind: 'items', resource: this.#resource(path) }),
		);
		return () => {
			unfollow();
			unsubscribe();
		};
	};

	/** The file whose entries changed; null for every file, or one the rules cannot name yet. */
	#resource(path: string | null): FileResource | null {
		return path === null || this.#rules === null
			? null
			: { key: filePathKey(path, this.#rules), path };
	}

	#item(version: LocalHistoryVersion, previous: LocalHistoryVersion | null): TimelineItem {
		const { commands, intl, session } = this.#options;
		const { entry, resource } = version;
		const label = localHistoryEntryLabel(intl, entry);
		const item: TimelineItem = {
			description: null,
			icon: 'circle-outline',
			id: entry.id,
			inline: () => [],
			label,
			menu: (selection) =>
				selection === null
					? this.#menu(version, previous)
					: [
							[
								this.#deletion(
									resource,
									selection.flatMap((selected) => this.#versions.get(selected)?.entry ?? []),
								),
							],
						],
			open: ({ focus, preview }) =>
				openLocalHistoryFileDiff(intl, version, {
					focus,
					preview,
					terminal: session.terminal,
					workspaceId: session.workspaceId,
				}),
			rename: {
				apply: (name) => {
					void commands.rename(session, { entry: entry.id, resource }, name);
				},
				value: label,
			},
			side: localHistorySide(version),
			timestamp: entry.timestamp,
			tooltip: () =>
				createElement(LocalHistoryDetails, { date: localHistoryDate(intl, entry), label }),
		};
		this.#versions.set(item, version);
		return item;
	}

	/** An entry's context menu, in VS Code's groups. */
	#menu(
		version: LocalHistoryVersion,
		previous: LocalHistoryVersion | null,
	): readonly (readonly TimelineCommand[])[] {
		const { commands, intl, session } = this.#options;
		const { entry, resource } = version;
		const { terminal, workspaceId } = session;
		const options = { focus: true, preview: true, terminal, workspaceId };
		const open = (input: TimelineOpenInput, label: string): TimelineCommand => ({
			actionId: FILE_OVERLAY_ACTION_IDS.openFile,
			input,
			label,
		});
		const selected = commands.selectedForCompare(session);
		return [
			[
				open(
					openLocalHistoryFileDiff(intl, version, options),
					intl.formatMessage(fileTimelineMessages.compareWithFile),
				),
				open(
					previous === null
						? openLocalHistoryContents(intl, version, options)
						: openLocalHistoryEntriesDiff(intl, previous, version, options),
					intl.formatMessage(fileTimelineMessages.compareWithPrevious),
				),
			],
			[
				...(selected === null
					? []
					: [
							open(
								openLocalHistoryEntriesDiff(intl, selected, version, options),
								intl.formatMessage(fileTimelineMessages.compareWithSelected),
							),
						]),
				{
					actionId: TIMELINE_ACTION_IDS.selectForCompare,
					input: version,
					label: intl.formatMessage(fileTimelineMessages.selectForCompare),
				},
			],
			[
				open(
					openLocalHistoryContents(intl, version, options),
					intl.formatMessage(fileTimelineMessages.showContents),
				),
				{
					actionId: LOCAL_HISTORY_ACTION_IDS.restore,
					input: { entry: entry.id, resource, terminal: terminal ?? undefined, workspaceId },
					label: intl.formatMessage(fileTimelineMessages.restore),
				},
			],
			this.#reveal(version),
			[
				{
					actionId: TIMELINE_ACTION_IDS.rename,
					input: { key: timelineItemKey(this.id, entry.id) },
					label: intl.formatMessage(fileTimelineMessages.rename),
				},
				this.#deletion(resource, [entry]),
			],
		];
	}

	#reveal({ entry, resource }: LocalHistoryVersion): readonly TimelineCommand[] {
		const { commands, intl } = this.#options;
		const { localFileHost } = commands;
		if (localFileHost === null) return [];
		return [
			{
				actionId: TIMELINE_ACTION_IDS.revealEntry,
				input: { entry: entry.id, resource },
				label: intl.formatMessage(fileTimelineMessages.reveal, { system: localFileHost.system }),
			},
		];
	}

	#deletion(resource: FileResource, entries: readonly LocalHistoryEntry[]): TimelineCommand {
		return {
			actionId: TIMELINE_ACTION_IDS.deleteEntries,
			input: { entries: entries.map(({ id, timestamp }) => ({ id, timestamp })), resource },
			label: this.#options.intl.formatMessage(fileTimelineMessages.deleteEntry),
		};
	}
}
