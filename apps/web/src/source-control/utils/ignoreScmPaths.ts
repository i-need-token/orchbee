import type { ActionExecutionContext } from '@orchbee/actions';

import {
	filePathChild,
	filePathKey,
	type FilePathRules,
	type FileResult,
	type FileWorkspaceSession,
} from '../../file-session';
import { scmIgnoreLine } from '../model/scmIgnoreLine';
import type { SourceControlTextFiles } from '../types/source-control-ports';

interface IgnoredScmPaths {
	readonly paths: readonly string[];
	/** The repository that holds them. */
	readonly repository: string;
	readonly rules: FilePathRules;
	readonly session: FileWorkspaceSession;
	readonly textFiles: SourceControlTextFiles;
}

/**
 * Adds a line for each path to its repository's `.gitignore`, whose tab shows it. False where the tab
 * could not take or save the lines, which it tells itself.
 */
export async function ignoreScmPaths(
	context: Pick<ActionExecutionContext, 'signal' | 'source'>,
	{ paths, repository, rules, session, textFiles }: IgnoredScmPaths,
): Promise<FileResult<boolean>> {
	const path = filePathChild(repository, '.gitignore', rules);
	const result = await textFiles.appendLines(context, {
		lines: paths.map((each) => scmIgnoreLine(each, repository, rules)),
		resource: { key: filePathKey(path, rules), path },
		rules,
		terminal: session.terminal,
		workspaceId: session.workspaceId,
	});
	// VS Code's Git lists the repository's changes again after each of its operations.
	if (result.kind === 'ok' && result.value) void session.git.refresh(repository, context.signal);
	return result;
}
