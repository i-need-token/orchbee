import * as React from 'react';

import type { FileOverlayBlamedEditor, FileOverlayRenderBlame } from '../../file-overlay';
import type { WorkbenchFileBarView } from './useWorkbenchFileBar';
import type { WorkbenchFileBarHostOptions } from './workbench-file-bar-host-contract';

interface WorkbenchBlameOptions extends Pick<
	WorkbenchFileBarHostOptions,
	'actionRuntime' | 'openExternal'
> {
	readonly gitSession: WorkbenchFileBarView['gitSession'];
	readonly view: Pick<WorkbenchFileBarHostOptions['view'], 'actionScope' | 'reportActionOutcome'>;
}

/**
 * Source Control's blame for the overlay's info row, from the File Bar's chunk; null while the File
 * Bar holds no session.
 */
export function useWorkbenchBlame({
	actionRuntime,
	gitSession,
	openExternal,
	view: { actionScope, reportActionOutcome },
}: WorkbenchBlameOptions): FileOverlayRenderBlame | null {
	const Blame = gitSession?.Blame ?? null;
	const session = gitSession?.session ?? null;
	return React.useMemo(
		() =>
			Blame === null || session === null
				? null
				: (editor: FileOverlayBlamedEditor) => (
						<Blame
							actionRuntime={actionRuntime}
							actionScope={actionScope}
							editor={editor}
							openExternal={openExternal}
							reportActionOutcome={reportActionOutcome}
							session={session}
						/>
					),
		[actionRuntime, actionScope, Blame, openExternal, reportActionOutcome, session],
	);
}
