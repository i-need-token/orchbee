import * as React from 'react';

import type { TerminalSettingsMachines } from '../../terminal-settings-surface';
import { useWorkbenchNotificationQueue } from '../../workbench';

/**
 * The cards for an add of a machine that ended while its form was away: a saved one says so and
 * closes by itself, and a failed one stays, leading back to the form, until the form shows again or
 * the add goes. The machines process makes each report once; saying it here tells it so.
 */
export function useMachineAddReports(
	machines: TerminalSettingsMachines | undefined,
): ReturnType<typeof useWorkbenchNotificationQueue> {
	const queue = useWorkbenchNotificationQueue();
	React.useEffect(() => {
		if (machines === undefined) return undefined;
		let told: number | null = null;
		let failure: AbortController | null = null;
		const read = (): void => {
			const view = machines.getSnapshot();
			if (view === null) return;
			const { form, labels, report } = view.add;
			// A failure's card has nothing left to lead to.
			if (form === null || form.shown || form.running) failure?.abort();
			if (report === null) {
				told = null;
				return;
			}
			if (report.number === told) return;
			told = report.number;
			machines.request({ act: 'add-seen', number: report.number });
			if (report.tone === 'success') {
				void queue.notify({ message: report.text, severity: 'info' });
				return;
			}
			failure?.abort();
			failure = new AbortController();
			void queue
				.notify({
					buttons: [labels.show],
					message: report.text,
					severity: 'error',
					signal: failure.signal,
				})
				.then((outcome) => {
					if (outcome.kind === 'chosen') machines.request({ act: 'add-open' });
				});
		};
		read();
		return machines.subscribe(read);
	}, [machines, queue]);
	return queue;
}
