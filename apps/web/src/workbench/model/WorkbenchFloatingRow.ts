import type { ActionResult } from '@orchbee/actions';
import { TabModel, type TabData } from '@orchbee/tab-strip';

import { arrangementOf, orderFloatingRow } from './workbench-floating-row';
import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

type AreaSnapshot = ReturnType<TabModel['getSnapshot']>;
type RowTab = Pick<TabData, 'group' | 'id' | 'pinned' | 'title'>;

interface WorkbenchFloatingRowOptions {
	readonly runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getTerminalContext' | 'subscribe'>;
	/** Shows one of the own views, without giving it the keys. */
	readonly showOwnView: (tabId: string) => void;
	readonly windows: WorkbenchFloatingWindows;
	readonly workspaceId: string;
}

const NOTHING_TO_STOP = (): void => undefined;

function holdsSameTabs(first: readonly RowTab[], second: readonly RowTab[]): boolean {
	const ids = new Set(first.map(({ id }) => id));
	return first.length === second.length && second.every(({ id }) => ids.has(id));
}

/**
 * The Tabs of a Workspace's floating window as the one row the person sees: those of its Area, which
 * the Session keeps, and among them the views this Client alone holds, such as a new file's text.
 * Without such views the row is the Area's own model. With them it is a model of its own that follows
 * both, so that the strip draws, arranges, chooses and folds them all as it does the Tabs of any row.
 * It stays the same model while only names, groups or what shows change, because the strip ends a
 * drag once it is given another.
 */
export class WorkbenchFloatingRow {
	private area: TabModel | null = null;
	/** The arrangement last taken from the Area and the own views; null while the row is the Area's. */
	private arrangement: string | null = null;
	/** The Area's arrangement as its Session was asked for a change; null once that settled. */
	private asked: string | null = null;
	private readonly empty = new TabModel();
	private held = 0;
	private readonly listeners = new Set<() => void>();
	private model: TabModel = this.empty;
	private readonly options: WorkbenchFloatingRowOptions;
	private stopArea = NOTHING_TO_STOP;
	private stopModel = NOTHING_TO_STOP;
	private stopSources = NOTHING_TO_STOP;

	public constructor(options: WorkbenchFloatingRowOptions) {
		this.options = options;
		this.area = this.readArea();
		this.model = this.follow();
	}

	/** The Tabs of the window's Area alone; null without one. */
	public readonly getArea = (): TabModel | null => this.area;

	public readonly getModel = (): TabModel => this.model;

	/** Hears that the row is another model. It follows the Area and the own views while anyone does. */
	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		if (this.listeners.size === 1) {
			const { runtime, windows } = this.options;
			const stops = [runtime.subscribe(this.refresh), windows.subscribe(this.refresh)];
			this.stopSources = () => {
				for (const stop of stops) stop();
			};
			this.stopArea = this.area?.subscribe(this.refresh) ?? NOTHING_TO_STOP;
			this.stopModel = this.model.subscribe(this.tell);
			this.refresh();
		}
		return () => {
			this.listeners.delete(listener);
			if (this.listeners.size > 0) return;
			this.stopSources();
			this.stopArea();
			this.stopModel();
		};
	};

	/** Lets `change` change the row and what it follows together, which the row then follows once. */
	public readonly hold = <R>(change: () => R): R => {
		this.held += 1;
		try {
			return change();
		} finally {
			this.held -= 1;
			this.refresh();
		}
	};

	/**
	 * Asks the Area's Session for the change that leaves the row in `order`, which the row shows until
	 * the answer.
	 */
	public readonly propose = async (
		order: readonly string[],
		ask: () => ActionResult<void> | Promise<ActionResult<void>>,
	): Promise<ActionResult<void>> => {
		const { windows, workspaceId } = this.options;
		this.asked = arrangementOf(this.area?.getSnapshot().tabs ?? []);
		windows.proposeRowOrder(workspaceId, order);
		let agreed = false;
		try {
			const result = await ask();
			agreed = result.kind === 'completed';
			return result;
		} finally {
			if (!agreed && windows.of(workspaceId).rowOrder.proposed === order) {
				windows.proposeRowOrder(workspaceId, null);
			}
		}
	};

	private readonly refresh = (): void => {
		if (this.held > 0) return;
		this.held += 1;
		try {
			const area = this.readArea();
			if (area !== this.area) {
				this.stopArea();
				this.area = area;
				this.stopArea = area?.subscribe(this.refresh) ?? NOTHING_TO_STOP;
			}
			const model = this.follow();
			if (model !== this.model) {
				this.stopModel();
				this.model = model;
				this.stopModel = model.subscribe(this.tell);
				for (const listener of this.listeners) listener();
			}
			this.keepOrder();
		} finally {
			this.held -= 1;
		}
	};

	private readArea(): TabModel | null {
		const { runtime, windows, workspaceId } = this.options;
		const { areaId } = windows.of(workspaceId);
		return areaId === null ? null : (runtime.getTerminalContext(areaId)?.tabModel ?? null);
	}

	/** The model that shows the Area and the own views as they are now. */
	private follow(): TabModel {
		const { windows, workspaceId } = this.options;
		const { front, ownViews, rowOrder } = windows.of(workspaceId);
		if (ownViews.tabs.length === 0) {
			this.arrangement = null;
			this.asked = null;
			return this.area ?? this.empty;
		}
		const area = this.area?.getSnapshot() ?? null;
		const tabs = this.arrange(area?.tabs ?? []);
		const shownId = front === 'own-views' ? ownViews.shownId : (area?.activeTabId ?? null);
		if (rowOrder.proposed === null || arrangementOf(area?.tabs ?? []) !== this.asked) {
			this.asked = null;
		}
		// Until the Session answers, the row stands as the person left it.
		const waits = this.asked !== null && holdsSameTabs(this.model.getSnapshot().tabs, tabs);
		const arrangement = arrangementOf(tabs);
		if (!waits && arrangement !== this.arrangement) {
			const standsSo = arrangementOf(this.model.getSnapshot().tabs) === arrangement;
			this.arrangement = arrangement;
			if (!standsSo) return this.build(tabs, area, shownId);
		}
		this.renew(tabs, area, shownId);
		return this.model;
	}

	private arrange(areaTabs: AreaSnapshot['tabs']): readonly RowTab[] {
		const { windows, workspaceId } = this.options;
		const { ownViews, rowOrder } = windows.of(workspaceId);
		const held = new Map<string, RowTab>();
		for (const { group, id, pinned, title } of areaTabs) held.set(id, { group, id, pinned, title });
		for (const view of ownViews.tabs) held.set(view.id, { ...view, group: null });
		return orderFloatingRow(areaTabs, ownViews.tabs, rowOrder).flatMap((id) => held.get(id) ?? []);
	}

	/** What was chosen together stays so while the same Tab shows. */
	private build(
		tabs: readonly RowTab[],
		area: AreaSnapshot | null,
		shownId: string | null,
	): TabModel {
		const ids = new Set(tabs.map(({ id }) => id));
		const activeTabId = shownId !== null && ids.has(shownId) ? shownId : (tabs[0]?.id ?? null);
		const chosen = [this.model.getSnapshot(), area].find(
			(each) => each !== null && each.activeTabId === activeTabId,
		);
		const anchorId = chosen?.selectionAnchorId ?? null;
		return new TabModel({
			activeTabId,
			groups: area?.groups ?? [],
			selectedTabIds: [...(chosen?.selectedTabIds ?? [])].filter((id) => ids.has(id)),
			selectionAnchorId: anchorId !== null && ids.has(anchorId) ? anchorId : activeTabId,
			tabs,
		});
	}

	/** Brings what does not arrange the row up to date in the model as it stands. */
	private renew(tabs: readonly RowTab[], area: AreaSnapshot | null, shownId: string | null): void {
		const live = this.model.getSnapshot();
		const titles = new Map(live.tabs.map(({ id, title }) => [id, title]));
		for (const { id, title } of tabs) {
			if (titles.has(id) && titles.get(id) !== title) this.model.updateTab(id, { title });
		}
		for (const { collapsed, color, id, title } of area?.groups ?? []) {
			const group = this.model.getGroup(id);
			if (group === null) continue;
			if (group.collapsed === collapsed && group.color === color && group.title === title) continue;
			this.model.updateGroup(id, { collapsed, color, title });
		}
		if (shownId !== null && shownId !== live.activeTabId && titles.has(shownId)) {
			this.model.setSelection([shownId], shownId, { expandGroups: false });
		}
	}

	/** Remembers where the own views stand now, unless the row still waits for the Session's answer. */
	private keepOrder(): void {
		const { windows, workspaceId } = this.options;
		if (windows.of(workspaceId).ownViews.tabs.length === 0 || this.asked !== null) return;
		windows.keepRowOrder(
			workspaceId,
			this.arrange(this.area?.getSnapshot().tabs ?? []).map(({ id }) => id),
		);
	}

	/**
	 * Takes back what the strip changed in the row by itself, as it folds a Tab Group and shows a Tab of
	 * the one it drags, to where that is kept.
	 */
	private readonly tell = (): void => {
		const { area } = this;
		if (this.held > 0 || this.model === area) return;
		const { showOwnView, windows, workspaceId } = this.options;
		const { activeTabId, groups } = this.model.getSnapshot();
		const { front, ownViews } = windows.of(workspaceId);
		const folded = groups.filter(({ collapsed, id }) => {
			const kept = area?.getGroup(id) ?? null;
			return kept !== null && kept.collapsed !== collapsed;
		});
		const shownId =
			front === 'own-views' ? ownViews.shownId : (area?.getSnapshot().activeTabId ?? null);
		if (folded.length === 0 && activeTabId === shownId) return;
		this.hold(() => {
			for (const { collapsed, id } of folded) area?.updateGroup(id, { collapsed });
			if (activeTabId === null || activeTabId === shownId) return;
			if (ownViews.tabs.some(({ id }) => id === activeTabId)) {
				showOwnView(activeTabId);
				return;
			}
			area?.setSelection([activeTabId], activeTabId, { expandGroups: false });
			windows.bringForward(workspaceId);
		});
	};
}
