import { span } from '../../screen';
import type { DemoAgentLabel } from '../../terminal';
import { runOrchbeeCommand } from './runOrchbeeCommand';
import type { DemoShellCommand } from './shell-io';

function launch(label: DemoAgentLabel): DemoShellCommand {
	return (io) => {
		io.launchAgent(label);
		return 0;
	};
}

/**
 * The commands every demo shell runs, as the tour runs them: the Agent CLIs and `orchbee`. A scene
 * adds its project's tools; any other name is not found, as in a real shell.
 */
export const DEMO_SHELL_COMMANDS: ReadonlyMap<string, DemoShellCommand> = new Map<
	string,
	DemoShellCommand
>([
	['agy', launch('agy')],
	['claude', launch('claude')],
	['codex', launch('codex')],
	['opencode', launch('opencode')],
	['orchbee', runOrchbeeCommand],
	[
		'uname',
		(io) => {
			const platform = io.place.machine?.platform ?? 'Darwin arm64';
			io.print([span(io.args.includes('-sm') ? platform : (platform.split(' ')[0] ?? platform))]);
			return 0;
		},
	],
]);
