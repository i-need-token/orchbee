import { terminalSettingsMessages, type MessageDescriptor } from '@orchbee/i18n';
import {
	sameDirectorySpelling,
	WorkbenchDirectoryPathSchema,
	worktreePathPatternRefusal,
	WorktreeReferenceSchema,
	type WorktreeRepositorySettings,
} from '@orchbee/workbench-client-protocol';

const MAXIMUM_FOLDER_BYTES = 4096;
const MAXIMUM_COMMANDS = 64;
/** Bound of the commands as the Server joins them into one line. */
const MAXIMUM_SETUP_BYTES = 4096;
const CONTROL = /\p{Cc}/u;
const UNDER_HOME = /^~(?:$|[/\\])/u;
const utf8 = new TextEncoder();
const byteLength = (text: string): number => utf8.encode(text).length;

/** What the editor's fields hold; a blank Base or Location leaves the value to every repository's. */
export interface WorktreeRepositoryDraft {
	readonly base: string;
	/** Each command keeps its key while the person edits, adds and removes others. */
	readonly commands: readonly { readonly key: number; readonly line: string }[];
	readonly folder: string;
	readonly location: string;
}

/** A repository as the file's list takes it; the folder its root names is the Server's to resolve. */
type WorktreeRepositoryEntry = Omit<WorktreeRepositorySettings, 'directory'>;

export type WorktreeRepositoryField = 'base' | 'commands' | 'folder' | 'location';

type WorktreeRepositoryRefusals = Partial<Record<WorktreeRepositoryField, MessageDescriptor>>;

/** The draft that shows `repository`, or a blank one for a repository to add. */
export function worktreeRepositoryDraft(
	repository: WorktreeRepositorySettings | null,
): WorktreeRepositoryDraft {
	return {
		base: repository?.base ?? '',
		commands: (repository?.afterCreate ?? []).map((line, key) => ({ key, line })),
		folder: repository?.root ?? '',
		location: repository?.path ?? '',
	};
}

/**
 * The entry `draft` makes beside `others`, the list's other repositories, or why each field that
 * stops it does. Blank commands are left out. The Server still refuses a folder it cannot resolve,
 * or one that names a listed repository in a spelling only it can compare.
 */
export function parseWorktreeRepositoryDraft(
	draft: WorktreeRepositoryDraft,
	others: readonly WorktreeRepositorySettings[],
):
	| { readonly kind: 'refused'; readonly refusals: WorktreeRepositoryRefusals }
	| { readonly entry: WorktreeRepositoryEntry; readonly kind: 'entry' } {
	const root = draft.folder.trim();
	const base = draft.base.trim();
	const path = draft.location.trim();
	const afterCreate = draft.commands.map(({ line }) => line).filter((line) => line.trim() !== '');
	const reference = WorktreeReferenceSchema.safeParse(base);
	const refusals: WorktreeRepositoryRefusals = {};
	if (root === '')
		refusals.folder = terminalSettingsMessages.pageWorktreeRepositoriesFolderRequired;
	else if (
		byteLength(root) > MAXIMUM_FOLDER_BYTES ||
		CONTROL.test(root) ||
		// A relative folder would name one below the settings file's own, never this repository's.
		!(UNDER_HOME.test(root) || WorkbenchDirectoryPathSchema.safeParse(root).success)
	)
		refusals.folder = terminalSettingsMessages.pageWorktreeRepositoriesFolderInvalid;
	else if (
		others.some(
			(other) =>
				sameDirectorySpelling(other.root, root) || sameDirectorySpelling(other.directory, root),
		)
	)
		refusals.folder = terminalSettingsMessages.pageWorktreeRepositoriesFolderDuplicate;
	if (base !== '' && !reference.success)
		refusals.base = terminalSettingsMessages.pageWorktreeBaseInvalid;
	// The preview under the field says which rule of a location it breaks.
	if (path !== '' && worktreePathPatternRefusal(path) !== null)
		refusals.location = terminalSettingsMessages.pageWorktreePathInvalid;
	if (
		afterCreate.length > MAXIMUM_COMMANDS ||
		byteLength(afterCreate.join(' && ')) > MAXIMUM_SETUP_BYTES
	)
		refusals.commands = terminalSettingsMessages.pageWorktreeRepositoriesCommandsTooLong;
	if (Object.keys(refusals).length > 0) return { kind: 'refused', refusals };
	return {
		entry: {
			afterCreate,
			root,
			...(reference.success ? { base: reference.data } : {}),
			...(path === '' ? {} : { path }),
		},
		kind: 'entry',
	};
}
