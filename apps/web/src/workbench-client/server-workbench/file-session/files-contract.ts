/**
 * The web Client's binding of the File Bar operations `schemas/files` states, for the operations
 * its file sessions send: listing, stat, grants, reads, saves, Source Control and the Events
 * streams, and the follow of an Agent's record the conversation view reads. It
 * frames requests only once they meet the contract, so a request that would break it fails here
 * instead of on the Server, and it reads replies and notices under the contract's JSON rules and the
 * Client's compatibility rules: an error code it does not know reads as `failed`, an `unavailable`
 * reason it does not know is absent, and a notice it cannot read is absent.
 */
import { z } from 'zod';

import { isWellFormedText, readFilesJson } from './files-json';
import {
	type FilesChunk,
	decodeFilesRecord,
	encodeFilesPutRecord,
	encodeFilesRequestRecord,
} from '../../server-connection';

const MAXIMUM_PATH_BYTES = 4096;
const MAXIMUM_NAME_BYTES = 1024;
const MAXIMUM_DETAIL_BYTES = 4096;
const MAXIMUM_PROMPT_BYTES = 4096;
const MAXIMUM_MESSAGE_BYTES = 16_384;
const MAXIMUM_COMMIT_TEMPLATE_BYTES = 49_152;
const MAXIMUM_OUTPUT_BYTES = 131_072;
const MAXIMUM_U64 = 18_446_744_073_709_551_615n;
/** A search glob's and a Quick Open query's bound. */
const MAXIMUM_GLOB_BYTES = 4096;

/**
 * The error codes `schemas/files` names; `remote-disconnected` and `terminal-closed` are the
 * Client's own.
 */
const FILES_ERROR_CODES = [
	'busy',
	'cancelled',
	'content-newer',
	'denied',
	'disk-full',
	'exists',
	'failed',
	'git-failed',
	'invalid-name',
	'invalid-regex',
	'invalid-request',
	'is-directory',
	'link-target-outside',
	'not-directory',
	'not-found',
	'outside-scope',
	'permission-denied',
	'read-only',
	'stale-revision',
	'timeout',
	'too-large',
	'trash-failed',
	'trash-unavailable',
	'unavailable',
	'undo-expired',
	'unrepresentable-name',
	'unsafe-repository',
	'unsupported-location',
	'write-incomplete',
] as const;

/** The `unavailable` reasons this Client knows how to present. */
const FILES_UNAVAILABLE_REASONS = [
	'build-mismatch',
	'crashed-repeatedly',
	'restarting',
	'search-binary',
	'stuck-filesystem',
] as const;

/** A failed operation as the Client reads it. */
export interface FilesError {
	readonly code: (typeof FILES_ERROR_CODES)[number];
	/** Content Orchbee did not author, such as git's standard error, shown verbatim. */
	readonly detail?: string | undefined;
	/** VS Code's `GitErrorCodes` name in kebab-case, such as `repository-is-locked`. */
	readonly gitErrorCode?: string | undefined;
	/** The operating system's error number. */
	readonly osError?: number | undefined;
	/** Why the service is unavailable; only with `unavailable`. */
	readonly reason?: (typeof FILES_UNAVAILABLE_REASONS)[number] | undefined;
}

/** What a Result answered: the operation's value, or its failure. */
export type FilesReply<Value> =
	| { readonly error: FilesError; readonly kind: 'error' }
	| { readonly kind: 'ok'; readonly value: Value };

/** A request-mode operation: how its request is framed and its Result read. */
export interface FilesOperation<Request, Value> {
	/** The Result record it was answered with; null when the record cannot be read as one. */
	decode(record: Uint8Array): FilesReply<Value> | null;
	/** The request as an OBFB record; null when it breaks the contract's rules or bounds. */
	encode(request: Request): Uint8Array | null;
}

function utf8ByteLength(value: string): number {
	let bytes = 0;
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code < 0x80) bytes += 1;
		else if (code < 0x800) bytes += 2;
		else if (code >= 0xd800 && code <= 0xdbff) {
			// A pair is one 4-byte scalar; well-formed text pairs every high surrogate.
			bytes += 4;
			index += 1;
		} else bytes += 3;
	}
	return bytes;
}

/** Text without NUL and within a bound the binding counts in UTF-8 bytes, as the contract states. */
const textSchema = (maximumBytes: number, minimumLength: number) =>
	z
		.string()
		.min(minimumLength)
		.refine(
			(value) =>
				!value.includes('\u0000') &&
				isWellFormedText(value) &&
				utf8ByteLength(value) <= maximumBytes,
		);

const u64TextSchema = (pattern: RegExp) =>
	z
		.string()
		.regex(pattern)
		.refine((value) => BigInt(value) <= MAXIMUM_U64);

const identitySchema = z
	.string()
	.regex(/^[0-9a-f]{32}$/)
	.refine((value) => /[1-9a-f]/.test(value));
const pathSchema = textSchema(MAXIMUM_PATH_BYTES, 1);
const pathsSchema = z.array(pathSchema).min(1).max(256);
/** A path below a folder: names joined by `/`. */
const relativePathSchema = pathSchema.refine((path) =>
	path.split('/').every((name) => name !== '' && name !== '.' && name !== '..'),
);
const pageCursorSchema = z.string().regex(/^[0-9a-f]{32}$/);
const encodingSchema = z.string().regex(/^[a-z0-9]{1,24}$/);
const tokenSchema = z
	.string()
	.max(64)
	.regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const transferSchema = u64TextSchema(/^[1-9][0-9]{0,19}$/);
/** An import, export or picker session the Client chose, unique in the connection. */
const sessionSchema = transferSchema;
const counterSchema = u64TextSchema(/^(?:0|[1-9][0-9]{0,19})$/);
/** An optional flag, which an encoder omits when false. */
const flagSchema = z
	.boolean()
	.optional()
	.transform((flag) => (flag === true ? true : undefined));

/** A counter the Client counts with, which must stay within a safe integer. */
const countSchema = counterSchema.transform(Number).refine(Number.isSafeInteger);
const safeIntegerSchema = z.int().min(0);
const commitSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
/** A remote or branch name, which never starts with `-`, so git never reads it as an option. */
const gitNameSchema = textSchema(MAXIMUM_NAME_BYTES, 1).refine((name) => !name.startsWith('-'));

const errorSchema = z
	.strictObject({
		code: tokenSchema,
		detail: textSchema(MAXIMUM_DETAIL_BYTES, 0).optional(),
		gitErrorCode: tokenSchema.optional(),
		osError: z.int().optional(),
		reason: tokenSchema.optional(),
	})
	.refine(
		({ code, reason }) =>
			code !== 'remote-disconnected' && (code === 'unavailable') === (reason !== undefined),
	)
	.transform((wire): FilesError => {
		const code = z.enum(FILES_ERROR_CODES).safeParse(wire.code);
		const reason = z.enum(FILES_UNAVAILABLE_REASONS).safeParse(wire.reason);
		return {
			code: code.success ? code.data : 'failed',
			detail: wire.detail,
			gitErrorCode: wire.gitErrorCode,
			osError: wire.osError,
			reason: reason.success ? reason.data : undefined,
		};
	});
const errorReplySchema = z.strictObject({ error: errorSchema });
const emptyResultSchema = z.strictObject({}).transform(() => null);

const entrySchema = z
	.strictObject({
		ignored: z.boolean().optional(),
		mtimeMs: z.int(),
		name: textSchema(MAXIMUM_NAME_BYTES, 0),
		readonly: z.boolean(),
		size: z.int().min(0),
		symlink: z.boolean(),
		type: z.enum(['directory', 'file', 'unknown']),
		unrepresentable: z.boolean().optional(),
	})
	.transform((entry) => ({
		...entry,
		ignored: entry.ignored === true,
		unrepresentable: entry.unrepresentable === true,
	}));
const entriesSchema = z.array(entrySchema).max(2000);

const fsListResultSchema = z
	.strictObject({
		cursor: pageCursorSchema.optional(),
		descendants: z
			.array(z.strictObject({ entries: entriesSchema, path: pathSchema }))
			.min(1)
			.max(64)
			.optional(),
		entries: entriesSchema,
	})
	.transform(({ cursor, descendants, entries }) => ({
		cursor: cursor ?? null,
		descendants: descendants ?? [],
		entries,
	}));
const fsStatResultSchema = z
	.strictObject({
		items: z
			.array(
				z.union([
					z
						.strictObject({ entry: entrySchema, path: pathSchema })
						.transform((item) => ({ ...item, kind: 'entry' as const })),
					z
						.strictObject({ error: errorSchema, path: pathSchema })
						.transform((item) => ({ ...item, kind: 'error' as const })),
				]),
			)
			.min(1)
			.max(256),
	})
	.transform(({ items }) => items);
/** The item a creation or a rename left at its path. */
const entryResultSchema = z.strictObject({ entry: entrySchema }).transform(({ entry }) => entry);
/** The entry a grant admitted; none for a Save As destination that does not exist yet. */
const grantResultSchema = z
	.strictObject({ entry: entrySchema.optional() })
	.transform(({ entry }) => entry ?? null);
const readResultSchema = z.strictObject({
	binary: z.boolean(),
	bom: z.boolean(),
	encoding: encodingSchema.nullable(),
	mtimeMs: z.int(),
	size: z.int().min(0),
});
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const writePreconditionSchema = z.union([
	z.strictObject({ mtimeMs: z.int(), sha256: sha256Schema, size: safeIntegerSchema }),
	z.enum(['create', 'none']),
]);
const fsWriteResultSchema = z.strictObject({
	mtimeMs: z.int(),
	replaced: safeIntegerSchema,
	sha256: sha256Schema,
	size: safeIntegerSchema,
});
const fsGuessEncodingResultSchema = z
	.strictObject({ encoding: encodingSchema.nullable() })
	.transform(({ encoding }) => encoding);

const rootSchema = z.union([
	z.strictObject({ path: pathSchema, state: z.enum(['missing', 'present']) }),
	z.strictObject({ state: z.literal('none') }),
]);
const watchSchema = z.enum(['degraded', 'full', 'stopped']);
const fsSnapshotSchema = z.strictObject({
	caseSensitive: z.boolean(),
	os: z.enum(['linux', 'macos', 'windows']),
	root: rootSchema,
	separator: z.enum(['/', '\\']),
	watch: watchSchema,
});
const fsUpdateSchema = z.discriminatedUnion('kind', [
	z.strictObject({
		changes: z
			.array(
				z.strictObject({
					directory: z.boolean(),
					path: pathSchema,
					type: z.enum(['added', 'changed', 'deleted']),
				}),
			)
			.min(1)
			.max(500),
		kind: z.literal('changes'),
	}),
	z.strictObject({ kind: z.literal('rescan'), paths: z.array(pathSchema).min(1).max(500) }),
	z.strictObject({ kind: z.literal('root'), root: rootSchema }),
	z.strictObject({ kind: z.literal('watch'), watch: watchSchema }),
]);

/** The root facts an `fs.subscribe` stream starts and restarts with. */
export type FilesRootSnapshot = z.output<typeof fsSnapshotSchema>;
/** One change an `fs.subscribe` stream reports after its snapshot. */
export type FilesRootUpdate = z.output<typeof fsUpdateSchema>;

const statusLetterSchema = z.enum(['.', 'M', 'T', 'A', 'D', 'R', 'C', 'U', '?', '!']);
const statusEntrySchema = z
	.strictObject({
		original: pathSchema.optional(),
		path: pathSchema,
		submodule: z.boolean(),
		x: statusLetterSchema,
		y: statusLetterSchema,
	})
	.transform(({ original, ...entry }) => ({ ...entry, original: original ?? null }));
const gitStatusPageResultSchema = z
	.strictObject({
		cursor: pageCursorSchema.optional(),
		entries: z.array(statusEntrySchema).max(2000),
	})
	.transform(({ cursor, entries }) => ({ cursor: cursor ?? null, entries }));

const scmRepositorySchema = z
	.strictObject({
		busy: z
			.enum([
				'clean',
				'commit',
				'discard',
				'fetch',
				'pull',
				'push',
				'stage',
				'stage-content',
				'sync',
				'unstage',
			])
			.optional(),
		commonDirectory: pathSchema.optional(),
		counts: z.strictObject({
			index: safeIntegerSchema,
			merge: safeIntegerSchema,
			untracked: safeIntegerSchema,
			workingTree: safeIntegerSchema,
		}),
		head: z.strictObject({
			branch: textSchema(MAXIMUM_NAME_BYTES, 1).optional(),
			commit: commitSchema.optional(),
			detached: z.boolean(),
			unborn: z.boolean(),
		}),
		kind: z.enum(['file', 'nested', 'parent', 'root']),
		operation: z.enum(['cherry-pick', 'merge', 'none', 'rebase', 'revert']),
		repository: pathSchema,
		revision: countSchema,
		stale: z.boolean(),
		submodules: z
			.strictObject({ count: safeIntegerSchema, paths: z.array(pathSchema).max(256) })
			.optional(),
		truncated: z.boolean(),
		upstream: z
			.strictObject({
				ahead: safeIntegerSchema,
				behind: safeIntegerSchema,
				commit: commitSchema.optional(),
				name: textSchema(MAXIMUM_NAME_BYTES, 1),
			})
			.transform(({ commit, ...upstream }) => ({ ...upstream, commit: commit ?? null }))
			.optional(),
		warm: z.boolean(),
	})
	.transform(({ busy, commonDirectory, head, submodules, upstream, ...repository }) => ({
		...repository,
		busy: busy ?? null,
		commonDirectory: commonDirectory ?? null,
		head: {
			branch: head.branch ?? null,
			commit: head.commit ?? null,
			detached: head.detached,
			unborn: head.unborn,
		},
		submodules: submodules ?? null,
		upstream: upstream ?? null,
	}));
const scmSummarySchema = z.strictObject({
	candidates: z.array(pathSchema).max(256),
	git: z
		.strictObject({
			state: z.enum(['missing', 'ok', 'too-old']),
			version: textSchema(64, 1).optional(),
		})
		.transform(({ state, version }) => ({ state, version: version ?? null })),
	repositories: z.array(scmRepositorySchema).max(256),
	repositoriesTruncated: z.boolean(),
	unsafe: z.array(pathSchema).max(256),
});

const promptSchema = z
	.strictObject({
		id: identitySchema,
		kind: z.enum(['editor', 'host-key', 'passphrase', 'password', 'username']),
		path: pathSchema.optional(),
		repository: pathSchema,
		text: textSchema(MAXIMUM_PROMPT_BYTES, 0),
	})
	.transform(({ path, ...prompt }) => ({ ...prompt, path: path ?? null }));
const relaySnapshotSchema = z
	.strictObject({ prompts: z.array(promptSchema).max(16) })
	.transform(({ prompts }) => prompts);
const relayUpdateSchema = z.union([
	z.strictObject({ kind: z.literal('prompt'), prompt: promptSchema }),
	z.strictObject({ id: identitySchema, kind: z.literal('closed') }),
]);

const gitRefsResultSchema = z
	.strictObject({
		cursor: pageCursorSchema.optional(),
		refs: z
			.array(
				z
					.strictObject({
						commit: commitSchema,
						details: z
							.strictObject({
								authorName: textSchema(MAXIMUM_NAME_BYTES, 0),
								commitTimeMs: z.int(),
								subject: textSchema(MAXIMUM_NAME_BYTES, 0),
							})
							.optional(),
						name: textSchema(MAXIMUM_NAME_BYTES, 1),
						tracking: z
							.strictObject({ ahead: safeIntegerSchema, behind: safeIntegerSchema })
							.optional(),
						type: z.enum(['head', 'remote-head', 'tag']),
						upstream: z.strictObject({ name: gitNameSchema, remote: gitNameSchema }).optional(),
					})
					.transform(({ details, tracking, upstream, ...ref }) => ({
						...ref,
						details: details ?? null,
						tracking: tracking ?? null,
						upstream: upstream === undefined ? null : `${upstream.remote}/${upstream.name}`,
					})),
			)
			.max(2000),
		remotes: z
			.array(
				z
					.strictObject({
						fetchUrl: textSchema(MAXIMUM_PATH_BYTES, 1).optional(),
						name: gitNameSchema,
						pushUrl: textSchema(MAXIMUM_PATH_BYTES, 1).optional(),
					})
					.transform(({ fetchUrl, name, pushUrl }) => ({
						fetchUrl: fetchUrl ?? null,
						name,
						pushUrl: pushUrl ?? null,
					})),
			)
			.max(256),
	})
	.transform(({ cursor, refs, remotes }) => ({ cursor: cursor ?? null, refs, remotes }));
const gitRemoteTagsResultSchema = z
	.strictObject({
		cursor: pageCursorSchema.optional(),
		tags: z
			.array(z.strictObject({ commit: commitSchema, name: textSchema(MAXIMUM_NAME_BYTES, 1) }))
			.max(2000),
	})
	.transform(({ cursor, tags }) => ({ cursor: cursor ?? null, tags }));
/** A commit message's bound, past which the backend cuts it. */
const MAXIMUM_LOG_MESSAGE_BYTES = 65_536;
const logPatternSchema = textSchema(MAXIMUM_NAME_BYTES, 1);
const gitLogResultSchema = z
	.strictObject({
		commits: z
			.array(
				z
					.strictObject({
						authorEmail: textSchema(MAXIMUM_NAME_BYTES, 0),
						authorName: textSchema(MAXIMUM_NAME_BYTES, 0),
						authorTimeMs: z.int(),
						commit: commitSchema,
						commitTimeMs: z.int(),
						message: textSchema(MAXIMUM_LOG_MESSAGE_BYTES, 0),
						messageCut: z.boolean().optional(),
						parents: z.array(commitSchema).max(256),
						path: pathSchema.optional(),
						refs: z.array(textSchema(MAXIMUM_NAME_BYTES, 1)).max(256),
						statistics: z
							.strictObject({
								deletions: safeIntegerSchema,
								files: safeIntegerSchema,
								insertions: safeIntegerSchema,
							})
							.optional(),
					})
					.transform(({ path, statistics, ...commit }) => ({
						...commit,
						path: path ?? null,
						statistics: statistics ?? null,
					})),
			)
			.max(1000),
		cursor: pageCursorSchema.optional(),
	})
	.transform(({ commits, cursor }) => ({ commits, cursor: cursor ?? null }));
const gitMergeBaseResultSchema = z
	.strictObject({ commit: commitSchema.optional() })
	.transform(({ commit }) => commit ?? null);
const gitChangesResultSchema = z
	.strictObject({
		changes: z
			.array(
				z
					.strictObject({
						deletions: safeIntegerSchema.optional(),
						insertions: safeIntegerSchema.optional(),
						original: pathSchema.optional(),
						path: pathSchema,
						type: z.enum(['added', 'deleted', 'modified', 'renamed']),
					})
					.transform(({ original, path, type }) => ({ original: original ?? null, path, type })),
			)
			.max(2000),
		cursor: pageCursorSchema.optional(),
	})
	.transform(({ changes, cursor }) => ({ changes, cursor: cursor ?? null }));
const gitBlameResultSchema = z
	.strictObject({
		commits: z
			.array(
				z.strictObject({
					authorEmail: textSchema(MAXIMUM_NAME_BYTES, 0),
					authorName: textSchema(MAXIMUM_NAME_BYTES, 0),
					authorTimeMs: z.int(),
					commit: commitSchema,
					summary: textSchema(MAXIMUM_LOG_MESSAGE_BYTES, 0),
				}),
			)
			.max(10_000),
		cursor: pageCursorSchema.optional(),
		ranges: z
			.array(
				z.strictObject({ commit: commitSchema, end: safeIntegerSchema, start: safeIntegerSchema }),
			)
			.max(10_000),
	})
	.transform(({ commits, cursor, ranges }) => ({ commits, cursor: cursor ?? null, ranges }));
const historyEntrySchema = z
	.strictObject({
		id: identitySchema,
		label: textSchema(MAXIMUM_NAME_BYTES, 1).optional(),
		size: safeIntegerSchema,
		source: z.enum(['move', 'rename', 'restore', 'save']),
		timestamp: z.int(),
	})
	.transform(({ label, ...entry }) => ({ ...entry, label: label ?? null }));
const historyListResultSchema = z
	.strictObject({ entries: z.array(historyEntrySchema).max(50) })
	.transform(({ entries }) => entries);
const historyFilesResultSchema = z.strictObject({
	more: z.boolean(),
	paths: z.array(pathSchema).max(512),
});
const historyLocateResultSchema = z
	.strictObject({ path: pathSchema })
	.transform(({ path }) => path);
const gitStashesResultSchema = z
	.strictObject({
		cursor: pageCursorSchema.optional(),
		stashes: z
			.array(
				z
					.strictObject({
						authorTimeMs: z.int(),
						branch: textSchema(MAXIMUM_NAME_BYTES, 0),
						commit: commitSchema,
						commitTimeMs: z.int(),
						description: textSchema(MAXIMUM_LOG_MESSAGE_BYTES, 0),
						index: safeIntegerSchema,
						parents: z.array(commitSchema).max(256),
						wip: z.boolean().optional(),
					})
					.transform(({ branch, commit, commitTimeMs, description, index, parents, wip }) => ({
						branch,
						commit,
						commitTimeMs,
						// VS Code's description of a stash that Git described itself.
						description: wip === true ? `WIP (${description})` : description,
						index,
						parents,
					})),
			)
			.max(1000),
	})
	.transform(({ cursor, stashes }) => ({ cursor: cursor ?? null, stashes }));
const gitUserConfigResultSchema = z
	.strictObject({
		email: textSchema(MAXIMUM_NAME_BYTES, 0).optional(),
		name: textSchema(MAXIMUM_NAME_BYTES, 0).optional(),
	})
	.transform(({ email, name }) => ({ email: email ?? null, name: name ?? null }));
const gitCommitTemplateResultSchema = z.strictObject({
	message: textSchema(MAXIMUM_COMMIT_TEMPLATE_BYTES, 0),
	template: textSchema(MAXIMUM_COMMIT_TEMPLATE_BYTES, 0),
});
const gitOutputResultSchema = z.strictObject({
	cursor: counterSchema,
	dropped: countSchema,
	text: textSchema(MAXIMUM_OUTPUT_BYTES, 0),
});

/** What a mutation of several paths did to each: nothing to report, or why it failed there. */
const pathItemsSchema = z
	.array(
		z
			.strictObject({ error: errorSchema.optional(), path: pathSchema })
			.transform(({ error, path }) => ({ error: error ?? null, path })),
	)
	.min(1)
	.max(256);
const doneSchema = emptyResultSchema.transform(() => ({ kind: 'done' as const }));
/** Where each source of a move or copy went, why it failed, or both after a partial move. */
const fsTransferResultSchema = z
	.strictObject({
		items: z
			.array(
				z
					.strictObject({
						error: errorSchema.optional(),
						path: pathSchema.optional(),
						source: pathSchema,
					})
					.refine(({ error, path }) => error !== undefined || path !== undefined)
					.transform(({ error, path, source }) => ({
						error: error ?? null,
						path: path ?? null,
						source,
					})),
			)
			.min(1)
			.max(256),
	})
	.transform(({ items }) => items);
/** How each folder an import declared ended: where it stands below the target folder, or why not. */
const fsImportResultSchema = z
	.strictObject({
		items: z
			.array(
				z.union([
					z
						.strictObject({ index: safeIntegerSchema, path: relativePathSchema })
						.transform((item) => ({ ...item, kind: 'ok' as const })),
					z
						.strictObject({ error: errorSchema, index: safeIntegerSchema })
						.transform((item) => ({ ...item, kind: 'error' as const })),
				]),
			)
			.max(1000),
	})
	.transform(({ items }) => items);
const fsImportFileResultSchema = z
	.strictObject({ path: relativePathSchema })
	.transform(({ path }) => path);
const fsDeleteResultSchema = z
	.strictObject({ items: pathItemsSchema, stash: identitySchema.optional() })
	.transform(({ items, stash }) => ({ items, stash: stash ?? null }));
const fsRestoreResultSchema = z
	.strictObject({ items: pathItemsSchema })
	.transform(({ items }) => items);
const gitCleanResultSchema = z
	.strictObject({ items: pathItemsSchema })
	.transform(({ items }) => ({ items, kind: 'cleaned' as const }));
const gitCommitResultSchema = z
	.strictObject({ commit: commitSchema })
	.transform(({ commit }) => ({ commit, kind: 'committed' as const }));
const gitInitResultSchema = z
	.strictObject({ repository: pathSchema })
	.transform(({ repository }) => ({ kind: 'initialized' as const, repository }));
/** A mutation's recorded Result, as `request.outcome` repeats it. */
const mutationReplySchema = z.union([
	errorReplySchema.transform(({ error }) => ({ error, kind: 'error' as const })),
	z
		.union([doneSchema, gitCleanResultSchema, gitCommitResultSchema, gitInitResultSchema])
		.transform((value) => ({ kind: 'ok' as const, value })),
]);
const requestOutcomeResultSchema = z.union([
	z.strictObject({ result: mutationReplySchema, state: z.literal('completed') }),
	z.strictObject({ state: z.enum(['running', 'unknown']) }),
]);

const gitPathsRequestSchema = <Op extends 'git.discard' | 'git.stage' | 'git.unstage'>(op: Op) =>
	z.strictObject({
		op: z.literal(op),
		paths: pathsSchema,
		repository: pathSchema,
		requestId: identitySchema,
		workspaceId: identitySchema,
	});
const gitNamedRequestSchema = <
	Op extends 'git.branch-rename' | 'git.remote-remove' | 'git.tag-delete',
>(
	op: Op,
) =>
	z.strictObject({
		name: gitNameSchema,
		op: z.literal(op),
		repository: pathSchema,
		requestId: identitySchema,
		workspaceId: identitySchema,
	});
const gitRemoteRefRequestSchema = <Op extends 'git.branch-delete-remote' | 'git.tag-delete-remote'>(
	op: Op,
) =>
	z.strictObject({
		name: gitNameSchema,
		op: z.literal(op),
		remote: gitNameSchema,
		repository: pathSchema,
		requestId: identitySchema,
		workspaceId: identitySchema,
	});
const gitRevisionRequestSchema = <Op extends 'git.cherry-pick' | 'git.merge' | 'git.rebase'>(
	op: Op,
) =>
	z.strictObject({
		op: z.literal(op),
		repository: pathSchema,
		requestId: identitySchema,
		revision: gitNameSchema,
		workspaceId: identitySchema,
	});
const gitStashApplyRequestSchema = <Op extends 'git.stash-apply' | 'git.stash-pop'>(op: Op) =>
	z.strictObject({
		commit: commitSchema,
		index: safeIntegerSchema,
		op: z.literal(op),
		repository: pathSchema,
		requestId: identitySchema,
		staged: flagSchema,
		workspaceId: identitySchema,
	});
const gitPathRequestSchema = <Op extends 'git.init' | 'git.mark-safe'>(op: Op) =>
	z.strictObject({
		op: z.literal(op),
		path: pathSchema,
		requestId: identitySchema,
		workspaceId: identitySchema,
	});
/** A false member that only names the other form of a request, which an encoder omits. */
const otherFormSchema = z
	.literal(false)
	.optional()
	.transform(() => undefined);
const commitFields = {
	all: z.enum(['all', 'none', 'tracked']),
	allowEmpty: flagSchema,
	amend: z.boolean(),
	noVerify: z.boolean(),
	op: z.literal('git.commit'),
	repository: pathSchema,
	requestId: identitySchema,
	signoff: z.boolean(),
	workspaceId: identitySchema,
};
const fetchFields = {
	background: z.boolean(),
	op: z.literal('git.fetch'),
	prune: z.boolean(),
	repository: pathSchema,
	requestId: identitySchema,
	workspaceId: identitySchema,
};
const historyMutationFields = <Op extends 'history.delete' | 'history.rename' | 'history.restore'>(
	op: Op,
) => ({ op: z.literal(op), requestId: identitySchema, workspaceId: identitySchema });
const answerFields = {
	op: z.literal('relay.answer'),
	prompt: identitySchema,
	workspaceId: identitySchema,
};

const searchGlobSchema = textSchema(MAXIMUM_GLOB_BYTES, 1);
/** The globs a search or a file list takes, each relative to every folder searched. */
const searchGlobsSchema = z.array(searchGlobSchema).max(256).optional();
/** A text search's or a file list's identity, chosen by the Client and unique in the connection. */
const searchIdentitySchema = transferSchema;
const matchRangesSchema = z.array(z.tuple([safeIntegerSchema, safeIntegerSchema]));
const foundFileSchema = z
	.strictObject({
		descriptionMatches: matchRangesSchema.optional(),
		labelMatches: matchRangesSchema.optional(),
		path: pathSchema,
		score: safeIntegerSchema,
	})
	.transform(({ descriptionMatches, labelMatches, path, score }) => ({
		descriptionMatches: descriptionMatches ?? [],
		labelMatches: labelMatches ?? [],
		path,
		score,
	}));
const findFilesResultSchema = z.strictObject({
	limitHit: z.boolean(),
	results: z.array(foundFileSchema).max(512),
	truncated: z.boolean(),
});
const findNamesResultSchema = z.strictObject({
	limitHit: z.boolean(),
	paths: z.array(pathSchema).max(512),
	truncated: z.boolean(),
});
/** A text search's pattern bound, which the binding counts in UTF-8 bytes. */
const MAXIMUM_PATTERN_BYTES = 16_384;
const searchFolderSchema = z.strictObject({ includes: searchGlobsSchema, path: pathSchema });
const searchSpanSchema = z.tuple([
	safeIntegerSchema,
	safeIntegerSchema,
	safeIntegerSchema,
	safeIntegerSchema,
]);
const searchMatchSchema = z.strictObject({
	preview: z.string(),
	ranges: z
		.array(z.strictObject({ preview: searchSpanSchema, source: searchSpanSchema }))
		.min(1)
		.max(20_000),
});
const searchFileSchema = z
	.strictObject({
		context: z.array(z.strictObject({ line: safeIntegerSchema, text: z.string() })).optional(),
		matches: z.array(searchMatchSchema).optional(),
		path: pathSchema,
	})
	.transform(({ context, matches, path }) => ({
		context: context ?? [],
		matches: matches ?? [],
		path,
	}));
const searchNextResultSchema = z
	.strictObject({
		done: z.boolean(),
		files: z.array(searchFileSchema),
		limitHit: z.boolean(),
		omittedLongLines: safeIntegerSchema,
		symlinkLoops: z.array(pathSchema).optional(),
	})
	.transform(({ symlinkLoops, ...batch }) => ({ ...batch, symlinkLoops: symlinkLoops ?? [] }));

const pathsRequestSchema = <Op extends 'fs.release' | 'fs.ungrant'>(op: Op) =>
	z.strictObject({ op: z.literal(op), paths: pathsSchema, workspaceId: identitySchema });
const conflictSchema = z.enum(['fail', 'increment', 'merge', 'replace']);
const transferRequestSchema = <Op extends 'fs.copy' | 'fs.move'>(op: Op) =>
	z.strictObject({
		conflict: conflictSchema,
		op: z.literal(op),
		requestId: identitySchema,
		sources: pathsSchema,
		targetDirectory: pathSchema,
		workspaceId: identitySchema,
	});
const importItemSchema = z.discriminatedUnion('type', [
	z.strictObject({
		conflict: conflictSchema,
		path: relativePathSchema,
		type: z.literal('directory'),
	}),
	z.strictObject({
		conflict: conflictSchema,
		path: relativePathSchema,
		size: safeIntegerSchema,
		type: z.literal('file'),
	}),
]);
const importItemsSchema = z.array(importItemSchema).min(1).max(1000);
const exportEntryMembers = {
	index: safeIntegerSchema,
	path: relativePathSchema,
	type: z.enum(['directory', 'file']),
};
const exportEntrySchema = z.union([
	z
		.strictObject({ ...exportEntryMembers, mtimeMs: z.int(), size: safeIntegerSchema })
		.transform(({ path, type }) => ({ path, skipped: false, type })),
	z
		.strictObject({ ...exportEntryMembers, skipped: z.literal(true) })
		.transform(({ path, type }) => ({ path, skipped: true, type })),
]);
const fsExportEntriesResultSchema = z.strictObject({
	cursor: pageCursorSchema.optional(),
	entries: z.array(exportEntrySchema).max(2000),
});
const repositoryRequestSchema = <
	Op extends 'git.refresh' | 'repository.close' | 'repository.consent',
>(
	op: Op,
) => z.strictObject({ op: z.literal(op), repository: pathSchema, workspaceId: identitySchema });

const utf8Encoder = new TextEncoder();

function encodeRequest<Schema extends z.ZodType>(
	schema: Schema,
	request: z.input<Schema>,
): Uint8Array | null {
	const parsed = schema.safeParse(request);
	if (!parsed.success) return null;
	// Absent members, including false flags, are left out; integers are written without a fraction.
	return encodeFilesRequestRecord(utf8Encoder.encode(JSON.stringify(parsed.data)));
}

/** Reads a Result's JSON: its failure, or the value `result` reads, which null never admits. */
function decodeResult<Value>(
	record: Uint8Array,
	result: z.ZodType<Value> | null,
): FilesReply<Value> | null {
	const decoded = decodeFilesRecord(record, 'result-frame');
	if (decoded?.kind !== 'result') return null;
	const read = readFilesJson(decoded.body);
	if (read.kind === 'malformed') return null;
	const failure = errorReplySchema.safeParse(read.value);
	if (failure.success) return { error: failure.data.error, kind: 'error' };
	if (result === null) return null;
	const parsed = result.safeParse(read.value);
	return parsed.success ? { kind: 'ok', value: parsed.data } : null;
}

function requestOperation<RequestSchema extends z.ZodType, Value>(
	request: RequestSchema,
	result: z.ZodType<Value>,
): FilesOperation<z.input<RequestSchema>, Value> {
	return {
		decode: (record) => decodeResult(record, result),
		encode: (value) => encodeRequest(request, value),
	};
}

/** The request-mode operations whose Result carries JSON, by their wire names. */
export const FILES_OPERATIONS = {
	'client.focus': requestOperation(
		z.strictObject({
			focused: z.boolean(),
			op: z.literal('client.focus'),
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'fs.clipboard': requestOperation(
		z.strictObject({
			cut: flagSchema,
			op: z.literal('fs.clipboard'),
			paths: z.array(pathSchema).max(256),
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'fs.copy': requestOperation(transferRequestSchema('fs.copy'), fsTransferResultSchema),
	'fs.create': requestOperation(
		z.strictObject({
			op: z.literal('fs.create'),
			path: pathSchema,
			requestId: identitySchema,
			type: z.enum(['directory', 'file']),
			workspaceId: identitySchema,
		}),
		entryResultSchema,
	),
	'fs.delete': requestOperation(
		z.strictObject({
			capture: flagSchema,
			mode: z.enum(['permanent', 'trash']),
			op: z.literal('fs.delete'),
			paths: pathsSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		fsDeleteResultSchema,
	),
	'fs.export-begin': requestOperation(
		z.strictObject({
			export: sessionSchema,
			op: z.literal('fs.export-begin'),
			paths: pathsSchema,
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'fs.export-entries': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			export: sessionSchema,
			op: z.literal('fs.export-entries'),
			workspaceId: identitySchema,
		}),
		fsExportEntriesResultSchema,
	),
	'fs.grant': requestOperation(
		z.strictObject({
			op: z.literal('fs.grant'),
			path: pathSchema,
			source: z.enum([
				'diff',
				'os-open',
				'quick-open',
				'restored',
				'save-as',
				'terminal-link',
				'tree',
			]),
			workspaceId: identitySchema,
		}),
		grantResultSchema,
	),
	'fs.guess-encoding': requestOperation(
		z.strictObject({
			op: z.literal('fs.guess-encoding'),
			path: pathSchema,
			workspaceId: identitySchema,
		}),
		fsGuessEncodingResultSchema,
	),
	'fs.import-begin': requestOperation(
		z.strictObject({
			import: sessionSchema,
			items: importItemsSchema,
			op: z.literal('fs.import-begin'),
			requestId: identitySchema,
			targetDirectory: pathSchema,
			workspaceId: identitySchema,
		}),
		fsImportResultSchema,
	),
	'fs.import-end': requestOperation(
		z.strictObject({
			import: sessionSchema,
			op: z.literal('fs.import-end'),
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	/** The file's content follows as the Puts of `transfer`, the last committing. */
	'fs.import-file': requestOperation(
		z.strictObject({
			import: sessionSchema,
			index: safeIntegerSchema,
			op: z.literal('fs.import-file'),
			transfer: transferSchema,
			workspaceId: identitySchema,
		}),
		fsImportFileResultSchema,
	),
	'fs.import-items': requestOperation(
		z.strictObject({
			import: sessionSchema,
			items: importItemsSchema,
			op: z.literal('fs.import-items'),
			workspaceId: identitySchema,
		}),
		fsImportResultSchema,
	),
	'fs.list': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			ignoreRoot: pathSchema.optional(),
			op: z.literal('fs.list'),
			path: pathSchema,
			singleChild: flagSchema,
			workspaceId: identitySchema,
		}),
		fsListResultSchema,
	),
	'fs.move': requestOperation(transferRequestSchema('fs.move'), fsTransferResultSchema),
	'fs.read': requestOperation(
		z.strictObject({
			encoding: encodingSchema.optional(),
			forceText: flagSchema,
			history: identitySchema.optional(),
			limit: z.int().min(0),
			mode: z.enum(['bytes', 'text']),
			op: z.literal('fs.read'),
			path: pathSchema,
			transfer: transferSchema,
			workspaceId: identitySchema,
		}),
		readResultSchema,
	),
	'fs.release': requestOperation(pathsRequestSchema('fs.release'), emptyResultSchema),
	'fs.rename': requestOperation(
		z.strictObject({
			from: pathSchema,
			op: z.literal('fs.rename'),
			requestId: identitySchema,
			to: pathSchema,
			workspaceId: identitySchema,
		}),
		entryResultSchema,
	),
	'fs.restore': requestOperation(
		z.strictObject({
			op: z.literal('fs.restore'),
			requestId: identitySchema,
			stash: identitySchema,
			workspaceId: identitySchema,
		}),
		fsRestoreResultSchema,
	),
	'fs.rewatch': requestOperation(
		z.strictObject({ op: z.literal('fs.rewatch'), workspaceId: identitySchema }),
		emptyResultSchema,
	),
	'fs.stat': requestOperation(
		z
			.strictObject({
				op: z.literal('fs.stat'),
				paths: pathsSchema,
				// The one path the person typed in Quick Open, or up to three places a terminal file
				// link may name; either may lie outside the scope.
				source: z.enum(['quick-open', 'terminal-link']).optional(),
				workspaceId: identitySchema,
			})
			.refine(
				({ paths, source }) =>
					source === undefined || paths.length <= (source === 'quick-open' ? 1 : 3),
			),
		fsStatResultSchema,
	),
	'fs.ungrant': requestOperation(pathsRequestSchema('fs.ungrant'), emptyResultSchema),
	/** The new content follows as the Puts of `transfer`, `size` bytes of UTF-8, the last committing. */
	'fs.write': requestOperation(
		z.strictObject({
			bom: flagSchema,
			encoding: encodingSchema,
			history: z.enum(['restore', 'save']).optional(),
			op: z.literal('fs.write'),
			path: pathSchema,
			precondition: writePreconditionSchema,
			requestId: identitySchema,
			size: safeIntegerSchema,
			transfer: transferSchema,
			unlock: flagSchema,
			workspaceId: identitySchema,
		}),
		fsWriteResultSchema,
	),
	'git.blame': requestOperation(
		z.strictObject({
			commit: commitSchema.optional(),
			cursor: pageCursorSchema.optional(),
			ignoreWhitespace: flagSchema,
			op: z.literal('git.blame'),
			path: pathSchema,
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		gitBlameResultSchema,
	),
	'git.changes': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			from: commitSchema.optional(),
			op: z.literal('git.changes'),
			repository: pathSchema,
			to: commitSchema,
			workspaceId: identitySchema,
		}),
		gitChangesResultSchema,
	),
	'git.abort': requestOperation(
		z.strictObject({
			op: z.literal('git.abort'),
			operation: z.enum(['cherry-pick', 'merge', 'rebase']),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.branch-create': requestOperation(
		z.strictObject({
			checkout: flagSchema,
			name: gitNameSchema,
			op: z.literal('git.branch-create'),
			repository: pathSchema,
			requestId: identitySchema,
			start: gitNameSchema.optional(),
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.branch-delete': requestOperation(
		z.strictObject({
			force: flagSchema,
			name: gitNameSchema,
			op: z.literal('git.branch-delete'),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.branch-delete-remote': requestOperation(
		gitRemoteRefRequestSchema('git.branch-delete-remote'),
		doneSchema,
	),
	'git.branch-rename': requestOperation(gitNamedRequestSchema('git.branch-rename'), doneSchema),
	'git.check-ignore': requestOperation(
		z.strictObject({
			op: z.literal('git.check-ignore'),
			paths: z.array(pathSchema).min(1).max(1000),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		z.strictObject({ ignored: z.array(pathSchema).max(1000) }).transform(({ ignored }) => ignored),
	),
	'git.check-rebased': requestOperation(
		z.strictObject({
			op: z.literal('git.check-rebased'),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		z.strictObject({ rebased: z.boolean() }).transform(({ rebased }) => rebased),
	),
	'git.checkout': requestOperation(
		z.strictObject({
			detached: flagSchema,
			op: z.literal('git.checkout'),
			repository: pathSchema,
			requestId: identitySchema,
			revision: gitNameSchema,
			track: flagSchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.cherry-pick': requestOperation(gitRevisionRequestSchema('git.cherry-pick'), doneSchema),
	'git.clean': requestOperation(
		z.strictObject({
			mode: z.enum(['permanent', 'trash']),
			op: z.literal('git.clean'),
			paths: pathsSchema,
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		gitCleanResultSchema,
	),
	'git.commit': requestOperation(
		z.union([
			z.strictObject({
				...commitFields,
				editor: otherFormSchema,
				message: textSchema(MAXIMUM_MESSAGE_BYTES, 0),
			}),
			z.strictObject({ ...commitFields, editor: z.literal(true) }),
		]),
		gitCommitResultSchema,
	),
	'git.commit-template': requestOperation(
		z.strictObject({
			op: z.literal('git.commit-template'),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		gitCommitTemplateResultSchema,
	),
	'git.discard': requestOperation(gitPathsRequestSchema('git.discard'), doneSchema),
	'git.fetch': requestOperation(
		z.union([
			z.strictObject({ ...fetchFields, all: otherFormSchema, remote: gitNameSchema }),
			z.strictObject({ ...fetchFields, all: flagSchema }),
		]),
		doneSchema,
	),
	'git.init': requestOperation(gitPathRequestSchema('git.init'), gitInitResultSchema),
	'git.log': requestOperation(
		z.strictObject({
			all: flagSchema,
			author: logPatternSchema.optional(),
			cursor: pageCursorSchema.optional(),
			follow: flagSchema,
			grep: logPatternSchema.optional(),
			limit: z.int().min(1).max(1000),
			op: z.literal('git.log'),
			path: pathSchema.optional(),
			repository: pathSchema,
			revisions: z.array(gitNameSchema).min(1).max(256).optional(),
			statistics: flagSchema,
			workspaceId: identitySchema,
		}),
		gitLogResultSchema,
	),
	'git.mark-safe': requestOperation(gitPathRequestSchema('git.mark-safe'), doneSchema),
	'git.merge': requestOperation(gitRevisionRequestSchema('git.merge'), doneSchema),
	'git.merge-base': requestOperation(
		z.strictObject({
			first: gitNameSchema,
			op: z.literal('git.merge-base'),
			repository: pathSchema,
			second: gitNameSchema,
			workspaceId: identitySchema,
		}),
		gitMergeBaseResultSchema,
	),
	'git.output': requestOperation(
		z.strictObject({
			cursor: counterSchema.optional(),
			op: z.literal('git.output'),
			workspaceId: identitySchema,
		}),
		gitOutputResultSchema,
	),
	'git.pull': requestOperation(
		z.strictObject({
			from: z.strictObject({ branch: gitNameSchema, remote: gitNameSchema }).optional(),
			op: z.literal('git.pull'),
			rebase: z.boolean(),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.push': requestOperation(
		z.strictObject({
			branch: gitNameSchema.optional(),
			force: z.enum(['force', 'lease', 'none']),
			op: z.literal('git.push'),
			remote: gitNameSchema.optional(),
			repository: pathSchema,
			requestId: identitySchema,
			setUpstream: z.boolean(),
			tags: z.boolean(),
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.rebase': requestOperation(gitRevisionRequestSchema('git.rebase'), doneSchema),
	'git.refresh': requestOperation(repositoryRequestSchema('git.refresh'), emptyResultSchema),
	'git.refs': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			details: flagSchema,
			op: z.literal('git.refs'),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		gitRefsResultSchema,
	),
	'git.remote-add': requestOperation(
		z.strictObject({
			name: gitNameSchema,
			op: z.literal('git.remote-add'),
			repository: pathSchema,
			requestId: identitySchema,
			url: gitNameSchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.remote-remove': requestOperation(gitNamedRequestSchema('git.remote-remove'), doneSchema),
	'git.remote-tags': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			op: z.literal('git.remote-tags'),
			remote: gitNameSchema,
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		gitRemoteTagsResultSchema,
	),
	'git.show': requestOperation(
		z.strictObject({
			encoding: encodingSchema.optional(),
			limit: z.int().min(0),
			mode: z.enum(['bytes', 'text']),
			op: z.literal('git.show'),
			path: pathSchema,
			ref: z
				.string()
				.regex(
					/^(?:HEAD|index|base|ours|theirs|submodule-index|submodule-worktree|[0-9a-f]{40}|[0-9a-f]{64})$/,
				),
			repository: pathSchema,
			transfer: transferSchema,
			workspaceId: identitySchema,
		}),
		readResultSchema,
	),
	'git.stage': requestOperation(gitPathsRequestSchema('git.stage'), doneSchema),
	'git.stage-content': requestOperation(
		z.strictObject({
			bom: flagSchema,
			encoding: encodingSchema.optional(),
			op: z.literal('git.stage-content'),
			path: pathSchema,
			repository: pathSchema,
			requestId: identitySchema,
			size: safeIntegerSchema,
			transfer: transferSchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.stash-apply': requestOperation(gitStashApplyRequestSchema('git.stash-apply'), doneSchema),
	'git.stash-clear': requestOperation(
		z.strictObject({
			op: z.literal('git.stash-clear'),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.stash-drop': requestOperation(
		z.strictObject({
			commit: commitSchema,
			index: safeIntegerSchema,
			op: z.literal('git.stash-drop'),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.stash-pop': requestOperation(gitStashApplyRequestSchema('git.stash-pop'), doneSchema),
	'git.stash-push': requestOperation(
		z.strictObject({
			message: textSchema(MAXIMUM_MESSAGE_BYTES, 1).optional(),
			op: z.literal('git.stash-push'),
			repository: pathSchema,
			requestId: identitySchema,
			staged: flagSchema,
			untracked: flagSchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.stashes': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			op: z.literal('git.stashes'),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		gitStashesResultSchema,
	),
	'git.status-page': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			op: z.literal('git.status-page'),
			repository: pathSchema,
			revision: counterSchema,
			workspaceId: identitySchema,
		}),
		gitStatusPageResultSchema,
	),
	'git.sync': requestOperation(
		z.strictObject({
			op: z.literal('git.sync'),
			rebase: z.boolean(),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.tag-create': requestOperation(
		z.strictObject({
			message: textSchema(MAXIMUM_MESSAGE_BYTES, 1).optional(),
			name: gitNameSchema,
			op: z.literal('git.tag-create'),
			repository: pathSchema,
			requestId: identitySchema,
			target: gitNameSchema.optional(),
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.tag-delete': requestOperation(gitNamedRequestSchema('git.tag-delete'), doneSchema),
	'git.tag-delete-remote': requestOperation(
		gitRemoteRefRequestSchema('git.tag-delete-remote'),
		doneSchema,
	),
	'git.undo-commit': requestOperation(
		z.strictObject({
			commit: commitSchema,
			op: z.literal('git.undo-commit'),
			repository: pathSchema,
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		doneSchema,
	),
	'git.unstage': requestOperation(gitPathsRequestSchema('git.unstage'), doneSchema),
	'git.user-config': requestOperation(
		z.strictObject({
			op: z.literal('git.user-config'),
			repository: pathSchema,
			workspaceId: identitySchema,
		}),
		gitUserConfigResultSchema,
	),
	'history.delete': requestOperation(
		z.union([
			z.strictObject({
				...historyMutationFields('history.delete'),
				all: otherFormSchema,
				entries: z.array(identitySchema).min(1).max(50),
				path: pathSchema,
			}),
			z.strictObject({ ...historyMutationFields('history.delete'), all: z.literal(true) }),
		]),
		emptyResultSchema,
	),
	'history.files': requestOperation(
		z.strictObject({
			after: pathSchema.optional(),
			op: z.literal('history.files'),
			workspaceId: identitySchema,
		}),
		historyFilesResultSchema,
	),
	'history.list': requestOperation(
		z.strictObject({
			op: z.literal('history.list'),
			path: pathSchema,
			workspaceId: identitySchema,
		}),
		historyListResultSchema,
	),
	'history.locate': requestOperation(
		z.strictObject({
			entry: identitySchema,
			op: z.literal('history.locate'),
			path: pathSchema,
			workspaceId: identitySchema,
		}),
		historyLocateResultSchema,
	),
	'history.rename': requestOperation(
		z.strictObject({
			...historyMutationFields('history.rename'),
			entry: identitySchema,
			label: textSchema(MAXIMUM_NAME_BYTES, 1),
			path: pathSchema,
		}),
		emptyResultSchema,
	),
	'history.restore': requestOperation(
		z.strictObject({
			...historyMutationFields('history.restore'),
			entry: identitySchema,
			path: pathSchema,
		}),
		emptyResultSchema,
	),
	'picker.close': requestOperation(
		z.strictObject({
			op: z.literal('picker.close'),
			picker: sessionSchema,
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'picker.list': requestOperation(
		z.strictObject({
			cursor: pageCursorSchema.optional(),
			op: z.literal('picker.list'),
			path: pathSchema,
			picker: sessionSchema,
			workspaceId: identitySchema,
		}),
		z
			.strictObject({ cursor: pageCursorSchema.optional(), entries: entriesSchema })
			.transform(({ cursor, entries }) => ({ cursor: cursor ?? null, entries })),
	),
	'picker.open': requestOperation(
		z.strictObject({
			op: z.literal('picker.open'),
			picker: sessionSchema,
			workspaceId: identitySchema,
		}),
		z.strictObject({ home: pathSchema, roots: z.array(pathSchema).min(1).max(26) }),
	),
	'relay.answer': requestOperation(
		z.union([
			z.strictObject({
				...answerFields,
				cancelled: otherFormSchema,
				value: textSchema(MAXIMUM_PROMPT_BYTES, 0),
			}),
			z.strictObject({ ...answerFields, cancelled: flagSchema }),
		]),
		emptyResultSchema,
	),
	'repository.close': requestOperation(
		repositoryRequestSchema('repository.close'),
		emptyResultSchema,
	),
	'repository.consent': requestOperation(
		repositoryRequestSchema('repository.consent'),
		emptyResultSchema,
	),
	'request.outcome': requestOperation(
		z.strictObject({
			op: z.literal('request.outcome'),
			requestId: identitySchema,
			workspaceId: identitySchema,
		}),
		requestOutcomeResultSchema,
	),
	'search.close-cache': requestOperation(
		z.strictObject({
			cache: searchIdentitySchema,
			op: z.literal('search.close-cache'),
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'search.find-files': requestOperation(
		z.strictObject({
			cache: searchIdentitySchema,
			excludes: searchGlobsSchema,
			folders: z.array(pathSchema).min(1).max(64),
			followSymlinks: z.boolean(),
			includes: searchGlobsSchema,
			maxResults: z.int().min(1).max(512),
			op: z.literal('search.find-files'),
			query: textSchema(MAXIMUM_GLOB_BYTES, 0),
			useIgnoreFiles: z.boolean(),
			useParentIgnoreFiles: z.boolean(),
			workspaceId: identitySchema,
		}),
		findFilesResultSchema,
	),
	'search.find-names': requestOperation(
		z.strictObject({
			cache: searchIdentitySchema,
			excludes: searchGlobsSchema,
			folders: z.array(pathSchema).min(1).max(64),
			followSymlinks: z.boolean(),
			glob: searchGlobSchema,
			includes: searchGlobsSchema,
			maxResults: z.int().min(1).max(512),
			op: z.literal('search.find-names'),
			skip: safeIntegerSchema.optional(),
			type: z.enum(['directory', 'file']),
			useIgnoreFiles: z.boolean(),
			useParentIgnoreFiles: z.boolean(),
			workspaceId: identitySchema,
		}),
		findNamesResultSchema,
	),
	'search.next': requestOperation(
		z.strictObject({
			op: z.literal('search.next'),
			search: searchIdentitySchema,
			workspaceId: identitySchema,
		}),
		searchNextResultSchema,
	),
	'search.text': requestOperation(
		z.strictObject({
			caseSensitive: z.boolean(),
			context: z.int().min(1).max(100).optional(),
			encoding: encodingSchema.optional(),
			excludes: searchGlobsSchema,
			folders: z.array(searchFolderSchema).min(1).max(64),
			followSymlinks: z.boolean(),
			includes: searchGlobsSchema,
			maxResults: z.int().min(1).max(20_000),
			multiline: z.boolean(),
			op: z.literal('search.text'),
			pattern: textSchema(MAXIMUM_PATTERN_BYTES, 1),
			preview: z.strictObject({
				charsPerLine: z.int().min(1).max(10_000),
				matchLines: z.int().min(1).max(100),
			}),
			regex: z.boolean(),
			search: searchIdentitySchema,
			useIgnoreFiles: z.boolean(),
			useParentIgnoreFiles: z.boolean(),
			wholeWord: z.boolean(),
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
	'transfer.close': requestOperation(
		z.strictObject({
			op: z.literal('transfer.close'),
			transfer: transferSchema,
			workspaceId: identitySchema,
		}),
		emptyResultSchema,
	),
} as const;

/** Whether the contract admits an item of an import, whose request it would otherwise refuse whole. */
export function admitsFilesImportItem(item: z.input<typeof importItemSchema>): boolean {
	return importItemSchema.safeParse(item).success;
}

const fsReadChunkRequestSchema = z.strictObject({
	length: z.int().min(16_384).max(131_072),
	offset: counterSchema,
	op: z.literal('fs.read-chunk'),
	transfer: transferSchema,
	workspaceId: identitySchema,
});

/** `fs.read-chunk`, which a Chunk answers and a Result answers only to fail. */
export const FILES_READ_CHUNK = {
	/** The chunk or failure; null when the record is neither. */
	decode(
		record: Uint8Array,
	):
		| { readonly chunk: FilesChunk; readonly kind: 'chunk' }
		| { readonly error: FilesError; readonly kind: 'error' }
		| null {
		const decoded = decodeFilesRecord(record, 'result-frame');
		if (decoded?.kind === 'chunk') return decoded;
		const failure = decodeResult(record, null);
		return failure?.kind === 'error' ? failure : null;
	},
	encode(request: z.input<typeof fsReadChunkRequestSchema>): Uint8Array | null {
		return encodeRequest(fsReadChunkRequestSchema, request);
	},
};

/** A Put, one piece of an upload behind its opening request, which a Result answers. */
export const FILES_PUT = {
	decode: (record: Uint8Array): FilesReply<null> | null => decodeResult(record, emptyResultSchema),
	encode: encodeFilesPutRecord,
};

/** An Events stream, which a Result answers only to fail. */
interface FilesEventsStream<Request, Snapshot, Update> {
	/** The failure a Result reported; null when the record reports none. */
	decodeFailure(record: Uint8Array): FilesError | null;
	/** A Snapshot or Update frame's notice; null for a notice this Client cannot read. */
	decodeNotice(
		kind: 'snapshot' | 'update',
		record: Uint8Array,
	):
		| { readonly kind: 'snapshot'; readonly snapshot: Snapshot }
		| { readonly kind: 'update'; readonly update: Update }
		| null;
	encode(request: Request): Uint8Array | null;
}

function eventsStream<RequestSchema extends z.ZodType, Snapshot, Update>(
	request: RequestSchema,
	snapshot: z.ZodType<Snapshot>,
	update: z.ZodType<Update>,
): FilesEventsStream<z.input<RequestSchema>, Snapshot, Update> {
	return {
		decodeFailure(record) {
			const failure = decodeResult(record, null);
			return failure?.kind === 'error' ? failure.error : null;
		},
		decodeNotice(kind, record) {
			const decoded = decodeFilesRecord(record, 'notice-frame');
			if (decoded?.kind !== 'notice') return null;
			const read = readFilesJson(decoded.body);
			if (read.kind === 'malformed') return null;
			if (kind === 'snapshot') {
				const parsed = snapshot.safeParse(read.value);
				return parsed.success ? { kind, snapshot: parsed.data } : null;
			}
			const parsed = update.safeParse(read.value);
			return parsed.success ? { kind, update: parsed.data } : null;
		},
		encode: (value) => encodeRequest(request, value),
	};
}

const subscribeRequestSchema = <Op extends 'fs.subscribe' | 'relay.subscribe' | 'scm.subscribe'>(
	op: Op,
) => z.strictObject({ op: z.literal(op), workspaceId: identitySchema });

/** `fs.subscribe`: the root's facts, then its changes. */
export const FILES_ROOT_STREAM = eventsStream(
	subscribeRequestSchema('fs.subscribe'),
	fsSnapshotSchema,
	fsUpdateSchema,
);

/** `scm.subscribe`: the whole Source Control summary, again on every change. */
export const FILES_SCM_STREAM = eventsStream(
	subscribeRequestSchema('scm.subscribe'),
	scmSummarySchema,
	scmSummarySchema,
);

/** `relay.subscribe`: the prompts open for this connection, then each prompt and its closing. */
export const FILES_RELAY_STREAM = eventsStream(
	subscribeRequestSchema('relay.subscribe'),
	relaySnapshotSchema,
	relayUpdateSchema,
);

const followStateSchema = z.strictObject({
	epoch: safeIntegerSchema,
	mtimeMs: z.int(),
	size: safeIntegerSchema,
});

/**
 * What `fs.follow` reports of the file it follows: its size, and how many files its path held since
 * the follow started, which grows when the file shrank or another took its place.
 */
export type FilesFollowState = z.output<typeof followStateSchema>;

/** `fs.follow`: the record of an Agent conversation the connection shows, then each change of it. */
export const FILES_FOLLOW_STREAM = eventsStream(
	z.strictObject({ op: z.literal('fs.follow'), path: pathSchema, workspaceId: identitySchema }),
	followStateSchema,
	followStateSchema,
);
