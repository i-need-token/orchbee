import { useMemo, useSyncExternalStore, type ComponentProps } from 'react';

import type {
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../../code-editor';
import type {
	FileChangeSide,
	FileTabMultiDiff,
} from '../../../../../../../../../../file-tab-inputs';
import type {
	FileOverlayChange,
	FileOverlayChanges,
} from '../../../../../../../../../file-overlay-contract';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type MultiDiffEntry = ComponentProps<
	CodeEditorRuntime['CodeEditorMultiDiffView']
>['entries'][number];
type SideHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;

/** A side's document identity: the same file, version or missing side holds one document. */
function sideId(side: FileChangeSide | null, path: string): string {
	if (side === null) return `empty:${path}`;
	return side.kind === 'git'
		? `git:${side.ref}:${side.resource.key}`
		: `${side.kind}:${side.resource.key}`;
}

/**
 * A group's changes as the multi-diff lists them, each with the documents of its sides, held while
 * the list is followed, as VS Code's multi-diff resolves every listed file's models: the working
 * tree's file as text, a version from Git, or an empty document for the side a change does not
 * have. Each change keeps its entry, and the list its array, while nothing in them changes.
 */
class MultiDiffEntries {
	private entries: readonly MultiDiffEntry[] | null = null;
	private holds = new Map<string, SideHold>();
	private list: readonly FileOverlayChange[] | null = null;
	private readonly listeners = new Set<() => void>();
	private readonly changes: FileOverlayChanges;
	private readonly documents: CodeEditorOverlayDocuments;
	private readonly group: FileTabMultiDiff['group'];
	private readonly repository: string;
	private stop: (() => void) | null = null;

	public constructor(
		documents: CodeEditorOverlayDocuments,
		changes: FileOverlayChanges,
		{ group, repository }: Pick<FileTabMultiDiff, 'group' | 'repository'>,
	) {
		this.changes = changes;
		this.documents = documents;
		this.group = group;
		this.repository = repository;
	}

	/** The listed changes; null until the group's rows are read while the list is followed. */
	public readonly getEntries = (): readonly MultiDiffEntry[] | null => this.entries;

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
			this.entries = null;
			this.list = null;
			// After whatever shows next takes its holds, so a document it shares is kept, not read again.
			queueMicrotask(() => {
				for (const hold of holds) hold.release();
			});
		};
	};

	private update(): void {
		const list = this.changes.group(this.repository, this.group);
		// A list once read stays until the next one is.
		if (list === null || list === this.list) return;
		this.list = list;
		const previous = new Map((this.entries ?? []).map((entry) => [entry.key, entry]));
		const holds = new Map<string, SideHold>();
		const take = (side: FileChangeSide | null, path: string): SideHold['document'] => {
			const id = sideId(side, path);
			let hold = holds.get(id) ?? this.holds.get(id);
			if (hold === undefined) hold = this.hold(side, path);
			holds.set(id, hold);
			return hold.document;
		};
		const entries = list.map(({ description, modified, name, original, resource: { path } }) => {
			const entry = {
				description,
				key: path,
				modified: take(modified, path),
				name,
				original: take(original, path),
			};
			const kept = previous.get(path);
			return kept !== undefined &&
				kept.description === entry.description &&
				kept.modified === entry.modified &&
				kept.name === entry.name &&
				kept.original === entry.original
				? kept
				: entry;
		});
		for (const [id, hold] of this.holds) if (!holds.has(id)) hold.release();
		this.holds = holds;
		const unchanged =
			this.entries !== null &&
			this.entries.length === entries.length &&
			entries.every((entry, index) => entry === this.entries?.[index]);
		if (unchanged) return;
		this.entries = entries;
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
 * The entries of a multi-diff tab's group while the calling content is mounted, with their documents
 * held until it goes; null until the group's rows are read, or without Source Control's changes. The
 * list follows the group, whichever change an open reveals.
 */
export function useMultiDiffEntries(
	documents: CodeEditorOverlayDocuments,
	changes: FileOverlayChanges | null,
	{ group, repository }: FileTabMultiDiff,
): readonly MultiDiffEntry[] | null {
	const entries = useMemo(
		() =>
			changes === null ? null : new MultiDiffEntries(documents, changes, { group, repository }),
		[changes, documents, group, repository],
	);
	return useSyncExternalStore(
		entries?.subscribe ?? subscribeToNothing,
		entries?.getEntries ?? nothingListed,
		entries?.getEntries ?? nothingListed,
	);
}
