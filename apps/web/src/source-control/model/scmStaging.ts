import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileError, FileWorkspaceSession } from '../../file-session';
import type {
	SourceControlNotifications,
	SourceControlQuestions,
} from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import type { ScmCurrentChange } from './scm-discard';
import { scmGitRun } from './scm-git-run';

interface ScmStagingOptions {
	readonly intl: IntlShape;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	/** The separator of the paths on the session's machine. */
	readonly separator: () => string;
	readonly session: FileWorkspaceSession;
}

interface ScmStaging {
	/**
	 * Stages changes as VS Code's Git does. Before it changes anything it asks, in the command's
	 * order, about files whose merge conflicts are not resolved and what to do with each file one of
	 * the two branches deleted; Cancel ends it there.
	 */
	stage(
		changes: readonly ScmCurrentChange[],
		order: 'conflicts-first' | 'deletions-first',
		context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
	): Promise<ActionResult<void>>;
}

/** What VS Code's Git takes a line for that a conflict left in a file. */
const MARKER = /^<{7}\s|^={7}$|^>{7}\s/u;
const LINE_BREAK = /\r\n|\r|\n/u;

/** A file past this size is taken to hold conflicts rather than read for their markers. */
const READ_LIMIT = 50 * 1024 * 1024;

function isDeletion({ resource: { status } }: ScmCurrentChange): boolean {
	return status === 'deleted-by-them' || status === 'deleted-by-us';
}

/** Staging the changes of one session's files. */
export function scmStaging(options: ScmStagingOptions): ScmStaging {
	const { intl, questions, separator, session } = options;
	const { paths: runPaths, settle } = scmGitRun(options);
	const cancel = intl.formatMessage(sourceControlMessages.conflictCancel);
	const nameOf = ({ resource: { path } }: ScmCurrentChange): string =>
		path.slice(path.lastIndexOf(separator()) + 1);

	const holdsMarkers = async (path: string, signal: AbortSignal): Promise<boolean> => {
		const read = await session.content.read(
			{ forceText: true, limit: READ_LIMIT, mode: 'text', path },
			signal,
		);
		// A file that cannot be read may hold markers, unless it is gone.
		if (read.kind === 'error') return read.error.code !== 'not-found';
		const { value } = read;
		return value.kind === 'text' && value.text.split(LINE_BREAK).some((line) => MARKER.test(line));
	};
	const isUnresolved = async (
		{ resource }: ScmCurrentChange,
		signal: AbortSignal,
	): Promise<boolean> => {
		switch (resource.status) {
			case 'added-by-them':
			case 'added-by-us':
			case 'both-deleted':
				return true;
			case 'both-added':
			case 'both-modified':
				return holdsMarkers(resource.path, signal);
			default:
				return false;
		}
	};

	/** Whether the person stages files that still hold conflicts; true for none. */
	const confirm = async (
		unresolved: readonly ScmCurrentChange[],
		signal: AbortSignal,
	): Promise<boolean> => {
		const [first] = unresolved;
		if (first === undefined) return true;
		const answer = await questions.ask(
			{
				answers: [intl.formatMessage(sourceControlMessages.conflictYes)],
				cancel,
				detail: '',
				message: intl.formatMessage(sourceControlMessages.conflictStage, {
					count: unresolved.length,
					name: nameOf(first),
				}),
			},
			signal,
		);
		return answer === 0;
	};

	/** What the person does with a file one branch deleted; null for Cancel. */
	const askDeletion = async (
		change: ScmCurrentChange,
		signal: AbortSignal,
	): Promise<'delete' | 'keep' | null> => {
		const byThem = change.resource.status === 'deleted-by-them';
		const answer = await questions.ask(
			{
				answers: [
					intl.formatMessage(
						byThem
							? sourceControlMessages.conflictKeepOurs
							: sourceControlMessages.conflictKeepTheirs,
					),
					intl.formatMessage(sourceControlMessages.conflictDeleteFile),
				],
				cancel,
				detail: intl.formatMessage(sourceControlMessages.conflictWhat),
				message: intl.formatMessage(
					byThem
						? sourceControlMessages.conflictDeletedByThem
						: sourceControlMessages.conflictDeletedByUs,
					{ name: nameOf(change) },
				),
			},
			signal,
		);
		if (answer === null) return null;
		return answer === 0 ? 'keep' : 'delete';
	};

	/** Deletes a file one branch deleted, as VS Code's `git rm` does: permanently. */
	const remove = async (path: string, signal: AbortSignal): Promise<FileError | null> => {
		const deleted = await session.mutations.delete(
			{ capture: false, mode: 'permanent', paths: [path], requestId: gitRequestId() },
			signal,
		);
		const error =
			deleted.kind === 'error' ? deleted.error : (deleted.value.items[0]?.error ?? null);
		return error === null || error.code === 'not-found' ? null : error;
	};

	return {
		stage: async (changes, order, context) => {
			const { signal } = context;
			let committed = false;
			const commit = (): void => {
				committed = true;
				context.markCommitted();
			};
			const cancelled = (): ActionResult<void> => ({
				kind: committed ? 'completed' : 'cancelled',
			});
			const marked = await Promise.all(changes.map((change) => isUnresolved(change, signal)));
			const unresolved = changes.filter((_change, index) => marked[index] === true);
			if (order === 'conflicts-first' && !(await confirm(unresolved, signal))) return cancelled();
			for (const change of changes.filter(isDeletion)) {
				const answer = await askDeletion(change, signal);
				if (answer === null) return cancelled();
				commit();
				const failed = answer === 'delete' ? await remove(change.resource.path, signal) : null;
				const error = failed ?? (await runPaths('stage', [change], signal));
				if (error !== null) return settle(error);
			}
			if (order === 'deletions-first' && !(await confirm(unresolved, signal))) return cancelled();
			if (signal.aborted) return cancelled();
			commit();
			const rest = changes.filter((change) => !isDeletion(change));
			return settle(await runPaths('stage', rest, signal));
		},
	};
}
