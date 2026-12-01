import * as React from 'react';

import type { FileChangeSide } from '../../file-overlay';
import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';

interface UseScmActiveChangeOptions {
	/** What the overlay's active tab shows; null where it shows no file. */
	readonly activeSide: FileChangeSide | null;
	readonly model: SourceControlModel | null;
	/** Whether the Changes tree shows. */
	readonly shown: boolean;
	readonly state: SourceControlState | null;
}

/**
 * Has the Changes tree follow the overlay's active tab while it shows, as VS Code's `scm.autoReveal`
 * does by default: the change is revealed whenever the tab changes, and whenever the tree comes to
 * show, to list another repository or to list another way. A file that changes later stays where it
 * is, as in VS Code.
 */
export function useScmActiveChange({
	activeSide,
	model,
	shown,
	state,
}: UseScmActiveChangeOptions): void {
	const mode = state?.view.mode ?? null;
	const listed = (state?.repositories ?? [])
		.flatMap(({ groups, summary }) => (groups === null ? [] : [summary.repository]))
		.join('\n');
	React.useEffect(() => {
		if (model === null || activeSide === null || !shown) return undefined;
		const controller = new AbortController();
		void model.revealChange(activeSide, controller.signal);
		return () => {
			controller.abort();
		};
	}, [activeSide, listed, mode, model, shown]);
}
