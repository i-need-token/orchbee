import { fileOverlayMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
	readFilePathRules,
	type FileEntry,
	type FilePathRules,
	type FilePicker,
	type FileResult,
	type FileWorkspaceSession,
} from '../../file-session';
import type {
	WorkbenchQuickInputSessions,
	WorkbenchQuickPickAcceptance,
} from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import {
	saveAsFieldPath,
	saveAsNameSelection,
	saveAsVerdict,
	type SaveAsEntryState,
} from './save-as-paths';

/** What a Save As picker says, in the Client's locale. */
export interface SaveAsPickerText {
	readonly format: (descriptor: MessageDescriptor, values: { readonly name: string }) => string;
	readonly formatLabel: (descriptor: MessageDescriptor) => string;
}

/** A row's folder or file, or the file chosen to save as. */
interface SaveAsChoice {
	/** A folder to go into, as `..` and each folder's row are. */
	readonly folder: boolean;
	/** A file there, which the person agrees to replace before it is. */
	readonly overwrite: boolean;
	readonly path: string;
}

interface SaveAsRow {
	readonly choice: SaveAsChoice;
	readonly id: string;
	readonly name: string;
}

/** A folder's rows, and its entries by key. */
interface SaveAsFolder {
	readonly entries: ReadonlyMap<string, FileEntry>;
	readonly rows: readonly SaveAsRow[];
}

type Kept = Extract<WorkbenchQuickPickAcceptance<SaveAsChoice>, { readonly kind: 'kept' }>;

/** The folder a field's text lists, without the separator at its end unless it is a root. */
function folderPath(folder: string, rules: FilePathRules): string {
	const root = rules.os === 'windows' ? 3 : 1;
	return folder.length > root ? folder.slice(0, -1) : folder;
}

async function listFolder(
	picker: FilePicker,
	path: string,
	signal: AbortSignal,
): Promise<FileResult<readonly FileEntry[]>> {
	const entries: FileEntry[] = [];
	let cursor: string | null = null;
	do {
		const page = await picker.list(path, cursor, signal);
		if (page.kind === 'error') return page;
		entries.push(...page.value.entries);
		cursor = page.value.cursor;
	} while (cursor !== null);
	return { kind: 'ok', value: entries };
}

/**
 * VS Code's rows of its simple file dialog: `..` above any folder but a root, then the folders, then
 * the files, each by name. A name no request can carry is left out.
 */
function folderRows(
	path: string,
	entries: readonly FileEntry[],
	rules: FilePathRules,
): SaveAsFolder {
	const byKey = new Map<string, FileEntry>();
	const rows: SaveAsRow[] = [];
	for (const entry of entries) {
		if (entry.unrepresentable) continue;
		const child = filePathChild(path, entry.name, rules);
		byKey.set(filePathKey(child, rules), entry);
		const folder = entry.type === 'directory';
		rows.push({
			choice: { folder, overwrite: !folder, path: child },
			id: entry.name,
			name: entry.name,
		});
	}
	rows.sort((left, right) => {
		if (left.choice.folder !== right.choice.folder) return left.choice.folder ? -1 : 1;
		return left.name.localeCompare(right.name);
	});
	const parent = filePathParent(path, rules);
	if (parent !== null) {
		rows.unshift({
			choice: { folder: true, overwrite: false, path: parent },
			id: '..',
			name: '..',
		});
	}
	return { entries: byKey, rows };
}

/** A name's extension, as VS Code's `extname` finds it: none for a name that starts with its only dot. */
function hasExtension(name: string): boolean {
	return name.lastIndexOf('.') > 0;
}

/**
 * The question before a Save As replaces a file, as VS Code's simple dialog asks it: the path in the
 * field with the question under it. Enter replaces the file; Escape, or typing, goes back to the
 * picker, as VS Code's does.
 */
async function confirmOverwrite(
	quickInput: WorkbenchQuickInputSessions,
	path: string,
	question: string,
	signal: AbortSignal,
): Promise<boolean> {
	if (signal.aborted) return false;
	const asking = new AbortController();
	const stop = (): void => asking.abort();
	signal.addEventListener('abort', stop, { once: true });
	try {
		const outcome = await quickInput.pick<true>({
			entries: [],
			ignoreFocusOut: true,
			onAccept: () => Promise.resolve({ kind: 'accepted', value: true }),
			provide: (text, show) => {
				if (text === path) show({ empty: question, entries: [] });
				else queueMicrotask(stop);
			},
			signal: asking.signal,
			title: question,
			value: path,
		});
		return outcome.kind === 'accepted';
	} finally {
		signal.removeEventListener('abort', stop);
	}
}

/**
 * VS Code's simple file dialog as it saves a file of a remote machine, the picker Orchbee uses for
 * any machine but Desktop's own and on the Web. It opens at the file, with its name selected but for
 * its extension, and lists the folder its text names, as the person types: `~` at the start stands
 * for the home directory. Typing on a name completes it from the folder's rows, which makes a folder,
 * not a file, active; Enter on a folder, `..` among them, goes into it with the name to save as, and
 * otherwise chooses the active file or the file the text names, once VS Code's checks pass and the
 * person agrees to replace a file there. VS Code's question that creates a missing folder asks for a
 * path that exists here; the picker has no type filters, and the arrows leave the text as it is.
 * Answers the path, null once the person gave up, or why the picker could not open.
 */
export async function pickSaveAsPath(
	quickInput: WorkbenchQuickInputSessions,
	session: FileWorkspaceSession,
	path: string,
	text: SaveAsPickerText,
	signal: AbortSignal,
): Promise<FileResult<string | null>> {
	const rules = await readFilePathRules(session, signal);
	if (signal.aborted) return { error: { code: 'cancelled' }, kind: 'error' };
	if (rules === null) return { error: { code: 'failed' }, kind: 'error' };
	const opened = await session.pickers.open(signal);
	if (opened.kind === 'error') return opened;
	const picker = opened.value;
	const { format, formatLabel } = text;
	const kept = (message: MessageDescriptor, values?: { readonly name: string }): Kept => ({
		kind: 'kept',
		validation: {
			message: values === undefined ? formatLabel(message) : format(message, values),
			severity: 'error',
		},
	});
	const folders = new Map<string, Promise<FileResult<SaveAsFolder>>>();
	const settled = new Set<string>();
	/** A folder's rows, listed once for the picker; a listing given up is listed again. */
	const folderOf = (folder: string): Promise<FileResult<SaveAsFolder>> => {
		const key = filePathKey(folder, rules);
		let listing = folders.get(key);
		if (listing === undefined) {
			listing = listFolder(picker, folder, signal).then((listed) => {
				if (listed.kind === 'ok') settled.add(key);
				else if (listed.error.code === 'cancelled') folders.delete(key);
				else settled.add(key);
				return listed.kind === 'ok'
					? { kind: 'ok', value: folderRows(folder, listed.value, rules) }
					: listed;
			});
			folders.set(key, listing);
		}
		return listing;
	};
	const entriesOf = (rows: readonly SaveAsRow[]) =>
		rows.map((row) => ({
			icon: row.choice.folder
				? undefined
				: { kind: 'file' as const, name: row.name, path: row.choice.path },
			id: row.id,
			kind: 'item' as const,
			label: row.name,
			value: row.choice,
		}));
	let field = path;
	let selection = saveAsNameSelection(path, filePathName(path, rules));
	/** The name Enter on a folder keeps, as VS Code's `trailing`: the file's, or a typed one. */
	let trailing = filePathName(path, rules);
	/** The text as the person typed it, before a completion; only typing on it completes a name. */
	let typed = path;
	let shown: readonly SaveAsRow[] = [];
	try {
		for (;;) {
			typed = field;
			const outcome = await quickInput.pick<SaveAsChoice>({
				entries: [],
				ignoreFocusOut: true,
				onAccept: async (active, value) => {
					field = value;
					if (active?.folder === true) {
						const next = filePathChild(active.path, trailing, rules);
						const cursor = next.length - trailing.length;
						return { kind: 'kept', selection: [cursor, cursor], text: next };
					}
					if (active !== null) return { kind: 'accepted', value: active };
					const parsed = saveAsFieldPath(value, rules, picker.home);
					if (parsed === null) return kept(fileOverlayMessages.saveAsInvalidPath);
					const folder = folderPath(parsed.folder, rules);
					const listed = await folderOf(folder);
					if (parsed.name === '') {
						return kept(
							listed.kind === 'ok'
								? fileOverlayMessages.saveAsFolderExists
								: fileOverlayMessages.saveAsPathNotFound,
						);
					}
					const chosen = filePathChild(folder, parsed.name, rules);
					let parent: SaveAsEntryState = 'directory';
					let target: SaveAsEntryState = 'missing';
					if (listed.kind === 'ok') {
						const entry = listed.value.entries.get(filePathKey(chosen, rules));
						if (entry !== undefined) target = entry.type === 'directory' ? 'directory' : 'file';
					} else if (listed.error.code === 'not-found' || listed.error.code === 'not-directory') {
						parent = 'missing';
					}
					// Any other failure to list the folder leaves the write to say why it fails.
					switch (saveAsVerdict(target, parent, parsed.name, rules.os)) {
						case 'folder-exists':
							return kept(fileOverlayMessages.saveAsFolderExists);
						case 'invalid-name':
							return kept(fileOverlayMessages.saveAsInvalidName);
						case 'parent-missing':
							return kept(fileOverlayMessages.saveAsPathMissing);
						case 'overwrite':
							return { kind: 'accepted', value: { folder: false, overwrite: true, path: chosen } };
						case 'save':
							return { kind: 'accepted', value: { folder: false, overwrite: false, path: chosen } };
					}
				},
				provide: (value, show, providing) => {
					const extending = value.length > typed.length && value.startsWith(typed);
					typed = value;
					const parsed = saveAsFieldPath(value, rules, picker.home);
					// Text that names no path leaves the rows as they are, as VS Code's does.
					if (parsed === null) {
						show({ activeId: null, entries: entriesOf(shown) });
						return;
					}
					const folder = folderPath(parsed.folder, rules);
					const listing = folderOf(folder);
					if (!settled.has(filePathKey(folder, rules))) {
						show({ busy: true, entries: entriesOf(shown), keepActive: true });
					}
					void listing.then((listed) => {
						if (providing.aborted) return;
						if (listed.kind === 'error') {
							const missing = parsed.name === '' && listed.error.code !== 'cancelled';
							show({
								activeId: null,
								entries: entriesOf(shown),
								validation: missing
									? {
											message: formatLabel(fileOverlayMessages.saveAsPathNotFound),
											severity: 'error',
										}
									: null,
							});
							return;
						}
						shown = listed.value.rows;
						const { name } = parsed;
						const lower = name.toLowerCase();
						const match =
							extending && name !== ''
								? shown.find((row) => row.id !== '..' && row.name.toLowerCase().startsWith(lower))
								: undefined;
						if (match === undefined) {
							if (hasExtension(name)) trailing = name;
							show({ activeId: null, entries: entriesOf(shown), validation: null });
							return;
						}
						const completion = match.name.slice(name.length);
						show({
							activeId: match.choice.folder ? match.id : null,
							entries: entriesOf(shown),
							validation: null,
							...(completion === ''
								? {}
								: {
										selection: [value.length, value.length + completion.length],
										text: `${value}${completion}`,
									}),
						});
					});
				},
				signal,
				title: formatLabel(fileOverlayMessages.saveAsTitle),
				value: field,
				valueSelection: selection,
			});
			if (outcome.kind === 'cancelled') return { kind: 'ok', value: null };
			const { overwrite, path: chosen } = outcome.value;
			if (!overwrite) return { kind: 'ok', value: chosen };
			const question = format(fileOverlayMessages.saveAsOverwrite, {
				name: filePathName(chosen, rules),
			});
			if (await confirmOverwrite(quickInput, chosen, question, signal)) {
				return { kind: 'ok', value: chosen };
			}
			if (signal.aborted) return { kind: 'ok', value: null };
			selection = [field.length, field.length];
		}
	} finally {
		picker.close();
	}
}
