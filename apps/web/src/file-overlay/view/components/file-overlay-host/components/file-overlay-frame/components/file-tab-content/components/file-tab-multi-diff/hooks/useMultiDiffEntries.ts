import { useMemo, useSyncExternalStore } from 'react';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../../../code-editor';
import {
	filePathName,
	filePathParent,
	relativeFilePath,
	type FileResource,
} from '../../../../../../../../../../../file-session';
import type {
	FileChangeSide,
	FileTabChangeList,
} from '../../../../../../../../../../file-tab-inputs';
import type {
	FileOverlayChange,
	FileOverlayChanges,
	FileOverlayPlace,
} from '../../../../../../../../../file-overlay-contract';
import type { MultiDiffEntry } from '../types/multi-diff-entry';
import { listedChanges } from '../utils/listedChanges';

type SideHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;

/** A side's document identity: the same file, version or missing side holds one document. */
function sideId(side: FileChangeSide | null, path: string): string {
	if (side === null) return `empty:${path}`;
	return side.kind === 'git'
		? `git:${side.ref}:${side.resource.key}`
		: `${side.kind}:${side.resource.key}`;
}

/** A file's name, and its folder as VS Code's labels tell it, relative to the Workspace's root. */
function described(
	path: string,
	{ root, rules }: FileOverlayPlace,
): { readonly description: string; readonly name: string } {
	const folder = filePathParent(path, rules) ?? '';
	return {
		description: root === null ? folder : relativeFilePath(folder, root, rules),
		name: filePathName(path, rules),
	};
}

function statusOf(
	original: FileResource | undefined,
	modified: FileResource | undefined,
): MultiDiffEntry['status'] {
	if (modified === undefined) return 'deleted';
	if (original === undefined) return 'added';
	return original.path === modified.path ? 'modified' : 'renamed';
}

function sameEntry(one: MultiDiffEntry, other: MultiDiffEntry): boolean {
	return (
		one.description === other.description &&
		one.modified === other.modified &&
		one.name === other.name &&
		one.original === other.original &&
		one.renamedFrom?.description === other.renamedFrom?.description &&
		one.renamedFrom?.path === other.renamedFrom?.path &&
		one.status === other.status
	);
}

/** A multi-diff's list, in the order Git tells it, and where the Workspace's files are. */
export interface MultiDiffListing {
	readonly entries: readonly MultiDiffEntry[];
	readonly place: FileOverlayPlace;
}

/**
 * A group's or a commit's changes as the multi-diff lists them, each with the documents of its
 * sides, held while the list is followed, as VS Code's multi-diff resolves every listed file's
 * models: the working tree's file as text, a version from Git, or an empty document for the side a
 * change does not have. Each change keeps its entry, and the list its array, while nothing in them
 * changes.
 */
class MultiDiffEntries {
	private listing: MultiDiffListing | null = null;
	private holds = new Map<string, SideHold>();
	private list: readonly FileOverlayChange[] | null = null;
	private readonly listeners = new Set<() => void>();
	private readonly changes: FileOverlayChanges;
	private readonly documents: CodeEditorOverlayDocuments;
	private readonly listed: FileTabChangeList;
	private stop: (() => void) | null = null;

	public constructor(
		documents: CodeEditorOverlayDocuments,
		changes: FileOverlayChanges,
		listed: FileTabChangeList,
	) {
		this.changes = changes;
		this.documents = documents;
		this.listed = listed;
	}

	/** The listed changes; null until they are read while the list is followed. */
	public readonly getListing = (): MultiDiffListing | null => this.listing;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		if (this.stop === null) {
			this.stop = this.changes.subscribe(() => this.update());
			this.update();
		}
		return () => {
			if (!this.listeners.delete(listener) || this.listeners.size > 0) return;
			this.stop?.();
			this.stop = null;
			const holds = [...this.holds.values()];
			this.holds = new Map();
			this.listing = null;
			this.list = null;
			// After whatever shows next takes its holds, so a document it shares is kept, not read again.
			queueMicrotask(() => {
				for (const hold of holds) hold.release();
			});
		};
	};

	private update(): void {
		const list = listedChanges(this.changes, this.listed);
		const place = this.changes.place();
		// A list once read stays until the next one is.
		if (list === null || place === null) return;
		if (list === this.list && place === this.listing?.place) return;
		this.list = list;
		const shown = this.listing;
		const previous = new Map((shown?.entries ?? []).map((entry) => [entry.key, entry]));
		const holds = new Map<string, SideHold>();
		const take = (side: FileChangeSide | null, path: string): SideHold['document'] => {
			const id = sideId(side, path);
			let hold = holds.get(id) ?? this.holds.get(id);
			if (hold === undefined) hold = this.hold(side, path);
			holds.set(id, hold);
			return hold.document;
		};
		const entries = list.map(({ modified, original, resource: { path } }): MultiDiffEntry => {
			const status = statusOf(original?.resource, modified?.resource);
			const from = status === 'renamed' ? (original?.resource.path ?? null) : null;
			const entry = {
				...described(path, place),
				key: path,
				modified: take(modified, path),
				original: take(original, path),
				path,
				renamedFrom: from === null ? null : { ...described(from, place), path: from },
				status,
			};
			const kept = previous.get(path);
			return kept !== undefined && sameEntry(kept, entry) ? kept : entry;
		});
		for (const [id, hold] of this.holds) if (!holds.has(id)) hold.release();
		this.holds = holds;
		const unchanged =
			shown !== null &&
			shown.entries.length === entries.length &&
			entries.every((entry, index) => entry === shown.entries[index]);
		if (unchanged && place === shown.place) return;
		this.listing = { entries: unchanged ? shown.entries : entries, place };
		for (const listener of this.listeners) listener();
	}

	private hold(side: FileChangeSide | null, path: string): SideHold {
		if (side === null) return this.documents.openEmpty(path);
		if (side.kind === 'git') return this.documents.openVersion(side);
		if (side.kind === 'disk') return this.documents.openDisk(side.resource);
		const hold = this.documents.open(side.resource, { source: 'diff', text: true });
		if (hold.kind === 'text') return hold;
		hold.release();
		throw new Error('A file opened as text opened in the image preview.');
	}
}

const subscribeToNothing = (): (() => void) => () => undefined;
const nothingListed = (): null => null;

/**
 * The entries of a multi-diff's list while the calling content is mounted, with their documents held
 * until it goes; null until its changes are read, or without Source Control's changes. A group's list
 * follows the group.
 */
export function useMultiDiffEntries(
	documents: CodeEditorOverlayDocuments,
	changes: FileOverlayChanges | null,
	listed: FileTabChangeList,
): MultiDiffListing | null {
	const entries = useMemo(
		() => (changes === null ? null : new MultiDiffEntries(documents, changes, listed)),
		[changes, documents, listed],
	);
	return useSyncExternalStore(
		entries?.subscribe ?? subscribeToNothing,
		entries?.getListing ?? nothingListed,
		entries?.getListing ?? nothingListed,
	);
}
