import type { WorkbenchAuthority, WorkbenchAuthorityClosure } from '../types/workbench-authority';

/**
 * An authority that ends what Tabs, Panels, child terminals and contents still run without a
 * question while `asks` answers no, as `terminal.confirm_close` turned off says: their conditional
 * close goes out as the close the person would have confirmed, so nothing answers
 * `confirmation-required`. The Workspace's and Project's closes ask whatever it answers, and a close
 * that would lose unsaved changes is still refused or asked about where that is decided.
 */
export function closeAsSettingsAsk(
	authority: WorkbenchAuthority,
	asks: () => boolean,
): WorkbenchAuthority {
	return {
		...authority,
		close: (context, closure) =>
			authority.close(context, asks() ? closure : confirmedClosure(closure)),
	};
}

function confirmedClosure(closure: WorkbenchAuthorityClosure): WorkbenchAuthorityClosure {
	switch (closure.type) {
		case 'content-close-if-idle':
			return { ...closure, type: 'content-close' };
		case 'panel-close-if-idle':
			return { ...closure, type: 'panel-close' };
		case 'tabs-close-if-idle':
			return { ...closure, type: 'tabs-close' };
		case 'content-close':
		case 'panel-close':
		case 'project-workspaces-close':
		case 'tabs-close':
		case 'workspace-close':
		case 'workspace-close-if-idle':
			return closure;
	}
}
