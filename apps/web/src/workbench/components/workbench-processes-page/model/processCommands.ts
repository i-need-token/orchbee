import { processesPageMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchProcessesPageCommands } from '../../../types/workbench-processes-page';
import type { ProcessesItem } from './process-rows';
import { rowCommand, type RowCommand, type RowCommands } from './rowCommand';

/** What a row of the processes does, as things stand now. */
export function processCommands(
	item: ProcessesItem,
	commands: WorkbenchProcessesPageCommands,
	intl: IntlShape,
): RowCommands {
	if (item.kind === 'root') return { groups: [], inline: [] };
	const goToTerminal: RowCommand = {
		disabled: false,
		icon: 'terminal',
		id: 'go-to-terminal',
		label: intl.formatMessage(processesPageMessages.goToTerminal),
		run: () => commands.goToTerminal(item.terminal),
	};
	if (item.kind === 'terminal') return { groups: [[goToTerminal]], inline: [goToTerminal] };
	const { created, pid } = item.process.process;
	const process = { created, machine: item.machine, pid };
	const end = rowCommand(commands.process('end', process), {
		icon: 'stop',
		id: 'end',
		label: intl.formatMessage(processesPageMessages.end),
	});
	return {
		groups: [
			[
				goToTerminal,
				...rowCommand(commands.process('copy-command', process), {
					icon: 'copy',
					id: 'copy-command',
					label: intl.formatMessage(processesPageMessages.copyCommand),
				}),
			],
			end,
		],
		inline: end,
	};
}
