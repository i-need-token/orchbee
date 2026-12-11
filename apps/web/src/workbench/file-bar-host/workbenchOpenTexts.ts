import {
	fileTabFile,
	type FileOverlayStore,
	type FileTab,
	type FileTabContents,
	type FileTabTextDocument,
} from '../../file-overlay';
import type { FileSearchOpenText, FileSearchOpenTexts } from '../../file-search';
import type { FileResource } from '../../file-session';

interface WorkbenchOpenTextsOptions {
	/** The content behind the tabs, once anything asked for it. */
	readonly peek: () => FileTabContents | null;
	/** Saves a tab's text as Save does, through the files of its terminal where it names one. */
	readonly save: (
		document: FileTabTextDocument,
		resource: FileResource,
		terminal: string | undefined,
	) => ReturnType<NonNullable<FileSearchOpenText['document']>['save']>;
	/** Whether a tab shows the files of the machine the search reads. */
	readonly shows: (tab: FileTab) => boolean;
	/** The content behind the tabs; null without file sessions. */
	readonly start: () => FileTabContents | null;
	/** The Workspace's overlay, whose tabs they are. */
	readonly store: FileOverlayStore;
}

type OpenDocument = NonNullable<FileSearchOpenText['document']>;

/** The text that a tab's document holds, which it saves with `save`; none until it shows any. */
function openText(
	contents: FileTabContents,
	document: FileTabTextDocument | null,
	path: string,
	save: (document: FileTabTextDocument) => ReturnType<OpenDocument['save']>,
): FileSearchOpenText[] {
	const state = document?.getState();
	if (document === null || state?.kind !== 'text') return [];
	const { model } = state;
	return [
		{
			document: document.writable
				? {
						encoding: state.content.encoding,
						model,
						save: () => save(document),
						unsaved: state.unsaved,
					}
				: null,
			highlight: (highlights) => contents.getDocuments()?.highlightMatches(document, highlights),
			model,
			path,
		},
	];
}

/** A new file keeps what a replace edits unsaved, as VS Code saves no untitled editor. */
const keepUnsaved: OpenDocument['save'] = () => Promise.resolve({ kind: 'ok', value: null });

/**
 * The text documents a Workspace's tabs hold of the files of the machine a search reads and of new
 * ones, in the row's order, which Search reads as VS Code searches the models of its open editors; a
 * tab never shown holds none, and its file is read from the disk, as a search editor's is, which holds
 * its results alone. A replace edits the text of a tab whose file can be written, and saves it as
 * Save does.
 */
export function workbenchOpenTexts({
	peek,
	save,
	shows,
	start,
	store,
}: WorkbenchOpenTextsOptions): FileSearchOpenTexts {
	const tabs = () => store.state.getState().tabs.tabs.filter(shows);
	return {
		// A comparison names no file, as VS Code's diff editor has no resource of its own.
		files: () =>
			tabs().flatMap(({ input }) => {
				if (input.kind === 'untitled') return [input.name];
				const file = input.kind === 'change' ? null : fileTabFile(input);
				return file === null ? [] : [file.resource.path];
			}),
		list: () => {
			const contents = peek();
			if (contents === null) return [];
			const read = new Set<string>();
			return tabs().flatMap(({ id, input, machine, terminal }) => {
				if (input.kind === 'untitled') {
					return openText(contents, contents.textDocument(id), input.name, keepUnsaved);
				}
				const resource = input.kind === 'search-file' ? undefined : fileTabFile(input)?.resource;
				if (resource === undefined || read.has(resource.key)) return [];
				read.add(resource.key);
				const document = contents.fileDocument(resource.key, machine);
				return openText(contents, document, resource.path, (held) =>
					save(held, resource, terminal),
				);
			});
		},
		newFiles: () =>
			new Map(
				tabs().flatMap(({ input, words }) =>
					input.kind === 'untitled' ? [[input.name, words] as const] : [],
				),
			),
		subscribe: (listener) => {
			const contents = start();
			if (contents === null) return () => undefined;
			const watched = new Map<FileTabTextDocument, () => void>();
			// A document lists its text once it has loaded.
			const watch = (): void => {
				const held = new Set<FileTabTextDocument>();
				for (const { id } of tabs()) {
					for (const document of [contents.textDocument(id), contents.leftDocument(id)]) {
						if (document !== null) held.add(document);
					}
				}
				for (const [document, stop] of watched) {
					if (held.has(document)) continue;
					watched.delete(document);
					stop();
				}
				for (const document of held) {
					if (!watched.has(document)) watched.set(document, document.subscribe(listener));
				}
			};
			const changed = (): void => {
				watch();
				listener();
			};
			const stops = [
				contents.subscribe(changed),
				store.state.subscribe((state, previous) => {
					if (state.tabs.tabs !== previous.tabs.tabs) changed();
				}),
			];
			watch();
			return () => {
				for (const stop of [...stops, ...watched.values()]) stop();
			};
		},
	};
}
