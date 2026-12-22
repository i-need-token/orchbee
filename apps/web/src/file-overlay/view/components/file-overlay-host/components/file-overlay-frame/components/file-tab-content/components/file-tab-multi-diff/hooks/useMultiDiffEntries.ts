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
import type { FileTabContents } from '../../../../../../../../../../workspace-stores';
import type {
	FileOverlayChange,
	FileOverlayListChanges,
	FileOverlayPlace,
} from '../../../../../../../../../file-overlay-contract';
import type { MultiDiffEntry } from '../types/multi-diff-entry';
import { listedChanges } from '../utils/listedChanges';

type SideHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;

/** An entry of the list, which stays the same while it shows the same sides. */
interface ListedEntry {
	readonly entry: MultiDiffEntry;
	readonly modified: string;
	readonly original: string;
}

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

function sameListed(one: ListedEntry, other: ListedEntry): boolean {
	return (
		one.modified === other.modified &&
		one.original === other.original &&
		one.entry.description === other.entry.description &&
		one.entry.name === other.entry.name &&
		one.entry.renamedFrom?.description === other.entry.renamedFrom?.description &&
		one.entry.renamedFrom?.path === other.entry.renamedFrom?.path &&
		one.entry.status === other.entry.status
	);
}

/** A multi-diff's list, in the order Git tells it, and where the Workspace's files are. */
export interface MultiDiffListing {
	readonly entries: readonly MultiDiffEntry[];
	readonly place: FileOverlayPlace;
}

/**
 * A group's or a commit's changes as the multi-diff lists them, each opening the documents of its sides
 * as its view holds them: the working tree's file as text, whose edits its own tab keeps, a version from
 * Git, or an empty document for the side a change does not have. Each change keeps its entry, and the
 * list its array, while nothing in them changes.
 */
class MultiDiffEntries {
	private readonly changes: FileOverlayListChanges;
	private readonly contents: FileTabContents | null;
	private readonly documents: CodeEditorOverlayDocuments;
	private list: readonly FileOverlayChange[] | null = null;
	private readonly listed: FileTabChangeList;
	private readonly listeners = new Set<() => void>();
	private listing: MultiDiffListing | null = null;
	private shown = new Map<string, ListedEntry>();
	private stop: (() => void) | null = null;
	/** The list's tab, from which a listed file's edits open it beside the list. */
	private readonly tabId: string;
	/** The terminal whose session the list was read through; null for the Workspace's own. */
	private terminal: string | null = null;

	public constructor(
		documents: CodeEditorOverlayDocuments,
		contents: FileTabContents | null,
		changes: FileOverlayListChanges,
		listed: FileTabChangeList,
		tabId: string,
	) {
		this.changes = changes;
		this.contents = contents;
		this.documents = documents;
		this.listed = listed;
		this.tabId = tabId;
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
			this.list = null;
			this.listing = null;
			this.shown = new Map();
		};
	};

	private update(): void {
		const list = listedChanges(this.changes, this.listed);
		const place = this.changes.place();
		// A list once read stays until the next one is.
		if (list === null || place === null) return;
		const before = this.listing;
		const { terminal = null } = this.changes.reader();
		const moved = terminal !== this.terminal;
		if (!moved && list === this.list && place === before?.place) return;
		this.list = list;
		this.terminal = terminal;
		const shown = new Map<string, ListedEntry>();
		for (const change of list) {
			const listed = this.listEntry(change, place);
			// Another session's versions in Git are other documents.
			const kept = moved ? undefined : this.shown.get(listed.entry.key);
			shown.set(listed.entry.key, kept !== undefined && sameListed(kept, listed) ? kept : listed);
		}
		this.shown = shown;
		const entries = [...shown.values()].map(({ entry }) => entry);
		const unchanged =
			before !== null &&
			before.entries.length === entries.length &&
			entries.every((entry, index) => entry === before.entries[index]);
		if (unchanged && place === before.place) return;
		this.listing = { entries: unchanged ? before.entries : entries, place };
		for (const listener of this.listeners) listener();
	}

	private listEntry(change: FileOverlayChange, place: FileOverlayPlace): ListedEntry {
		const { modified, original, resource } = change;
		const { path } = resource;
		const status = statusOf(original?.resource, modified?.resource);
		const from = status === 'renamed' ? (original?.resource.path ?? null) : null;
		return {
			entry: {
				...described(path, place),
				hold: () => this.holdSides(change),
				key: path,
				path,
				renamedFrom: from === null ? null : { ...described(from, place), path: from },
				status,
			},
			modified: sideId(modified, path),
			original: sideId(original, path),
		};
	}

	private holdSides({
		modified,
		original,
		resource: { path },
	}: FileOverlayChange): ReturnType<MultiDiffEntry['hold']> {
		const left = this.hold(original, path);
		const right = this.hold(modified, path);
		const stop =
			modified?.kind === 'file'
				? this.contents?.followListed(this.tabId, modified, right.document)
				: undefined;
		return {
			modified: right.document,
			original: left.document,
			release: () => {
				stop?.();
				// After whatever shows next takes its holds, so a document it shares is kept, not read again.
				setTimeout(() => {
					left.release();
					right.release();
				}, 0);
			},
		};
	}

	private hold(side: FileChangeSide | null, path: string): SideHold {
		if (side === null) return this.documents.openEmpty(path);
		if (side.kind === 'git') {
			const scope = this.terminal === null ? null : this.contents?.scopeOn(this.terminal);
			return (scope ?? this.documents).openVersion(side);
		}
		if (side.kind === 'disk') return this.documents.openDisk(side.resource);
		const hold = this.documents.open(side.resource, { source: 'restored', text: true });
		if (hold.kind === 'text') return hold;
		hold.release();
		throw new Error('A file opened as text opened in the image preview.');
	}
}

const subscribeToNothing = (): (() => void) => () => undefined;
const nothingListed = (): null => null;

/**
 * The entries of a multi-diff's list while the calling content is mounted; null until its changes are
 * read, or without Source Control's changes. A group's list follows the group.
 */
export function useMultiDiffEntries(
	documents: CodeEditorOverlayDocuments,
	contents: FileTabContents | null,
	changes: FileOverlayListChanges | null,
	listed: FileTabChangeList,
	tabId: string,
): MultiDiffListing | null {
	const entries = useMemo(
		() =>
			changes === null ? null : new MultiDiffEntries(documents, contents, changes, listed, tabId),
		[changes, contents, documents, listed, tabId],
	);
	return useSyncExternalStore(
		entries?.subscribe ?? subscribeToNothing,
		entries?.getListing ?? nothingListed,
		entries?.getListing ?? nothingListed,
	);
}
