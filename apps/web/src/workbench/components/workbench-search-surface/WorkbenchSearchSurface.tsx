import type { ActionExecution, ActionRuntime, ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutEvent, KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { EMPTY_WORKBENCH_SEARCH_PROVIDERS } from '../../constants/search-providers';
import type { WorkbenchAuthorityNoticeView } from '../../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchSearchFilter, WorkbenchSearchGoToLine } from '../../types/workbench-search';
import type { WorkbenchSearchSetting } from '../../types/workbench-search-settings';
import type {
	WorkbenchSearchProvider,
	WorkbenchSearchProviderArgumentPicker,
} from '../../types/workbench-search-provider';
import { QuickPickList } from './components/quick-pick-list/QuickPickList';
import { SearchBox } from './components/search-box/SearchBox';
import { SearchFooter } from './components/search-footer/SearchFooter';
import type { WorkbenchSearchPlacesSource } from './hooks/useWorkbenchSearchPlaces';
import { useWorkbenchSearchSurface } from './hooks/useWorkbenchSearchSurface';
import type { WorkbenchSearchPlace } from './model/workbench-search-result';
import type { WorkbenchSearchEvent, WorkbenchSearchState } from './model/workbench-search-state';
import { keepFocus } from './utils/keepFocus';
import styles from './WorkbenchSearchSurface.module.css';

interface WorkbenchSearchSurfaceProps {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	/** Pickers for Actions whose choices only the composition can read. */
	readonly argumentPickerForAction?:
		| ((actionId: string) => WorkbenchSearchProviderArgumentPicker | undefined)
		| undefined;
	/** The filter whose window key an event presses, which Search answers while it has the keys. */
	readonly entryFilterOf: (event: KeyboardShortcutEvent) => WorkbenchSearchFilter | null;
	/** The filters the window offers, in order; one filter shows no filter strip. */
	readonly filters: readonly WorkbenchSearchFilter[];
	/** Shows the File Bar's Search view with a text's results; none where the window opens no files. */
	readonly findInFiles?: ((query: string) => void) | undefined;
	/** The scope in focus, whose copy Search lists of an Action several scopes register. */
	readonly focusScopeId: string | null;
	/** Go to Line, which a leading `:` hands the text to; none where the window opens no files. */
	readonly goToLine?: WorkbenchSearchGoToLine | undefined;
	/** Notes a result chosen, which Search offers again first in this run. */
	readonly onChosen: (resultId: string) => void;
	/** The window's Agents and Workspaces, which Search lists; none lists no places. */
	readonly places?: WorkbenchSearchPlacesSource | undefined;
	/** Which platform's keys the list answers to. */
	readonly platform: KeyboardShortcutPlatform;
	readonly providers?: readonly WorkbenchSearchProvider[] | undefined;
	/** Goes to a place by its prepared Action, which `start` runs, and hands it the keys once it shows. */
	readonly reachPlace?:
		| ((place: WorkbenchSearchPlace, start: () => ActionExecution) => void)
		| undefined;
	/** The results chosen in this run, the latest first. */
	readonly recent: readonly string[];
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The settings the Settings window shows, in its order, which Search lists; none lists none. */
	readonly settings?: readonly WorkbenchSearchSetting[] | undefined;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly state: Exclude<WorkbenchSearchState, { readonly kind: 'closed' }>;
	readonly update: React.Dispatch<WorkbenchSearchEvent>;
}

const NO_SETTINGS: readonly WorkbenchSearchSetting[] = [];

function noArgumentPicker(): undefined {
	return undefined;
}

/** Without a way to hand the keys on, a place's Action runs as any other. */
function runPlace(_place: WorkbenchSearchPlace, start: () => ActionExecution): void {
	start();
}

/**
 * Search across what the window holds: a field, the filters under it, and the results, in the box
 * every pick shows in.
 */
export function WorkbenchSearchSurface({
	actionRuntime,
	actionScope,
	argumentPickerForAction = noArgumentPicker,
	entryFilterOf,
	filters,
	findInFiles,
	focusScopeId,
	goToLine,
	onChosen,
	places,
	platform,
	providers = EMPTY_WORKBENCH_SEARCH_PROVIDERS,
	reachPlace = runPlace,
	recent,
	reportActionOutcome,
	settings = NO_SETTINGS,
	shortcutLabelForAction,
	state,
	update,
}: WorkbenchSearchSurfaceProps): React.ReactNode {
	const view = useWorkbenchSearchSurface({
		argumentPickerForAction,
		entryFilterOf,
		filters,
		findInFiles: findInFiles ?? null,
		focusScopeId,
		goToLine: goToLine ?? null,
		onChosen,
		places,
		platform,
		providers,
		reachPlace,
		recent,
		reportActionOutcome,
		runtime: actionRuntime,
		scope: actionScope,
		settings,
		shortcutLabelForAction,
		state,
		update,
	});
	const selectedFilter = view.filters?.find((filter) => filter.selected)?.filter;
	const stripReference = React.useRef<HTMLDivElement>(null);
	// A narrow box scrolls its filters, and shows the one chosen, also once the box changes width.
	React.useLayoutEffect(() => {
		const strip = stripReference.current;
		if (strip === null) return undefined;
		const reveal = (): void => {
			const tab = strip.querySelector<HTMLElement>('[aria-selected="true"]');
			if (tab === null) return;
			// The strip's own padding stays in view beside the chosen filter.
			const padding = Number.parseFloat(getComputedStyle(strip).paddingInlineStart);
			const inset = Number.isFinite(padding) ? padding : 0;
			const shown = strip.getBoundingClientRect();
			const bounds = tab.getBoundingClientRect();
			const start = shown.left + inset;
			const end = shown.right - inset;
			if (bounds.left < start) strip.scrollLeft -= start - bounds.left;
			else if (bounds.right > end) strip.scrollLeft += bounds.right - end;
		};
		reveal();
		const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(reveal) : null;
		observer?.observe(strip);
		return () => observer?.disconnect();
	}, [selectedFilter]);

	return (
		<SearchBox
			busy={view.busy}
			busyLabel={view.busyLabel}
			commandSurface
			description={view.description}
			fieldEnd={
				view.count === null ? null : (
					<span className={styles['count']} role='status'>
						{view.count}
					</span>
				)
			}
			input={view.input}
			label={view.label}
			slot='workbench-search-surface'
			onOpenChange={view.onOpenChange}
		>
			{view.picker === null ? null : (
				<div className={styles['pickerPrompt']} data-slot='workbench-search-picker-prompt'>
					<button
						aria-label={view.picker.backLabel}
						className={styles['pickerBack']}
						type='button'
						onClick={view.onPickerBack}
						onPointerDown={keepFocus}
					>
						<ProductIcon name='arrow-left' />
					</button>
					<span>{view.picker.prompt}</span>
				</div>
			)}
			{view.filters === null ? null : (
				<div
					aria-label={view.filtersLabel}
					className={styles['filters']}
					data-slot='workbench-search-filters'
					ref={stripReference}
					role='tablist'
				>
					{view.filters.map(({ count, filter, label, selected }) => (
						<button
							aria-selected={selected}
							className={styles['filter']}
							key={filter}
							role='tab'
							// Tab in the field changes the filter, so the filters never take the keys.
							tabIndex={-1}
							type='button'
							onClick={() => view.onFilter(filter)}
							onPointerDown={keepFocus}
						>
							{label}
							{count === null ? null : <span className={styles['filterCount']}>{count}</span>}
						</button>
					))}
					<span aria-hidden className={styles['filterKeys']}>
						Tab / Shift+Tab
					</span>
				</div>
			)}
			<QuickPickList
				activeId={view.activeId}
				busy={view.busy}
				busyLabel={view.busyLabel}
				checked={null}
				empty={view.empty}
				fixedHeight={view.fixedHeight}
				followsPointer
				id={view.listId}
				label={view.listLabel}
				port={view.port}
				rows={view.rows}
				viewport={view.viewport}
			/>
			<SearchFooter hints={view.hints} />
			<div aria-live='polite' className={styles['liveRegion']}>
				{view.liveMessage}
			</div>
		</SearchBox>
	);
}
