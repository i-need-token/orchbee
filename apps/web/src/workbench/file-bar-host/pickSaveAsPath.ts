import { fileOverlayMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
	readFilePathRules,
	type FileEntry,
	type FilePathRules,
	type FileResult,
	type FileWorkspaceSession,
} from '../../file-session';
import type {
	WorkbenchQuickInputSessions,
	WorkbenchQuickPickAcceptance,
	WorkbenchQuickPickRequest,
} from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { listPickerFolder } from './listPickerFolder';
import {
	saveAsFieldPath,
	saveAsNameSelection,
	saveAsVerdict,
	type SaveAsEntryState,
} from './save-as-paths';

/** What a Save As picker says, in the Client's locale. */
interface SaveAsPickerText {
	readonly format: (descriptor: MessageDescriptor, values: { readonly name: string }) => string;
	readonly formatLabel: (descriptor: MessageDescriptor) => string;
}

interface SaveAsPickerOptions {
	/** Whether the picker opens without the names that start with a dot. */
	readonly dotFilesHidden: boolean;
	/** Keeps the choice to leave those names out, or to list them, for the next picker. */
	readonly onDotFilesHidden: (hidden: boolean) => void;
	/** The file the picker opens at. */
	readonly path: string;
	readonly quickInput: WorkbenchQuickInputSessions;
	readonly session: FileWorkspaceSession;
	readonly text: SaveAsPickerText;
}

/** A row's folder or file, or the file chosen to save as. */
interface SaveAsChoice {
	/** What the person agrees to before the file is saved there: its replacement, or its folder. */
	readonly asks: 'create-folder' | 'overwrite' | null;
	/** A folder to go into, as `..` and each folder's row are. */
	readonly folder: boolean;
	/** What its row shows: its name, or `..` for the folder above. */
	readonly name: string;
	readonly path: string;
}

/** A folder's rows, and its entries by key. */
interface SaveAsFolder {
	readonly entries: ReadonlyMap<string, FileEntry>;
	readonly rows: readonly SaveAsChoice[];
}

type Kept = Extract<WorkbenchQuickPickAcceptance<SaveAsChoice>, { readonly kind: 'kept' }>;

type SaveAsPickRequest = WorkbenchQuickPickRequest<SaveAsChoice>;

type SaveAsRowsUpdate = Parameters<Parameters<NonNullable<SaveAsPickRequest['provide']>>[1]>[0];

/** The field's button that leaves out the names that start with a dot, or lists them. */
const DOT_FILES_BUTTON = 'dot-files';

/** The folder a field's text lists, without the separator at its end unless it is a root. */
function folderPath(folder: string, rules: FilePathRules): string {
	const root = rules.os === 'windows' ? 3 : 1;
	return folder.length > root ? folder.slice(0, -1) : folder;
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
	const rows: SaveAsChoice[] = [];
	for (const entry of entries) {
		if (entry.unrepresentable) continue;
		const child = filePathChild(path, entry.name, rules);
		byKey.set(filePathKey(child, rules), entry);
		const folder = entry.type === 'directory';
		rows.push({ asks: folder ? null : 'overwrite', folder, name: entry.name, path: child });
	}
	rows.sort((left, right) => {
		if (left.folder !== right.folder) return left.folder ? -1 : 1;
		return left.name.localeCompare(right.name);
	});
	const parent = filePathParent(path, rules);
	if (parent !== null) rows.unshift({ asks: null, folder: true, name: '..', path: parent });
	return { entries: byKey, rows };
}

/** The name of the folder that holds a path, or the folder itself if it is a root. */
function folderName(path: string, rules: FilePathRules): string {
	const folder = filePathParent(path, rules) ?? path;
	const name = filePathName(folder, rules);
	return name === '' ? folder : name;
}

/** A name's extension, as VS Code's `extname` finds it: none for a name that starts with its only dot. */
function hasExtension(name: string): boolean {
	return name.lastIndexOf('.') > 0;
}

/**
 * The question before a Save As replaces a file or creates its folder, as VS Code's simple dialog asks
 * it: the path in the field with the question under it. Enter and OK agree; Escape, Cancel or typing
 * goes back to the picker, as VS Code's does.
 */
async function agrees(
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
			cancelButton: true,
			entries: [],
			ignoreFocusOut: true,
			okButton: true,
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
 * for the home directory. The first row a typed name starts is active if it is a folder, and the keys
 * that go through the rows put their names in the field. Enter, or OK, on a folder, `..` among them,
 * goes into it with the name to save as, and otherwise chooses the active file or the file the text
 * names, once VS Code's checks pass and the person agrees to replace a file there or to create its
 * folder. The field's button leaves out the names that start with a dot, or lists them again. The
 * picker has no type filters. Answers the path, null once the person gave up, or why the picker could
 * not open.
 */
export async function pickSaveAsPath(
	{ dotFilesHidden, onDotFilesHidden, path, quickInput, session, text }: SaveAsPickerOptions,
	signal: AbortSignal,
): Promise<FileResult<string | null>> {
	const rules = await readFilePathRules(session, signal);
	if (signal.aborted) return { error: { code: 'cancelled' }, kind: 'error' };
	if (rules === null) return { error: { code: 'failed' }, kind: 'error' };
	const opened = await session.pickers.open(signal);
	if (opened.kind === 'error') return opened;
	const picker = opened.value;
	const { format, formatLabel } = text;
	const keyOf = (folder: string): string => filePathKey(folder, rules);
	const folders = new Map<string, Promise<FileResult<SaveAsFolder>>>();
	const settled = new Set<string>();
	/** A folder's rows, listed once for the picker; a listing given up is listed again. */
	const folderOf = (folder: string): Promise<FileResult<SaveAsFolder>> => {
		const key = keyOf(folder);
		let listing = folders.get(key);
		if (listing === undefined) {
			listing = listPickerFolder(picker, folder, signal).then((found) => {
				if (found.kind === 'error' && found.error.code === 'cancelled') folders.delete(key);
				else settled.add(key);
				return found.kind === 'ok'
					? { kind: 'ok', value: folderRows(folder, found.value, rules) }
					: found;
			});
			folders.set(key, listing);
		}
		return listing;
	};

	let hidden = dotFilesHidden;
	/** What the field holds. */
	let field = path;
	/** The name Enter on a folder keeps, as VS Code's `trailing`: the file's, or a typed one. */
	let trailing = filePathName(path, rules);
	/** The folder whose rows show, which text that names none leaves; null before any do. */
	let listed: string | null = null;
	/** Whether the field's text is the one a pick opens with, which makes no row active. */
	let opening = true;
	let rows: readonly SaveAsChoice[] = [];
	/** Whether the rows of the field's text are still coming. */
	let coming = false;
	let show: (update: SaveAsRowsUpdate) => void = () => undefined;

	const shownRows = (): readonly SaveAsChoice[] =>
		hidden ? rows.filter(({ name }) => name === '..' || !name.startsWith('.')) : rows;
	const showRows = (state: Partial<SaveAsRowsUpdate>): void =>
		show({
			entries: shownRows().map((row) => ({
				icon: row.folder ? undefined : { kind: 'file', name: row.name, path: row.path },
				id: row.name,
				kind: 'item',
				label: row.name,
				value: row,
			})),
			fieldButtons: [
				{
					icon: hidden ? 'eye-closed' : 'eye',
					id: DOT_FILES_BUTTON,
					label: formatLabel(
						hidden
							? fileOverlayMessages.saveAsShowDotFiles
							: fileOverlayMessages.saveAsHideDotFiles,
					),
				},
			],
			...state,
		});
	/** Meanwhile no row is active, so that Enter takes the text, as VS Code's waits for its rows. */
	const showComing = (): void => showRows({ activeId: null, busy: true });
	/** The first row the name typed in the listed folder starts; none for text that names another. */
	const startedRow = (): SaveAsChoice | undefined => {
		const parsed = saveAsFieldPath(field, rules, picker.home);
		if (parsed === null || parsed.name === '' || listed === null) return undefined;
		if (keyOf(folderPath(parsed.folder, rules)) !== keyOf(listed)) return undefined;
		const start = parsed.name.toLowerCase();
		return shownRows().find((row) => row.name !== '..' && row.name.toLowerCase().startsWith(start));
	};
	const kept = (message: MessageDescriptor): Kept => ({
		kind: 'kept',
		validation: { message: formatLabel(message), severity: 'error' },
	});

	const provide: SaveAsPickRequest['provide'] = (value, showUpdate, providing) => {
		const opens = opening;
		opening = false;
		field = value;
		show = showUpdate;
		const parsed = saveAsFieldPath(value, rules, picker.home);
		// Text that names no path leaves the rows as they are, as VS Code's does.
		coming = parsed !== null;
		if (parsed === null) {
			showRows({ activeId: null });
			return;
		}
		const folder = folderPath(parsed.folder, rules);
		const listing = folderOf(folder);
		if (!settled.has(keyOf(folder))) showComing();
		void listing.then((found) => {
			if (providing.aborted) return;
			coming = false;
			if (found.kind === 'error') {
				const missing = parsed.name === '' && found.error.code !== 'cancelled';
				const message = formatLabel(fileOverlayMessages.saveAsPathNotFound);
				showRows({ activeId: null, validation: missing ? { message, severity: 'error' } : null });
				return;
			}
			// Text that goes to another folder at once makes no row active, as VS Code's does.
			const stays = listed !== null && keyOf(listed) === keyOf(folder);
			listed = folder;
			({ rows } = found.value);
			const started = stays && !opens ? startedRow() : undefined;
			if (started === undefined && hasExtension(parsed.name)) trailing = parsed.name;
			showRows({ activeId: started?.folder === true ? started.name : null, validation: null });
		});
	};

	const onAccept: SaveAsPickRequest['onAccept'] = async (active, value) => {
		if (active?.folder === true) {
			const next = filePathChild(active.path, trailing, rules);
			const cursor = next.length - trailing.length;
			return { kind: 'kept', selection: [cursor, cursor], text: next };
		}
		if (active !== null) {
			field = active.path;
			return { kind: 'accepted', value: active };
		}
		const parsed = saveAsFieldPath(value, rules, picker.home);
		if (parsed === null) return kept(fileOverlayMessages.saveAsInvalidPath);
		const folder = folderPath(parsed.folder, rules);
		const listing = await folderOf(folder);
		const { name } = parsed;
		if (name === '') {
			return kept(
				listing.kind === 'ok'
					? fileOverlayMessages.saveAsFolderExists
					: fileOverlayMessages.saveAsPathNotFound,
			);
		}
		const file = filePathChild(folder, name, rules);
		let parent: SaveAsEntryState = 'directory';
		let target: SaveAsEntryState = 'missing';
		if (listing.kind === 'ok') {
			const entry = listing.value.entries.get(keyOf(file));
			if (entry !== undefined) target = entry.type === 'directory' ? 'directory' : 'file';
		} else if (listing.error.code === 'not-found') {
			parent = 'missing';
		} else if (listing.error.code === 'not-directory') {
			parent = 'file';
		}
		// Any other failure to list the folder leaves the write to say why it fails.
		const verdict = saveAsVerdict(target, parent, name, rules.os);
		switch (verdict) {
			case 'folder-exists':
				return kept(fileOverlayMessages.saveAsFolderExists);
			case 'invalid-name':
				return kept(fileOverlayMessages.saveAsInvalidName);
			case 'parent-missing':
				return kept(fileOverlayMessages.saveAsPathMissing);
			case 'create-folder':
			case 'overwrite':
			case 'save': {
				const asks = verdict === 'save' ? null : verdict;
				return { kind: 'accepted', value: { asks, folder: false, name, path: file } };
			}
		}
	};

	const onActive: SaveAsPickRequest['onActive'] = (active) => {
		if (active === null || listed === null || coming) return null;
		const start = filePathChild(listed, '', rules);
		field = active.name === '..' ? start : `${start}${active.name}`;
		return { selection: [start.length, field.length], text: field, validation: null };
	};

	const onFieldButton = (): void => {
		hidden = !hidden;
		onDotFilesHidden(hidden);
		if (coming) {
			showComing();
			return;
		}
		const started = startedRow();
		showRows({ activeId: started?.folder === true ? started.name : null });
	};

	try {
		let selection = saveAsNameSelection(path, trailing);
		for (;;) {
			opening = true;
			const outcome = await quickInput.pick<SaveAsChoice>({
				entries: [],
				ignoreFocusOut: true,
				okButton: true,
				onAccept,
				onActive,
				onFieldButton,
				placeholder: formatLabel(fileOverlayMessages.saveAsPlaceholder),
				provide,
				signal,
				title: formatLabel(fileOverlayMessages.saveAsTitle),
				value: field,
				valueSelection: selection,
			});
			if (outcome.kind === 'cancelled') return { kind: 'ok', value: null };
			const { asks, name, path: chosen } = outcome.value;
			if (asks === null) return { kind: 'ok', value: chosen };
			const question =
				asks === 'overwrite'
					? format(fileOverlayMessages.saveAsOverwrite, { name })
					: format(fileOverlayMessages.saveAsCreateFolder, { name: folderName(chosen, rules) });
			if (await agrees(quickInput, chosen, question, signal)) {
				return { kind: 'ok', value: chosen };
			}
			if (signal.aborted) return { kind: 'ok', value: null };
			selection = [field.length, field.length];
		}
	} finally {
		picker.close();
	}
}
