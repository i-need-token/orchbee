import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
	createFileOverlayState,
	transitionFileOverlay,
	type FileOverlayEffect,
	type FileOverlayEvent,
	type FileOverlayState,
} from '../file-overlay-state';
import { fileTabId, fileTabPath } from '../file-tabs';

type FileTabInput = Extract<
	Extract<FileOverlayEvent, { readonly type: 'file-opened' }>['input'],
	{ readonly kind: 'file' | 'search-editor' | 'search-file' | 'untitled' }
>;
type FileTabFileInput = Extract<FileTabInput, { readonly kind: 'file' }>;
type FileTabCloseTarget = Extract<FileOverlayEvent, { readonly type: 'close-requested' }>['target'];

type ReferenceEditor = Extract<FileOverlayEvent, { readonly type: 'editor-chosen' }>['editor'];

interface ReferenceTab {
	deleted: boolean;
	editor: ReferenceEditor;
	readonly id: string;
	readonly input: FileTabInput;
	preview: boolean;
	selected: boolean;
	sticky: boolean;
	unsaved: boolean;
}

interface ReferenceClosed {
	readonly batch: number;
	readonly editor: ReferenceEditor;
	readonly id: string;
	readonly index: number;
	readonly input: FileTabInput;
	readonly sticky: boolean;
}

type Tier = 'default' | 'full' | 'left-expand';

/** A tab's id: its file's key, or a new file's name, as the overlay names its tabs. */
function referenceId(input: FileTabInput): string {
	switch (input.kind) {
		case 'file':
		case 'search-file':
			return `${input.kind}:${input.resource.key}`;
		case 'search-editor':
			return `search-editor:${input.number}`;
		case 'untitled':
			return `untitled:${input.name}`;
	}
}

/**
 * An independent reading of VS Code's single editor group, its close commands, its tab selection and
 * Reopen Closed Editor, with the overlay's modes: each tab carries its own sticky, preview and selected
 * flags and the editor chosen for it, the recent order is a plain list and closed tabs a flat list of
 * batch-numbered entries. A move takes a file's tab to its new path, and Save As a new file's tab to the
 * file it wrote, where the tab stands.
 */
class ReferenceOverlay {
	private active: string | null = null;
	private batches = 0;
	private closed: ReferenceClosed[] = [];
	private kind: 'closed' | 'open' | 'pip' = 'closed';
	/** The tab Ctrl or Shift selected from last, which counts while it is selected. */
	private lastSelected: string | null = null;
	private leftExpandOffered: boolean;
	private pending: { readonly ids: readonly string[]; saving: boolean } | null = null;
	private recent: string[] = [];
	private restoreTier: Exclude<Tier, 'full'> = 'default';
	private row: ReferenceTab[] = [];
	private tier: Tier = 'default';

	public constructor(leftExpandOffered: boolean) {
		this.leftExpandOffered = leftExpandOffered;
	}

	public apply(event: FileOverlayEvent): FileOverlayEffect[] {
		switch (event.type) {
			case 'dismissed':
				if (this.kind !== 'open') return [];
				this.kind = 'pip';
				return [{ kind: 'focus-terminal' }];
			case 'terminal-replaced':
				if (this.kind === 'open') this.kind = 'pip';
				return [];
			case 'pip-restored':
				if (this.kind === 'pip') this.kind = 'open';
				return [];
			case 'file-bar-control-activated':
				if (this.kind === 'open' && this.tier === 'full') this.tier = this.restoreTier;
				return [];
			case 'full-toggled':
				if (this.kind !== 'open') return [];
				if (this.tier === 'full') {
					this.tier = this.restoreTier;
				} else {
					this.restoreTier = this.tier;
					this.tier = 'full';
				}
				return [];
			case 'tier-chosen':
				if (this.kind !== 'open' || this.tier === 'full') return [];
				if (event.tier === 'left-expand' && !this.leftExpandOffered) return [];
				this.tier = event.tier;
				return [];
			case 'layout-changed':
				this.leftExpandOffered = event.leftExpandOffered;
				if (!event.leftExpandOffered) {
					if (this.tier === 'left-expand') this.tier = 'default';
					this.restoreTier = 'default';
				}
				return [];
			default: {
				const count = this.row.length;
				const waiting = this.pending !== null;
				const effects = this.applyToTabs(event);
				if (this.row.length === 0) this.kind = 'closed';
				else if (
					event.type === 'file-opened' ||
					((event.type === 'tab-activated' || event.type === 'tab-selected') &&
						this.tab(event.id) !== undefined) ||
					(event.type === 'reopen-requested' && this.row.length > count) ||
					(event.type === 'close-requested' && !waiting && this.pending !== null)
				) {
					this.kind = 'open';
				} else if (this.kind === 'closed') {
					// Only a tab that comes back with its edits adds to an empty row without showing it.
					this.kind = 'pip';
				}
				return effects;
			}
		}
	}

	/** The overlay as the production state reports it. */
	public view(): unknown {
		const batches = new Map<number, unknown[]>();
		for (const entry of this.closed) {
			const batch = batches.get(entry.batch) ?? [];
			const { editor, id, index, sticky } = entry;
			batch.push({ editor, id, index, sticky });
			batches.set(entry.batch, batch);
		}
		return {
			active: this.active,
			anchor: this.anchor(),
			closed: [...batches.values()],
			mode: {
				kind: this.kind,
				leftExpandOffered: this.leftExpandOffered,
				restoreTier: this.restoreTier,
				tier: this.tier,
			},
			pending: this.pending === null ? null : { ...this.pending },
			recent: this.recent,
			row: this.row.map(({ deleted, editor, id, preview, selected, sticky, unsaved }) => ({
				deleted,
				editor,
				id,
				preview,
				selected,
				sticky,
				unsaved,
			})),
		};
	}

	private applyToTabs(
		event: Exclude<FileOverlayEvent, { readonly type: ModeEventType }>,
	): FileOverlayEffect[] {
		switch (event.type) {
			case 'file-opened':
				// The generated events open files and new files only.
				if (event.input.kind === 'file' || event.input.kind === 'untitled') {
					const index = this.indexBefore(event.before, referenceId(event.input));
					this.open(event.input, { index, pinned: !event.preview, sticky: false });
				}
				return [];
			case 'diff-replaced':
			case 'markdown-preview-changed':
			case 'search-changed':
			case 'tab-previewed':
			case 'tabs-rehomed':
			case 'tabs-synced':
			case 'words-changed':
				// The generated events open no diff, no Markdown preview and no search editor, type no
				// text, open no terminal's files and lay no Workspace out in Areas, whose Panels alone
				// mark a file of theirs as the preview.
				return [];
			case 'editor-chosen': {
				const tab = this.tab(event.id);
				if (tab !== undefined) tab.editor = event.editor;
				return [];
			}
			case 'tab-activated':
				if (this.tab(event.id) !== undefined) this.activate(event.id);
				return [];
			case 'tab-kept': {
				const tab = this.tab(event.id);
				if (tab !== undefined) tab.preview = false;
				return [];
			}
			case 'tab-moved': {
				const tab = this.tab(event.id);
				if (tab !== undefined && this.moveTo(tab, event.index)) tab.preview = false;
				return [];
			}
			case 'tab-selected': {
				const tab = this.tab(event.id);
				if (tab === undefined) return [];
				if (event.selection === 'extend') this.selectBetween(tab);
				else if (event.selection === 'keep')
					this.setSelection(tab.id, tab.selected ? this.others() : []);
				else if (tab.selected) this.unselect(tab);
				else {
					this.setSelection(tab.id, this.others());
					this.lastSelected = tab.id;
				}
				return [];
			}
			case 'tab-restored':
				this.restore(event);
				return [];
			case 'tab-stuck': {
				const tab = this.tab(event.id);
				if (tab !== undefined && !tab.sticky) this.stick(tab);
				return [];
			}
			case 'tab-unstuck': {
				const tab = this.tab(event.id);
				if (tab?.sticky === true) {
					const stickyCount = this.stickyCount();
					this.row.splice(this.row.indexOf(tab), 1);
					this.row.splice(stickyCount - 1, 0, tab);
					tab.sticky = false;
				}
				return [];
			}
			case 'deleted-changed': {
				const tab = this.tab(event.id);
				if (tab !== undefined) tab.deleted = event.deleted;
				return [];
			}
			case 'unsaved-changed': {
				const tab = this.tab(event.id);
				if (tab === undefined) return [];
				tab.unsaved = event.unsaved;
				if (event.unsaved) tab.preview = false;
				return [];
			}
			case 'reopen-requested':
				this.reopen();
				return [];
			case 'close-requested':
				return this.pending === null ? this.requestClose(event.target) : [];
			case 'close-decided': {
				const pending = this.pending;
				if (pending === null || pending.saving) return [];
				const unsaved = this.row
					.filter((tab) => tab.unsaved && pending.ids.includes(tab.id))
					.map(({ deleted, editor, id, input, unsaved: isUnsaved }) => ({
						deleted,
						editor: editor ?? undefined,
						id,
						input,
						unsaved: isUnsaved,
					}));
				if (event.decision === 'cancel') {
					this.pending = null;
					return [];
				}
				if (event.decision === 'save' && unsaved.length > 0) {
					pending.saving = true;
					return [{ kind: 'save', tabs: unsaved }];
				}
				this.pending = null;
				this.close(pending.ids);
				return unsaved.length > 0 ? [{ kind: 'revert', tabs: unsaved }] : [];
			}
			case 'close-saved': {
				const pending = this.pending;
				if (pending?.saving !== true) return [];
				this.pending = null;
				this.close(pending.ids.filter((id) => !event.failedIds.includes(id)));
				return [];
			}
			case 'tabs-retargeted': {
				const opened = new Set(this.row.map((tab) => tab.id));
				const taken = new Set(opened);
				for (const move of event.moves) {
					const id = referenceId(move.input);
					const tab = this.tab(move.id);
					if (!opened.has(move.id) || tab === undefined) continue;
					const samePath =
						tab.input.kind === 'file' && tab.input.resource.path === move.input.resource.path;
					if (id === move.id ? samePath : taken.has(id)) continue;
					taken.add(id);
					this.follow(tab, id, move.input);
				}
				return [];
			}
			case 'tabs-discarded': {
				if (this.pending !== null) return [];
				const unsaved = this.row
					.filter((tab) => tab.unsaved && event.ids.includes(tab.id))
					.map(({ deleted, editor, id, input, unsaved: isUnsaved }) => ({
						deleted,
						editor: editor ?? undefined,
						id,
						input,
						unsaved: isUnsaved,
					}));
				this.close(event.ids);
				return unsaved.length > 0 ? [{ kind: 'revert', tabs: unsaved }] : [];
			}
		}
	}

	/** A moved file's tab takes its new path where it stands. */
	private follow(tab: ReferenceTab, id: string, input: FileTabInput): void {
		const from = tab.id;
		this.closed = this.closed.filter((entry) => entry.id !== id);
		this.row[this.row.indexOf(tab)] = { ...tab, id, input };
		const rename = (each: string): string => (each === from ? id : each);
		if (this.active === from) this.active = id;
		if (this.lastSelected === from) this.lastSelected = id;
		this.recent = this.recent.map(rename);
		if (this.pending !== null)
			this.pending = { ...this.pending, ids: this.pending.ids.map(rename) };
	}

	private tab(id: string): ReferenceTab | undefined {
		return this.row.find((tab) => tab.id === id);
	}

	private stickyCount(): number {
		return this.row.filter((tab) => tab.sticky).length;
	}

	private stickyAt(index: number): boolean {
		return this.row[index]?.sticky === true;
	}

	private activate(id: string): void {
		this.setSelection(id, []);
	}

	/** The ids of every selected tab, left to right. */
	private others(): string[] {
		return this.row.filter((tab) => tab.selected).map((tab) => tab.id);
	}

	/** The active tab and the tabs selected with it, as the group's one setter takes them. */
	private setSelection(id: string, others: readonly string[]): void {
		this.active = id;
		this.recent = [id, ...this.recent.filter((other) => other !== id)];
		for (const tab of this.row) tab.selected = tab.id === id || others.includes(tab.id);
	}

	private anchor(): string | null {
		const last = this.lastSelected;
		return last !== null && this.tab(last)?.selected === true ? last : this.active;
	}

	/** Lets go what adjoins the anchor on the side away from the tab, and takes all between the two. */
	private selectBetween(tab: ReferenceTab): void {
		const anchor = this.anchor();
		this.lastSelected = anchor;
		const from = this.row.findIndex((other) => other.id === anchor);
		const to = this.row.indexOf(tab);
		const beyond = from < to ? this.row.slice(0, from).reverse() : this.row.slice(from + 1);
		const end = beyond.findIndex((other) => !other.selected);
		const letGo = end < 0 ? beyond : beyond.slice(0, end);
		const between = this.row.filter(
			(_other, at) => at >= Math.min(from, to) && at <= Math.max(from, to),
		);
		const kept = this.row.filter((other) => other.selected && !letGo.includes(other));
		this.setSelection(
			tab.id,
			[...kept, ...between].map((other) => other.id),
		);
	}

	private unselect(tab: ReferenceTab): void {
		const others = this.others().filter((id) => id !== tab.id);
		if (others.length === 0) return;
		const next = this.recent.find((id) => others.includes(id));
		this.setSelection(this.active === tab.id ? (next ?? tab.id) : (this.active ?? tab.id), others);
	}

	/** A move makes the tab sticky exactly when it lands inside the sticky prefix it moved within. */
	private moveTo(tab: ReferenceTab, index: number): boolean {
		const to = Math.max(0, Math.min(index, this.row.length - 1));
		if (this.row.indexOf(tab) === to) return false;
		const stickyCount = this.stickyCount();
		this.row.splice(this.row.indexOf(tab), 1);
		this.row.splice(to, 0, tab);
		tab.sticky = to < stickyCount;
		return true;
	}

	private stick(tab: ReferenceTab): void {
		const stickyCount = this.stickyCount();
		tab.preview = false;
		this.row.splice(this.row.indexOf(tab), 1);
		this.row.splice(stickyCount, 0, tab);
		tab.sticky = true;
	}

	/** A drop lands left of the tab it names, the row without the tab that moves, or last. */
	private indexBefore(before: string | null | undefined, id: string): number | null {
		if (before === undefined) return null;
		const own = this.row.findIndex((tab) => tab.id === id);
		if (before === id && own >= 0) return own;
		const others = this.row.filter((tab) => tab.id !== id);
		const index = others.findIndex((tab) => tab.id === before);
		return index < 0 ? others.length : index;
	}

	private open(
		input: FileTabInput,
		options: {
			readonly editor?: ReferenceEditor;
			readonly index: number | null;
			readonly pinned: boolean;
			readonly sticky: boolean;
		},
	): void {
		const id = referenceId(input);
		this.closed = this.closed.filter((entry) => entry.id !== id);
		const sticky = options.sticky || (options.index !== null && this.stickyAt(options.index));
		const pinned = options.pinned || sticky;
		const existing = this.tab(id);
		if (existing !== undefined) {
			if (pinned) existing.preview = false;
			this.activate(id);
			if (options.index !== null) this.moveTo(existing, options.index);
			if (sticky && !existing.sticky) this.stick(existing);
			return;
		}
		let target = options.index ?? this.row.findIndex((tab) => tab.id === this.active) + 1;
		if (options.index === null && !sticky && this.stickyAt(target)) target = this.stickyCount();
		if (sticky) target = Math.min(target, this.stickyCount());
		const replaced = pinned ? undefined : this.row.find((tab) => tab.preview);
		if (replaced !== undefined) {
			if (target > this.row.indexOf(replaced)) target -= 1;
			this.row.splice(this.row.indexOf(replaced), 1);
			this.recent = this.recent.filter((other) => other !== replaced.id);
			if (this.active === replaced.id) this.active = null;
			if (this.pending !== null) {
				this.pending = {
					...this.pending,
					ids: this.pending.ids.filter((other) => other !== replaced.id),
				};
			}
		}
		this.row.splice(target, 0, {
			deleted: false,
			editor: options.editor ?? null,
			id,
			input,
			preview: !pinned,
			selected: false,
			sticky,
			unsaved: false,
		});
		this.activate(id);
	}

	/** A tab comes back with its unsaved edits, on its own side of the sticky boundary. */
	private restore({
		active,
		editor,
		index,
		input,
		sticky,
	}: Extract<FileOverlayEvent, { readonly type: 'tab-restored' }>): void {
		const id = referenceId(input);
		const open = this.tab(id);
		if (open === undefined) {
			this.closed = this.closed.filter((entry) => entry.id !== id);
			const before = this.row.filter((tab, at) => tab.sticky === sticky && at < index);
			const at = sticky ? before.length : this.stickyCount() + before.length;
			this.row.splice(at, 0, {
				deleted: false,
				editor: editor ?? null,
				id,
				input,
				preview: false,
				selected: false,
				sticky,
				unsaved: true,
			});
			this.recent.splice(1, 0, id);
		} else {
			open.editor ??= editor ?? null;
			open.preview = false;
		}
		if (active || this.active === null) this.activate(id);
	}

	/** Closes the tabs, inactive ones first. */
	private close(ids: readonly string[]): void {
		const unique = [...new Set(ids)].filter((id) => this.tab(id) !== undefined);
		const ordered = [
			...unique.filter((id) => id !== this.active),
			...unique.filter((id) => id === this.active),
		];
		this.batches += 1;
		for (const id of ordered) {
			const index = this.row.findIndex((tab) => tab.id === id);
			const tab = this.row[index];
			if (tab === undefined) continue;
			this.row.splice(index, 1);
			this.recent = this.recent.filter((other) => other !== id);
			if (this.lastSelected === id) this.lastSelected = null;
			if (this.active === id) {
				const next = this.recent[0];
				if (next === undefined) this.active = null;
				else this.activate(next);
			}
			const { editor, input, sticky } = tab;
			this.closed.push({ batch: this.batches, editor, id, index, input, sticky });
			if (this.closed.length > 20) this.closed.shift();
		}
	}

	private requestClose(target: FileTabCloseTarget): FileOverlayEffect[] {
		const nonSticky = this.row.filter((tab) => !tab.sticky).map((tab) => tab.id);
		let ids: readonly string[];
		switch (target.kind) {
			case 'tabs':
				ids = target.ids;
				break;
			case 'active': {
				const active = this.active === null ? undefined : this.tab(this.active);
				if (active === undefined) return [];
				if (active.sticky) {
					const next = this.recent.find((id) => this.tab(id)?.sticky === false);
					if (next !== undefined) this.activate(next);
					return [];
				}
				// The active tab goes first, and the question about unsaved edits with it.
				ids = (target.ids ?? [active.id, ...this.others()]).filter(
					(id) => this.tab(id)?.sticky === false,
				);
				break;
			}
			case 'others':
				for (const id of target.keepIds) {
					const tab = this.tab(id);
					if (tab !== undefined) tab.preview = false;
				}
				ids = nonSticky.filter((id) => !target.keepIds.includes(id));
				break;
			case 'left':
			case 'right': {
				if (target.kind === 'right' && this.active !== null) {
					const active = this.tab(this.active);
					if (active !== undefined) active.preview = false;
				}
				const index = this.row.findIndex((tab) => tab.id === target.id);
				if (index < 0) return [];
				ids = this.row
					.filter((tab, at) => !tab.sticky && (target.kind === 'left' ? at < index : at > index))
					.map((tab) => tab.id);
				break;
			}
			case 'saved': {
				const kept = new Set(target.keepIds);
				ids = this.recent.filter(
					(id) => this.tab(id)?.sticky === false && !this.tab(id)?.unsaved && !kept.has(id),
				);
				break;
			}
			case 'all':
				ids = nonSticky;
				break;
			case 'overlay':
				ids = this.row.map((tab) => tab.id);
				break;
		}
		const present = [...new Set(ids)].filter((id) => this.tab(id) !== undefined);
		if (present.length === 0) return [];
		const firstUnsaved = present.find((id) => this.tab(id)?.unsaved === true);
		if (firstUnsaved === undefined) {
			this.close(present);
			return [];
		}
		if (this.active !== firstUnsaved) this.activate(firstUnsaved);
		this.pending = { ids: present, saving: false };
		return [];
	}

	/** Undoes the last close: its tabs come back last closed first, then the last closed activates. */
	private reopen(): void {
		const last = this.closed.at(-1);
		if (last === undefined) return;
		const batch = this.closed.filter((entry) => entry.batch === last.batch);
		this.closed = this.closed.filter((entry) => entry.batch !== last.batch);
		for (const entry of batch.reverse()) {
			const fits = entry.sticky === this.stickyAt(entry.index);
			this.open(entry.input, {
				editor: entry.editor,
				index: fits ? entry.index : null,
				pinned: true,
				sticky: entry.sticky,
			});
		}
		this.activate(last.id);
	}
}

type ModeEventType =
	| 'dismissed'
	| 'file-bar-control-activated'
	| 'full-toggled'
	| 'layout-changed'
	| 'pip-restored'
	| 'terminal-replaced'
	| 'tier-chosen';

/** The production state in the reference's terms. */
function view(state: FileOverlayState): unknown {
	const { tabs } = state;
	return {
		active: tabs.activeId,
		anchor: tabs.anchorId ?? tabs.activeId,
		closed: tabs.closed.map((batch) =>
			batch.map(({ editor = null, id, index, sticky }) => ({ editor, id, index, sticky })),
		),
		mode: state.mode,
		pending:
			tabs.pendingClose === null
				? null
				: { ids: tabs.pendingClose.ids, saving: tabs.pendingClose.phase === 'saving' },
		recent: tabs.recent,
		row: tabs.tabs.map(({ deleted, editor = null, id, unsaved }, index) => ({
			deleted,
			editor,
			id,
			preview: id === tabs.previewId,
			selected: tabs.selected.includes(id),
			sticky: index < tabs.stickyCount,
			unsaved,
		})),
	};
}

/** The overlay's invariants that a transition broke; every transition keeps them all. */
function brokenInvariants(
	before: FileOverlayState,
	after: FileOverlayState,
	event: FileOverlayEvent,
): string[] {
	const { mode, tabs } = after;
	const ids = tabs.tabs.map((tab) => tab.id);
	const closed = tabs.closed.flat();
	const pending = tabs.pendingClose;
	const resolvedSave = (id: string): boolean =>
		(event.type === 'close-decided' && event.decision === 'discard') ||
		(event.type === 'close-saved' && !event.failedIds.includes(id)) ||
		(event.type === 'tabs-discarded' && event.ids.includes(id));
	const followed = (id: string): boolean =>
		event.type === 'tabs-retargeted' &&
		event.moves.some(
			(move) =>
				move.id === id &&
				tabs.tabs.some((tab) => tab.id === referenceId(move.input) && tab.unsaved),
		);
	const holds: Record<string, boolean> = {
		'a waiting close takes open tabs':
			pending === null || (pending.ids.length > 0 && pending.ids.every((id) => ids.includes(id))),
		'an active tab exactly while tabs are open': (tabs.activeId === null) === (ids.length === 0),
		'an unsaved tab leaves only through a resolved save decision or follows its file':
			before.tabs.tabs.every(
				(tab) => !tab.unsaved || ids.includes(tab.id) || resolvedSave(tab.id) || followed(tab.id),
			),
		'closed exactly while no tab is open': (mode.kind === 'closed') === (ids.length === 0),
		'left-expand appears only while offered':
			mode.leftExpandOffered || (mode.tier !== 'left-expand' && mode.restoreTier !== 'left-expand'),
		'sticky tabs fit in the row': tabs.stickyCount >= 0 && tabs.stickyCount <= ids.length,
		'the active tab and the anchor are selected':
			(tabs.activeId === null || tabs.selected.includes(tabs.activeId)) &&
			(tabs.anchorId === null || tabs.selected.includes(tabs.anchorId)),
		'the selected tabs are open, left to right':
			JSON.stringify(tabs.selected) ===
			JSON.stringify(ids.filter((id) => tabs.selected.includes(id))),
		'tab ids are unique': new Set(ids).size === ids.length,
		'the active tab leads the recent order': ids.length === 0 || tabs.recent[0] === tabs.activeId,
		'the preview is an open tab past the sticky ones':
			tabs.previewId === null || ids.indexOf(tabs.previewId) >= tabs.stickyCount,
		'the recent order holds every tab once':
			tabs.recent.length === ids.length && ids.every((id) => tabs.recent.includes(id)),
		'the reopen stack holds at most 20 closed tabs in non-empty batches':
			closed.length <= 20 &&
			tabs.closed.every((batch) => batch.length > 0) &&
			closed.every((entry) => !ids.includes(entry.id)),
	};
	return Object.entries(holds)
		.filter(([, held]) => !held)
		.map(([name]) => name);
}

const PATHS = ['/w/a', '/w/b', '/w/c', '/w/d', '/w/e'] as const;

const UNTITLED = ['Untitled-1', 'Untitled-2'] as const;

const fileInputArbitrary = fc
	.constantFrom(...PATHS)
	.map((path): FileTabFileInput => ({ kind: 'file', resource: { key: path, path } }));
const inputArbitrary: fc.Arbitrary<FileTabInput> = fc.oneof(
	{ arbitrary: fileInputArbitrary, weight: 5 },
	{
		arbitrary: fc
			.constantFrom(...UNTITLED)
			.map((name): FileTabInput => ({ kind: 'untitled', name })),
		weight: 2,
	},
);
const idArbitrary = fc.constantFrom(
	...PATHS.map((path) => `file:${path}`),
	...UNTITLED.map((name) => `untitled:${name}`),
);

const editorArbitrary = fc.constantFrom<ReferenceEditor>('markdown-preview', 'text-editor', null);

const targetArbitrary: fc.Arbitrary<FileTabCloseTarget> = fc.oneof(
	fc.constantFrom<FileTabCloseTarget>({ kind: 'active' }, { kind: 'all' }, { kind: 'overlay' }),
	fc
		.record({ id: idArbitrary, left: fc.boolean() })
		.map(({ id, left }): FileTabCloseTarget => ({ id, kind: left ? 'left' : 'right' })),
	fc
		.uniqueArray(idArbitrary, { maxLength: 2 })
		.map((keepIds): FileTabCloseTarget => ({ keepIds, kind: 'others' })),
	fc
		.uniqueArray(idArbitrary, { maxLength: 2 })
		.map((keepIds): FileTabCloseTarget => ({ keepIds, kind: 'saved' })),
	fc
		.record({ ids: fc.uniqueArray(idArbitrary, { maxLength: 3 }), keys: fc.boolean() })
		.map(({ ids, keys }): FileTabCloseTarget => ({ ids, kind: keys ? 'active' : 'tabs' })),
);

const eventArbitrary: fc.Arbitrary<FileOverlayEvent> = fc.oneof(
	{
		arbitrary: fc
			.record({
				before: fc.oneof(
					{ arbitrary: fc.constant(undefined), weight: 3 },
					fc.constant(null),
					idArbitrary,
				),
				input: inputArbitrary,
				preview: fc.boolean(),
			})
			.map((opened): FileOverlayEvent => ({ ...opened, type: 'file-opened' })),
		weight: 8,
	},
	{
		arbitrary: fc
			.record({
				id: idArbitrary,
				type: fc.constantFrom('tab-activated', 'tab-kept', 'tab-stuck', 'tab-unstuck'),
			})
			.map((event): FileOverlayEvent => event),
		weight: 5,
	},
	{
		arbitrary: fc
			.record({ id: idArbitrary, selection: fc.constantFrom('extend', 'keep', 'toggle') })
			.map(({ id, selection }): FileOverlayEvent => ({ id, selection, type: 'tab-selected' })),
		weight: 5,
	},
	{
		arbitrary: fc
			.record({ id: idArbitrary, index: fc.nat({ max: 5 }) })
			.map(({ id, index }): FileOverlayEvent => ({ id, index, type: 'tab-moved' })),
		weight: 2,
	},
	{
		arbitrary: fc
			.record({ id: idArbitrary, unsaved: fc.boolean() })
			.map(({ id, unsaved }): FileOverlayEvent => ({ id, type: 'unsaved-changed', unsaved })),
		weight: 3,
	},
	{
		arbitrary: fc
			.record({ editor: editorArbitrary, id: idArbitrary })
			.map((chosen): FileOverlayEvent => ({ ...chosen, type: 'editor-chosen' })),
		weight: 2,
	},
	{
		arbitrary: fc
			.record({ deleted: fc.boolean(), id: idArbitrary })
			.map(({ deleted, id }): FileOverlayEvent => ({ deleted, id, type: 'deleted-changed' })),
		weight: 1,
	},
	{
		arbitrary: targetArbitrary.map(
			(target): FileOverlayEvent => ({
				target,
				type: 'close-requested',
			}),
		),
		weight: 5,
	},
	{
		arbitrary: fc
			.constantFrom('cancel', 'discard', 'save')
			.map((decision): FileOverlayEvent => ({ decision, type: 'close-decided' })),
		weight: 3,
	},
	{
		arbitrary: fc
			.uniqueArray(idArbitrary, { maxLength: 2 })
			.map((failedIds): FileOverlayEvent => ({ failedIds, type: 'close-saved' })),
		weight: 2,
	},
	{ arbitrary: fc.constant<FileOverlayEvent>({ type: 'reopen-requested' }), weight: 3 },
	{
		arbitrary: fc
			.uniqueArray(fc.record({ id: idArbitrary, input: fileInputArbitrary }), {
				maxLength: 2,
				selector: (move) => move.id,
			})
			.map((moves): FileOverlayEvent => ({ moves, type: 'tabs-retargeted' })),
		weight: 2,
	},
	{
		arbitrary: fc
			.uniqueArray(idArbitrary, { maxLength: 3 })
			.map((ids): FileOverlayEvent => ({ ids, type: 'tabs-discarded' })),
		weight: 2,
	},
	{
		arbitrary: fc
			.record({
				active: fc.boolean(),
				editor: editorArbitrary.map((editor) => editor ?? undefined),
				index: fc.nat({ max: 5 }),
				input: inputArbitrary,
				sticky: fc.boolean(),
			})
			.map((event): FileOverlayEvent => ({ ...event, type: 'tab-restored' })),
		weight: 2,
	},
	{
		arbitrary: fc.constantFrom<FileOverlayEvent>(
			{ type: 'dismissed' },
			{ type: 'file-bar-control-activated' },
			{ type: 'full-toggled' },
			{ type: 'pip-restored' },
			{ type: 'terminal-replaced' },
			{ tier: 'default', type: 'tier-chosen' },
			{ tier: 'left-expand', type: 'tier-chosen' },
			{ leftExpandOffered: false, type: 'layout-changed' },
			{ leftExpandOffered: true, type: 'layout-changed' },
		),
		weight: 4,
	},
);

describe('the file overlay model', () => {
	it('follows the reference editor group and keeps its invariants under any event sequence', () => {
		fc.assert(
			fc.property(
				fc.boolean(),
				// Without an explicit size fast-check stops at 10 events, too few to stack sticky tabs,
				// previews and a waiting close.
				fc.array(eventArbitrary, { maxLength: 80, size: 'max' }),
				(offered, events) => {
					const reference = new ReferenceOverlay(offered);
					let state = createFileOverlayState(offered);
					for (const event of events) {
						const { effects, state: next } = transitionFileOverlay(state, event);
						expect(effects).toEqual(reference.apply(event));
						expect(view(next)).toEqual(reference.view());
						expect(brokenInvariants(state, next, event)).toEqual([]);
						// A transition that changes nothing keeps the same state, so no subscriber hears it. An
						// anchor may become the active tab's own without another tab leading the range.
						expect(next === state).toBe(
							JSON.stringify([view(next), next.tabs.anchorId]) ===
								JSON.stringify([view(state), state.tabs.anchorId]),
						);
						state = next;
					}
				},
			),
			{ numRuns: 400, seed: 20_261_127 },
		);
	});

	it('remembers the last 20 closed tabs and reopens them together as the row was', () => {
		const paths = Array.from({ length: 22 }, (_, index) => `/w/${String(index).padStart(2, '0')}`);
		let state = createFileOverlayState(false);
		for (const path of paths) {
			const input: FileTabInput = { kind: 'file', resource: { key: path, path } };
			state = transitionFileOverlay(state, { input, preview: false, type: 'file-opened' }).state;
		}
		state = transitionFileOverlay(state, {
			target: { kind: 'all' },
			type: 'close-requested',
		}).state;
		expect(state.mode.kind).toBe('closed');
		expect(state.tabs.closed.flat()).toHaveLength(20);

		state = transitionFileOverlay(state, { type: 'reopen-requested' }).state;
		expect(state.tabs.tabs.map((tab) => fileTabPath(tab.input))).toEqual(paths.slice(2));
		expect(state.tabs.activeId).toBe('file:/w/21');
		expect(state.mode.kind).toBe('open');
	});

	it('asks about a new file once, and closes its comparisons with it', () => {
		const untitled = { kind: 'untitled', name: 'Untitled-1' } as const;
		const [first, second] = ['/w/a', '/w/b'].map(
			(path) => ({ kind: 'file', resource: { key: path, path } }) as const,
		);
		if (first === undefined || second === undefined) throw new Error('No files to compare.');
		const compare = (left: FileTabFileInput | typeof untitled, right: typeof left) =>
			({ kind: 'change', left, right, title: 'comparison' }) as const;
		const newOnRight = compare(first, untitled);
		const files = compare(first, second);
		let state = createFileOverlayState(false);
		for (const input of [untitled, compare(untitled, first), newOnRight, files]) {
			state = transitionFileOverlay(state, { input, preview: false, type: 'file-opened' }).state;
		}
		for (const input of [untitled, newOnRight]) {
			const id = fileTabId(input, undefined);
			const event: FileOverlayEvent = { id, type: 'unsaved-changed', unsaved: true };
			state = transitionFileOverlay(state, event).state;
		}
		const ids = [untitled, newOnRight].map((input) => fileTabId(input, undefined));
		state = transitionFileOverlay(state, {
			target: { ids, kind: 'tabs' },
			type: 'close-requested',
		}).state;
		expect(state.tabs.tabs).toHaveLength(4);

		const { effects, state: closed } = transitionFileOverlay(state, {
			decision: 'discard',
			type: 'close-decided',
		});
		expect(effects).toMatchObject([{ kind: 'revert', tabs: [{ input: untitled }] }]);
		expect(closed.tabs.tabs.map(({ input }) => input)).toEqual([files]);
	});
});
