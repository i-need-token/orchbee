import * as React from 'react';

import type { FileResource } from '../../file-session';
import { scmRepositoryOf } from '../model/scmRepositoryOf';
import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';

interface UseScmActiveFileOptions {
	/** The file the overlay's active tab shows; null without one. */
	readonly activeFile: FileResource | null;
	readonly model: SourceControlModel | null;
	readonly state: SourceControlState | null;
}

/** Has the repository of the file the overlay shows be the one last used, whose graph shows. */
export function useScmActiveFile({ activeFile, model, state }: UseScmActiveFileOptions): void {
	const rules = state?.rules ?? null;
	const repository =
		activeFile === null || state === null || rules === null
			? null
			: (scmRepositoryOf(state.workspace, activeFile.path, rules)?.summary.repository ?? null);
	React.useEffect(() => {
		model?.followFile(activeFile, repository);
	}, [activeFile, model, repository]);
}
