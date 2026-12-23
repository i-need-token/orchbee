import { z } from 'zod';

import { FILE_GIT_REF } from '../file-tab-inputs';

/** The longest path the backend sends. */
const MAXIMUM_PATH_LENGTH = 4096;
/** Lowercasing, which makes a comparison key where case is ignored, can lengthen a path. */
const MAXIMUM_KEY_LENGTH = 2 * MAXIMUM_PATH_LENGTH;
/** A change's title names its files, or a repository, with a few words. */
const MAXIMUM_TITLE_LENGTH = MAXIMUM_PATH_LENGTH;
/** A search editor's boxes hold what one person typed or selected. */
const MAXIMUM_SEARCH_TEXT_LENGTH = 10_000;

const FilePathSchema = z.string().min(1).max(MAXIMUM_PATH_LENGTH);

/** A file by its path and its comparison key. */
const FileResourceSchema = z.strictObject({
	key: z.string().min(1).max(MAXIMUM_KEY_LENGTH),
	path: FilePathSchema,
});

const FileTitleSchema = z.string().min(1).max(MAXIMUM_TITLE_LENGTH);

const FileGitRefSchema = z.string().regex(FILE_GIT_REF);

const FileInputSchema = z.strictObject({
	kind: z.literal('file'),
	resource: FileResourceSchema,
});

const FileSideSchema = z.discriminatedUnion('kind', [
	FileInputSchema,
	z.strictObject({
		kind: z.literal('empty'),
		resource: FileResourceSchema,
	}),
	z.strictObject({
		kind: z.literal('git'),
		ref: FileGitRefSchema,
		repository: FilePathSchema,
		resource: FileResourceSchema,
	}),
	z.strictObject({
		entry: z.string().regex(/^[0-9a-f]{32}$/u),
		kind: z.literal('history'),
		resource: FileResourceSchema,
	}),
]);

const FileSearchTextSchema = z.string().max(MAXIMUM_SEARCH_TEXT_LENGTH);

const FileSearchSchema = z.strictObject({
	caseSensitive: z.boolean(),
	contextLines: z.number().int().min(0),
	excludes: FileSearchTextSchema,
	includes: FileSearchTextSchema,
	only: z.literal('open-editors').nullable().default(null),
	pattern: FileSearchTextSchema,
	regex: z.boolean(),
	showDetails: z.boolean(),
	useExcludeSettings: z.boolean(),
	wholeWord: z.boolean(),
});

/**
 * Each input a later run, or another window, shows again from what it names alone, as
 * `FileTabRestorableInput` admits them, without where a tab of it is placed.
 */
export const FILE_TAB_RESTORABLE_INPUT_SCHEMAS = [
	FileInputSchema,
	z.strictObject({
		kind: z.literal('change'),
		left: FileSideSchema.nullable(),
		right: FileSideSchema,
		title: FileTitleSchema,
	}),
	z.strictObject({
		commit: FileGitRefSchema,
		kind: z.literal('commit-diff'),
		parent: FileGitRefSchema.nullable(),
		repository: FilePathSchema,
		reveal: z.null(),
		title: FileTitleSchema,
	}),
	z.strictObject({
		kind: z.literal('git-graph'),
		repository: FilePathSchema,
		title: FileTitleSchema.optional(),
	}),
	z.strictObject({
		kind: z.literal('markdown-preview'),
		locked: z.boolean(),
		resource: FileResourceSchema,
	}),
	z.strictObject({
		group: z.enum(['index', 'merge', 'workingTree']),
		kind: z.literal('multi-diff'),
		repository: FilePathSchema,
		reveal: z.null(),
		title: FileTitleSchema,
	}),
	z.strictObject({
		kind: z.literal('search-editor'),
		number: z.number().int().min(1),
		search: FileSearchSchema,
	}),
	z.strictObject({
		kind: z.literal('search-file'),
		resource: FileResourceSchema,
	}),
	z.strictObject({
		commit: FileGitRefSchema,
		kind: z.literal('stash-diff'),
		parent: FileGitRefSchema,
		repository: FilePathSchema,
		reveal: z.null(),
		title: FileTitleSchema,
		untracked: FileGitRefSchema.nullable(),
	}),
] as const;
