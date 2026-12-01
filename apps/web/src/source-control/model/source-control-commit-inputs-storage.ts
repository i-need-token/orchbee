import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	type FileRecordStorage,
} from '../../file-session';
import { SCM_COMMIT_HISTORY_CAPACITY } from '../constants/scm-commit-history';

const SOURCE_CONTROL_COMMIT_INPUTS_STORAGE_KEY = 'orchbee:source-control:commit-inputs:v1';
/** The Workspaces the record keeps, most recently changed first, and the repositories of each. */
const MAXIMUM_STORED_WORKSPACES = 50;
const MAXIMUM_STORED_REPOSITORIES = 50;
/** The longest message a commit takes. */
const MAXIMUM_MESSAGE_LENGTH = 16_384;
/** What all messages take together; past it, those of the least recently changed repositories go. */
const MAXIMUM_STORED_LENGTH = 512 * 1024;

const StoredRepositorySchema = z.strictObject({
	/** The input's history, oldest first, whose last entry is the draft. */
	messages: z.array(z.string().max(MAXIMUM_MESSAGE_LENGTH)).min(1).max(SCM_COMMIT_HISTORY_CAPACITY),
	repository: z.string().min(1),
});

const StoredCommitInputsSchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				repositories: z.array(StoredRepositorySchema).max(MAXIMUM_STORED_REPOSITORIES),
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredCommitInputsSchema>['workspaces'][number];

/** One repository's commit input as it is kept: its history, oldest first, the draft last. */
export interface ScmStoredCommitInput {
	readonly messages: readonly string[];
	readonly repository: string;
}

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(SOURCE_CONTROL_COMMIT_INPUTS_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredCommitInputsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

/** Keeps the draft's place whatever its length, and of the messages before it those that fit. */
function storedMessages(messages: readonly string[]): string[] {
	const draft = messages.at(-1) ?? '';
	return [
		...messages.slice(0, -1).filter((message) => message.length <= MAXIMUM_MESSAGE_LENGTH),
		draft.length <= MAXIMUM_MESSAGE_LENGTH ? draft : '',
	].slice(-SCM_COMMIT_HISTORY_CAPACITY);
}

/** Whether the input holds nothing to keep, as VS Code's that was never used. */
function isUnused(messages: readonly string[]): boolean {
	return messages.length === 1 && messages[0] === '';
}

/** Drops what is past the bound: the older messages of the repositories changed least recently. */
function bounded(workspaces: readonly StoredWorkspace[]): StoredWorkspace[] {
	let left = MAXIMUM_STORED_LENGTH;
	return workspaces.slice(0, MAXIMUM_STORED_WORKSPACES).flatMap((workspace) => {
		const repositories = workspace.repositories
			.slice(0, MAXIMUM_STORED_REPOSITORIES)
			.flatMap(({ messages, repository }) => {
				let first = messages.length;
				while (first > 0 && left >= (messages[first - 1]?.length ?? 0)) {
					first -= 1;
					left -= messages[first]?.length ?? 0;
				}
				const kept = messages.slice(first);
				return kept.length === 0 ? [] : [{ messages: kept, repository }];
			});
		return repositories.length === 0 ? [] : [{ ...workspace, repositories }];
	});
}

/** A repository's kept messages, oldest first, the draft last; null when none are kept. */
export function readSourceControlCommitInput(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	repository: string,
): readonly string[] | null {
	if (storage === undefined) return null;
	const workspace = readStored(storage).find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return workspace?.repositories.find((entry) => entry.repository === repository)?.messages ?? null;
}

/** Keeps the messages of a Workspace's repositories, its other repositories' staying as they are. */
export function writeSourceControlCommitInputs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	inputs: readonly ScmStoredCommitInput[],
): void {
	if (storage === undefined) return;
	const stored = readStored(storage);
	const known = stored.find((entry) => isFileRecordOf(storage, workspaceId, entry));
	const changed = new Set(inputs.map(({ repository }) => repository));
	const repositories = [
		...inputs
			.map(({ messages, repository }) => ({ messages: storedMessages(messages), repository }))
			.filter(({ messages }) => !isUnused(messages)),
		...(known?.repositories.filter(({ repository }) => !changed.has(repository)) ?? []),
	];
	const result = StoredCommitInputsSchema.safeParse({
		workspaces: bounded([
			{ ...fileRecordWorkspace(storage, workspaceId), repositories },
			...stored.filter((entry) => entry !== known),
		]),
	});
	if (!result.success) return;
	try {
		storage.setItem(SOURCE_CONTROL_COMMIT_INPUTS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort: the run keeps the messages as well.
	}
}
