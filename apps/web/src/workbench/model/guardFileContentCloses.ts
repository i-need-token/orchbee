import type { WorkbenchAuthority } from '../types/workbench-authority';
import { listClosedPanels } from './listClosedPanels';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/**
 * An authority whose closes first close the views of the file contents they remove from this
 * window's Panels, so unsaved text is saved or given up before anything leaves; a close the person
 * cancels there closes nothing. A Workspace's or Project's close asks about unsaved text on its own.
 * Every close then leaves the contents it removes out of what this window reports unsaved, and waits
 * until the Session acknowledged that, so the Session does not refuse it for this window's text.
 */
export function guardFileContentCloses(
	authority: WorkbenchAuthority,
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchAuthority {
	return {
		...authority,
		close: async (context, closure) => {
			const removed = listClosedPanels(runtime, closure).flatMap(({ content }) =>
				content.kind === 'file' ? [content.contentId] : [],
			);
			const asked =
				closure.type === 'workspace-close' ||
				closure.type === 'workspace-close-if-idle' ||
				closure.type === 'project-workspaces-close'
					? []
					: removed;
			if (asked.length > 0 && !(await runtime.closeFileContents(asked))) {
				return { kind: 'cancelled' };
			}
			if (removed.length === 0) return authority.close(context, closure);
			return runtime.closeReleasingUnsavedContents(removed, async () =>
				context.signal.aborted ? { kind: 'cancelled' } : authority.close(context, closure),
			);
		},
	};
}
