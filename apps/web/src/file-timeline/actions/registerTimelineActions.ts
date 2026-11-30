import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionCatalogId,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
} from '@orchbee/actions';
import { fileTimelineMessages } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileWorkspaceSession } from '../../file-session';
import type { LocalHistoryVersion } from '../local-history/local-history-titles';
import type {
	LocalHistoryCommands,
	LocalHistoryEntries,
} from '../local-history/LocalHistoryCommands';
import type { TimelineModel } from '../model/TimelineModel';
import { TIMELINE_ACTION_IDS } from './timeline-action-ids';
import { LOCAL_HISTORY_CATEGORY, TIMELINE_CATEGORY } from './timeline-category';
import { timelineActionInput } from './timelineActionInput';

interface TimelineItemInput {
	readonly key: string;
}

interface TimelineEntryInput {
	readonly entry: string;
	readonly resource: LocalHistoryVersion['resource'];
}

interface TimelineSourceInput {
	readonly source: string;
}

interface TimelineActionCatalog {
	readonly [TIMELINE_ACTION_IDS.deleteEntries]: ActionSignature<LocalHistoryEntries>;
	readonly [TIMELINE_ACTION_IDS.pin]: ActionSignature<void>;
	readonly [TIMELINE_ACTION_IDS.pinWorkspace]: ActionSignature<void>;
	readonly [TIMELINE_ACTION_IDS.refresh]: ActionSignature<void>;
	readonly [TIMELINE_ACTION_IDS.rename]: ActionSignature<TimelineItemInput>;
	readonly [TIMELINE_ACTION_IDS.revealEntry]: ActionSignature<TimelineEntryInput>;
	readonly [TIMELINE_ACTION_IDS.selectForCompare]: ActionSignature<LocalHistoryVersion>;
	readonly [TIMELINE_ACTION_IDS.toggleSource]: ActionSignature<TimelineSourceInput>;
	readonly [TIMELINE_ACTION_IDS.unpin]: ActionSignature<void>;
}

/** What the Actions act on while the section shows a Workspace. */
interface TimelineActionsOptions {
	readonly localHistory: LocalHistoryCommands;
	readonly model: TimelineModel;
	readonly session: FileWorkspaceSession;
	/** Leaves a source out of the timeline, or takes it back in. */
	readonly toggleSource: (source: string) => void;
}

const ID = z.string().min(1);
const RESOURCE = z.object({ key: ID, path: ID });

const ENTRIES_INPUT = timelineActionInput<LocalHistoryEntries>(
	'LocalHistoryEntries',
	'expected-local-history-entries-input',
	z.object({
		entries: z.array(z.object({ id: ID, timestamp: z.number() })).min(1),
		resource: RESOURCE,
	}),
);

const ENTRY_INPUT = timelineActionInput<TimelineEntryInput>(
	'TimelineEntryInput',
	'expected-local-history-entry-input',
	z.object({ entry: ID, resource: RESOURCE }),
);

const ITEM_INPUT = timelineActionInput<TimelineItemInput>(
	'TimelineItemInput',
	'expected-timeline-item-input',
	z.object({ key: ID }),
);

const SOURCE_INPUT = timelineActionInput<TimelineSourceInput>(
	'TimelineSourceInput',
	'expected-timeline-source-input',
	z.object({ source: ID }),
);

const VERSION_INPUT = timelineActionInput<LocalHistoryVersion>(
	'LocalHistoryVersion',
	'expected-local-history-version-input',
	z.object({
		entry: z.object({
			id: ID,
			label: z.string().nullable(),
			size: z.number(),
			source: z.enum(['move', 'rename', 'restore', 'save']),
			timestamp: z.number(),
		}),
		resource: RESOURCE,
	}),
);

const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'file-timeline',
	mode: 'foreground',
} as const;

/** One question about an entry at a time. */
const ASKING = { ...EXECUTION, concurrency: 'reject-duplicate' } as const;

const COMPLETED: ActionResult<void> = { kind: 'completed' };

function offeredWhen(condition: boolean): ActionAvailability {
	return { kind: condition ? 'enabled' : 'hidden' };
}

/** VS Code keeps these out of its command palette, whose commands name no item and no view. */
const hiddenInSearch = (): ActionAvailability => ({ kind: 'hidden' });

/** Registers the section's Actions: VS Code's title commands and its local history item commands. */
export function registerTimelineActions(
	runtime: ActionRuntime,
	scope: ActionScope,
	{ localHistory, model, session, toggleSource }: TimelineActionsOptions,
): ActionDisposable {
	const typedRuntime = createTypedActionRuntime<TimelineActionCatalog>(runtime);
	/** A command of the section's title, which changes what the section shows at once. */
	const titleAction = <Id extends ActionCatalogId<TimelineActionCatalog>>(
		id: Id,
		title: ActionMessageDescriptor,
		offered: () => boolean,
		run: () => void,
	) =>
		defineAction({
			category: TIMELINE_CATEGORY,
			execution: EXECUTION,
			getAvailability: () => offeredWhen(offered()),
			getDiscoveryAvailability: hiddenInSearch,
			handler: {
				execute: (context): ActionResult<void> => {
					context.markCommitted();
					run();
					return COMPLETED;
				},
			},
			id,
			input: noActionInput,
			title,
		});
	const registrations = [
		// VS Code parity: timeline.toggleFollowActiveEditor, whose title says which of the two it does.
		typedRuntime.register(
			scope,
			titleAction(
				TIMELINE_ACTION_IDS.pin,
				fileTimelineMessages.pin,
				() => !model.state.pinned,
				() => model.pinCurrent(),
			),
		),
		typedRuntime.register(
			scope,
			titleAction(
				TIMELINE_ACTION_IDS.unpin,
				fileTimelineMessages.unpin,
				() => model.state.pinned,
				() => model.unpin(),
			),
		),
		// VS Code parity: timeline.refresh.
		typedRuntime.register(
			scope,
			titleAction(
				TIMELINE_ACTION_IDS.refresh,
				fileTimelineMessages.refresh,
				() => true,
				() => model.reload(),
			),
		),
		// VS Code parity: timeline.showWorkspaceTimeline.
		typedRuntime.register(
			scope,
			titleAction(
				TIMELINE_ACTION_IDS.pinWorkspace,
				fileTimelineMessages.pinWorkspace,
				() =>
					model.state.sources.some(({ workspace }) => workspace) &&
					model.state.target?.kind !== 'workspace',
				() => model.pin({ kind: 'workspace' }),
			),
		),
		// VS Code parity: timeline.toggleExcludeSource of each source, whose menu row is checked while
		// the timeline shows the source.
		typedRuntime.register(
			scope,
			defineAction({
				category: TIMELINE_CATEGORY,
				execution: EXECUTION,
				getAvailability: (_context, { source }): ActionAvailability =>
					model.state.sources.some(({ id }) => id === source)
						? { checked: !model.state.excluded.has(source), kind: 'enabled' }
						: { kind: 'hidden' },
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { source }): ActionResult<void> => {
						context.markCommitted();
						toggleSource(source);
						return COMPLETED;
					},
				},
				id: TIMELINE_ACTION_IDS.toggleSource,
				input: SOURCE_INPUT,
				title: fileTimelineMessages.filter,
			}),
		),
		// VS Code parity: workbench.action.localHistory.selectForCompare.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => offeredWhen(true),
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, version): ActionResult<void> => {
						context.markCommitted();
						localHistory.selectForCompare(session, version);
						return COMPLETED;
					},
				},
				id: TIMELINE_ACTION_IDS.selectForCompare,
				input: VERSION_INPUT,
				title: fileTimelineMessages.selectForCompare,
			}),
		),
		// VS Code parity: workbench.action.localHistory.rename, which names the entry in its row.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => offeredWhen(true),
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, { key }): ActionResult<void> => {
						context.markCommitted();
						model.edit(key);
						return COMPLETED;
					},
				},
				id: TIMELINE_ACTION_IDS.rename,
				input: ITEM_INPUT,
				title: fileTimelineMessages.rename,
			}),
		),
		// VS Code parity: workbench.action.localHistory.delete.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: ASKING,
				getAvailability: () => offeredWhen(true),
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, input) => localHistory.delete(session, input, context),
				},
				id: TIMELINE_ACTION_IDS.deleteEntries,
				input: ENTRIES_INPUT,
				title: fileTimelineMessages.deleteEntry,
			}),
		),
		// VS Code parity: workbench.action.localHistory.revealInOS.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => offeredWhen(localHistory.localFileHost !== null),
				getDiscoveryAvailability: hiddenInSearch,
				handler: {
					execute: (context, input) => localHistory.reveal(session, input, context),
				},
				id: TIMELINE_ACTION_IDS.revealEntry,
				input: ENTRY_INPUT,
				title: {
					...fileTimelineMessages.reveal,
					values: { system: localHistory.localFileHost?.system ?? 'other' },
				},
			}),
		),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
