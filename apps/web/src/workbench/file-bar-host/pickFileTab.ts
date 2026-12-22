import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import {
	fileTabDescription,
	fileTabIcon,
	fileTabName,
	fileTabPath,
	shownFileTabs,
	splitFileTabPath,
	unsavedListedTabs,
	type FileOverlayChanges,
	type FileOverlayPlace,
	type FileOverlayState,
	type FileOverlayStore,
} from '../../file-overlay';
import { FuzzyItemComparer, prepareFuzzyQuery, scoreFuzzyItem } from '../../file-search';
import type {
	WorkbenchQuickInputSessions,
	WorkbenchQuickPickRequest,
} from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { FileTabPickOptions } from './registerWorkbenchFileOverlayActions';

type FileTabs = FileOverlayState['tabs'];
type FileTab = FileTabs['tabs'][number];
type FileTabEntry = WorkbenchQuickPickRequest<string>['entries'][number] & {
	readonly kind: 'item';
};

/** A tab as the picker lists it, and its file's path, which what is typed may name; empty without one. */
interface ListedTab {
	readonly entry: FileTabEntry;
	readonly path: string;
}

interface PickFileTabOptions extends FileTabPickOptions {
	/** Source Control's changes, which tell where the Workspace's files are; null while unknown. */
	readonly changes: () => FileOverlayChanges | null;
	/** Closes a tab as its button does, which may ask about its unsaved edits. */
	readonly closeTab: (tabId: string) => void;
	readonly intl: IntlShape;
	readonly quickInput: Pick<WorkbenchQuickInputSessions, 'pick'>;
	readonly state: FileOverlayStore['state'];
}

const CLOSE_BUTTON = 'close';

/** The ids of the tabs that a list of them begins with. */
function tabsInOrder(tabs: FileTabs, order: FileTabPickOptions['order']): string[] {
	return order === 'recent' ? [...tabs.recent] : shownFileTabs(tabs).map(({ id }) => id);
}

/** A tab by its name, its file's icon or its own, and what tells it beside its name, the preview in italics. */
function listTab(
	tab: FileTab,
	{ previewId, tabs }: FileTabs,
	changes: FileOverlayChanges | null,
	intl: IntlShape,
): ListedTab {
	const { id, input } = tab;
	const unsaved = tab.unsaved || unsavedListedTabs(input, tabs, changes).size > 0;
	const path = fileTabPath(input);
	const { name } = splitFileTabPath(path);
	const icon = fileTabIcon(input);
	const entry: FileTabEntry = {
		buttons: [
			{
				...(unsaved ? ({ hoverIcon: 'close', icon: 'unsaved' } as const) : { icon: 'close' }),
				id: CLOSE_BUTTON,
				label: intl.formatMessage(fileOverlayMessages.closeEditor),
			},
		],
		description: fileTabDescription(tab, changes?.place() ?? null),
		icon: icon === null ? { kind: 'file', name, path } : { kind: 'product', name: icon },
		id,
		italic: id === previewId,
		kind: 'item',
		label: fileTabName(tab, name, intl),
		value: id,
	};
	return { entry, path: icon === null ? path : '' };
}

/**
 * The entries that match the text typed, the best match first, as VS Code scores the names, folders
 * and paths of its editors; without any, every entry in its own order.
 */
function matchingEntries(
	listed: readonly ListedTab[],
	filter: string,
	place: FileOverlayPlace | null,
	intl: IntlShape,
): readonly FileTabEntry[] {
	const rules = place?.rules ?? {
		caseSensitive: true,
		separator: listed.some(({ path }) => path.includes('\\')) ? '\\' : '/',
	};
	const query = prepareFuzzyQuery(filter, rules.separator);
	if (query.normalized === '') return listed.map(({ entry }) => entry);
	const comparer = new FuzzyItemComparer(intl.locale);
	return listed
		.flatMap(({ entry, path }) => {
			const item = { description: entry.description ?? '', label: entry.label, path };
			const score = scoreFuzzyItem(item, query, true, rules);
			return score.score === 0 ? [] : [{ entry, item, score }];
		})
		.sort((one, other) => comparer.compare(one.item, one.score, other.item, other.score, query))
		.map(({ entry, score: { descriptionMatches, labelMatches } }) => ({
			...entry,
			highlights: { description: descriptionMatches, label: labelMatches },
		}));
}

/**
 * VS Code's editor picker over an overlay's tabs, whose buttons close them. It follows the tabs while
 * it shows, so a tab leaves it as it closes. Answers the picked tab's id, or null.
 */
export async function pickFileTab({
	activation,
	changes,
	closeTab,
	hideInput,
	inBackground,
	intl,
	order,
	quickInput,
	quickNavigate,
	signal,
	state,
}: PickFileTabOptions): Promise<string | null> {
	const ordered = (): string[] => tabsInOrder(state.getState().tabs, order);
	const listed = (ids: readonly string[]): readonly ListedTab[] => {
		const row = state.getState().tabs;
		return ids.flatMap((id) => {
			const tab = row.tabs.find((candidate) => candidate.id === id);
			return tab === undefined ? [] : [listTab(tab, row, changes(), intl)];
		});
	};
	const outcome = await quickInput.pick<string>({
		activation,
		entries: listed(ordered()).map(({ entry }) => entry),
		hideInput,
		onAcceptInBackground: inBackground,
		onButton: closeTab,
		placeholder: intl.formatMessage(fileOverlayMessages.tabPickPlaceholder),
		provide: (filter, show, providing) => {
			// A tab shown behind the picker becomes the most recent one, and keeps its place in the list.
			const ids = ordered();
			const update = (): void =>
				show({
					empty: intl.formatMessage(fileOverlayMessages.tabPickEmpty),
					entries: matchingEntries(listed(ids), filter, changes()?.place() ?? null, intl),
				});
			update();
			const stop = state.subscribe((next, before) => {
				if (next.tabs !== before.tabs) update();
			});
			providing.addEventListener('abort', stop, { once: true });
		},
		quickNavigate,
		signal,
	});
	return outcome.kind === 'accepted' ? outcome.value : null;
}
