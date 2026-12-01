import type { TerminalSettingsMachines } from '../../terminal-settings-surface';

/** What the window shows, and how it asks about unsaved edits before it leaves that. */
interface MachineLeaving {
	/** Asks about the unsaved edits of the Session the window shows, and answers whether to go ahead. */
	readonly askToLeave: () => Promise<boolean>;
	/** The machine whose Session the window shows; null for this computer. */
	readonly shown: () => string | null;
}

/**
 * The saved machines, asking about unsaved edits before the one whose Session the window shows is
 * removed or stopped, after which they could not be saved.
 */
export function machinesAskingToLeave(
	machines: TerminalSettingsMachines,
	{ askToLeave, shown }: MachineLeaving,
): TerminalSettingsMachines {
	return {
		getSnapshot: () => machines.getSnapshot(),
		request: (intent) => {
			if ((intent.act !== 'remove' && intent.act !== 'stop') || intent.machine !== shown()) {
				machines.request(intent);
				return;
			}
			void askToLeave().then((proceed) => {
				if (proceed) machines.request(intent);
			});
		},
		showCapacity: () => machines.showCapacity(),
		subscribe: (listener) => machines.subscribe(listener),
	};
}
