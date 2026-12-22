import * as React from 'react';

import type { FileBarModule } from '../../file-bar';
import type { FileOverlayRenderBlame } from '../../file-overlay';
import type { WorkbenchFileBarView } from './useWorkbenchFileBar';
import type { WorkbenchFileBarHostOptions } from './workbench-file-bar-host-contract';
import type { WorkbenchTabRepository } from './WorkbenchTabRepository';

interface WorkbenchBlameOptions extends Pick<
	WorkbenchFileBarHostOptions,
	'actionRuntime' | 'openExternal'
> {
	readonly gitSession: WorkbenchFileBarView['gitSession'];
	readonly view: Pick<WorkbenchFileBarHostOptions['view'], 'actionScope' | 'reportActionOutcome'>;
}

type BlameProps = React.ComponentProps<FileBarModule['Blame']>;

interface RepositoryBlameProps extends Omit<BlameProps, 'session'> {
	readonly Blame: FileBarModule['Blame'];
	readonly repository: WorkbenchTabRepository;
}

/** The blame a session that shows the editor's repository reads; nothing while none does. */
function RepositoryBlame({
	actionRuntime,
	actionScope,
	Blame,
	editor,
	openExternal,
	reportActionOutcome,
	repository,
}: RepositoryBlameProps): React.ReactNode {
	const session = React.useSyncExternalStore(repository.subscribe, repository.session);
	return session === null ? null : (
		<Blame
			actionRuntime={actionRuntime}
			actionScope={actionScope}
			editor={editor}
			openExternal={openExternal}
			reportActionOutcome={reportActionOutcome}
			session={session}
		/>
	);
}

/**
 * Source Control's blame for the overlay's info row, from the File Bar's chunk, read in the repository
 * of the tab it is for; null until that chunk has loaded.
 */
export function useWorkbenchBlame({
	actionRuntime,
	gitSession,
	openExternal,
	view: { actionScope, reportActionOutcome },
}: WorkbenchBlameOptions): FileOverlayRenderBlame | null {
	const Blame = gitSession?.Blame ?? null;
	const repositories = gitSession?.repositories ?? null;
	return React.useMemo(
		() =>
			Blame === null || repositories === null
				? null
				: (editor, tab) => {
						const repository = repositories.of(tab);
						return repository === null ? null : (
							<RepositoryBlame
								actionRuntime={actionRuntime}
								actionScope={actionScope}
								Blame={Blame}
								editor={editor}
								openExternal={openExternal}
								reportActionOutcome={reportActionOutcome}
								repository={repository}
							/>
						);
					},
		[actionRuntime, actionScope, Blame, openExternal, reportActionOutcome, repositories],
	);
}
