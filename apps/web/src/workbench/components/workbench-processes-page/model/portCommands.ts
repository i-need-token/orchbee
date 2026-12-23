import { processesPageMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchProcessesPageCommands } from '../../../types/workbench-processes-page';
import type { PortsItem } from './port-rows';
import { rowCommand, type RowCommand, type RowCommands } from './rowCommand';

/** What a row of the ports does, as things stand now. */
export function portCommands(
	item: PortsItem,
	commands: WorkbenchProcessesPageCommands,
	intl: IntlShape,
): RowCommands {
	switch (item.kind) {
		case 'forward': {
			const stopForwarding = forwarding(item.forward, commands, intl);
			return { groups: [stopForwarding], inline: stopForwarding };
		}
		case 'holder':
			return {
				groups: [item.terminal === null ? [] : [goToTerminal(item.terminal, commands, intl)]],
				inline: [],
			};
		case 'service': {
			const { machine, port, process } = item.service;
			const service = { created: process.created, machine, pid: process.pid, port };
			const systemBrowser = rowCommand(commands.service('system-browser', service), {
				icon: 'link-external',
				id: 'system-browser',
				label: intl.formatMessage(processesPageMessages.openInSystemBrowser),
			});
			const stop = rowCommand(commands.service('stop', service), {
				icon: 'stop',
				id: 'stop',
				label: intl.formatMessage(processesPageMessages.stop),
			});
			return {
				groups: [
					[
						...rowCommand(commands.service('open', service), {
							icon: 'globe',
							id: 'open',
							label: intl.formatMessage(processesPageMessages.open),
						}),
						...systemBrowser,
						...rowCommand(commands.service('copy-address', service), {
							icon: 'copy',
							id: 'copy-address',
							label: intl.formatMessage(processesPageMessages.copyAddress),
						}),
					],
					[
						goToTerminal(item.terminal, commands, intl),
						...rowCommand(commands.port('forward', { machine, port }), {
							icon: 'plug',
							id: 'forward',
							label: intl.formatMessage(processesPageMessages.forward),
						}),
						...forwarding({ machine, port }, commands, intl),
					],
					stop,
				],
				inline: [...systemBrowser, ...stop],
			};
		}
		case 'forwards':
		case 'holders':
		case 'root':
		case 'workspace':
			return { groups: [], inline: [] };
	}
}

function forwarding(
	{ machine, port }: { readonly machine: string; readonly port: number },
	commands: WorkbenchProcessesPageCommands,
	intl: IntlShape,
): readonly RowCommand[] {
	return rowCommand(commands.port('stop-forwarding', { machine, port }), {
		icon: 'debug-disconnect',
		id: 'stop-forwarding',
		label: intl.formatMessage(processesPageMessages.stopForwarding),
	});
}

function goToTerminal(
	terminal: Parameters<WorkbenchProcessesPageCommands['goToTerminal']>[0],
	commands: WorkbenchProcessesPageCommands,
	intl: IntlShape,
): RowCommand {
	return {
		disabled: false,
		icon: 'terminal',
		id: 'go-to-terminal',
		label: intl.formatMessage(processesPageMessages.goToTerminal),
		run: () => commands.goToTerminal(terminal),
	};
}
