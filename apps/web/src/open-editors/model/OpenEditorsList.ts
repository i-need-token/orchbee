import {
	shownFileTabs,
	type FileOverlayStore,
	type FileTab,
	type FileTabs,
} from '../../file-overlay';
import { VirtualTreeModel, type VirtualTreeRow } from '../../virtual-tree';
import type { OpenEditorsTarget } from '../types/open-editors-host';

const ROOT = { key: '', kind: 'root' } as const;

/** VS Code's delay of what a press in its Explorer changes. */
const PRESSED_ROWS_DELAY = 250;

/** One of the overlay's tabs as the list shows it. */
export interface OpenEditor {
	/** The tab's id. */
	readonly key: string;
	readonly kind: 'editor';
	readonly preview: boolean;
	readonly sticky: boolean;
	readonly tab: FileTab;
}

/** What a row of the list stands for; the root has no row of its own. */
export type OpenEditorItem = OpenEditor | typeof ROOT;
export type OpenEditorRow = VirtualTreeRow<string, OpenEditorItem>;

/**
 * A Workspace's open editors: the overlay's tabs in the order the window shows them. While the list
 * shows, it follows the tabs as VS Code's does: the active tab takes the list's focus whenever one
 * changes, and its selection as it becomes active and as tabs open, close or move. What happened
 * meanwhile reaches a hidden list as it shows again.
 */
export class OpenEditorsList {
	#delayed: ReturnType<typeof setTimeout> | null = null;
	#delaying = false;
	#editors: readonly OpenEditor[] = [];
	#opening = false;
	readonly #state: FileOverlayStore['state'];
	#tabs: FileTabs | null = null;

	readonly tree = new VirtualTreeModel<string, OpenEditorItem>({
		input: ROOT,
		source: {
			children: (item) => (item.kind === 'root' ? this.#editors : []),
			hasChildren: () => false,
			key: ({ key }) => key,
		},
	});

	constructor(state: FileOverlayStore['state']) {
		this.#state = state;
	}

	/** Follows the tabs until the returned call. */
	follow(): () => void {
		this.#show(this.#state.getState().tabs);
		const unsubscribe = this.#state.subscribe(({ tabs }) => this.#show(tabs));
		return () => {
			unsubscribe();
			if (this.#delayed !== null) clearTimeout(this.#delayed);
			this.#delayed = null;
		};
	}

	/**
	 * Runs `open`, by which a click elsewhere opens a tab. A row more would move what the click is on, so
	 * the list keeps its rows a moment, in which a second click makes it a double one.
	 */
	delayRows<Result>(open: () => Result): Result {
		this.#delaying = true;
		try {
			return open();
		} finally {
			this.#delaying = false;
		}
	}

	/** Runs `open`, which shows a tab from the list, and leaves the list's focus and selection to it. */
	open(open: () => void): void {
		this.#opening = true;
		try {
			open();
		} finally {
			this.#opening = false;
		}
	}

	/**
	 * What a row's own button acts on, as VS Code's commands resolve it: the list's selection while the
	 * list has the keys and any row is selected, and the tab row's otherwise, each where it holds the tab.
	 */
	targetOf(tabId: string, hasKeys: boolean): OpenEditorsTarget {
		const { selection } = this.tree;
		if (!hasKeys || selection.size === 0) return { tabId, withSelected: true };
		return { others: this.#othersWith(tabId), tabId };
	}

	/** What a command's keys act on while the list has them, as its focused row's button would; or null. */
	keyTarget(): OpenEditorsTarget | null {
		const { focus } = this.tree;
		return focus === null || focus === ROOT.key ? null : this.targetOf(focus, true);
	}

	/** What the menu of a row acts on: the list's selection, its own tab first, where it holds the tab. */
	menuTargets(tabId: string): readonly string[] {
		return [tabId, ...this.#othersWith(tabId)];
	}

	#othersWith(tabId: string): readonly string[] {
		const { selection } = this.tree;
		return selection.has(tabId) ? [...selection].filter((id) => id !== tabId) : [];
	}

	#show(tabs: FileTabs): void {
		const before = this.#tabs;
		if (tabs === before || this.#delayed !== null) return;
		const listed = shownFileTabs(tabs);
		const sameTabs =
			listed.length === this.#editors.length &&
			listed.every(({ id }, index) => id === this.#editors[index]?.key);
		if (!sameTabs && this.#delaying) {
			this.#delayed = setTimeout(() => {
				this.#delayed = null;
				this.#show(this.#state.getState().tabs);
			}, PRESSED_ROWS_DELAY);
			return;
		}
		this.#tabs = tabs;
		const pinned = tabs.tabs.slice(0, tabs.stickyCount);
		const editors = listed.map((tab, index): OpenEditor => {
			const shown = this.#editors[index];
			const preview = tab.id === tabs.previewId;
			const sticky = pinned.includes(tab);
			return shown !== undefined &&
				shown.tab === tab &&
				shown.preview === preview &&
				shown.sticky === sticky
				? shown
				: { key: tab.id, kind: 'editor', preview, sticky, tab };
		});
		const changed = !sameTabs || editors.some((editor, index) => editor !== this.#editors[index]);
		if (changed) {
			this.#editors = editors;
			void this.tree.refresh(null, { recursive: true });
		}
		if (this.#opening) return;
		if (before === null || !sameTabs || before.activeId !== tabs.activeId) this.#followActive(true);
		else if (changed) this.#followActive(false);
	}

	#followActive(select: boolean): void {
		const active = this.#tabs?.activeId ?? null;
		this.tree.setFocus(active);
		if (active === null) {
			this.tree.setSelection([]);
			return;
		}
		if (select) this.tree.setSelection([active]);
		this.tree.reveal(active);
	}
}
