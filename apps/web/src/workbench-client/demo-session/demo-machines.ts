import { WorkbenchMachineIdSchema } from '@orchbee/workbench-client-protocol';

import type { MachineColor } from '../../machine-color';

/** Saved SSH destinations of the simulated Session. Nothing here opens a connection. */
export interface DemoMachine {
	readonly color: MachineColor;
	readonly label: string;
	readonly machine: string;
	readonly platform: string;
	readonly shell: 'bash' | 'zsh';
	readonly state: 'online';
}

export const BUILD_BOX: DemoMachine = {
	color: 'violet',
	label: 'build-box',
	machine: WorkbenchMachineIdSchema.parse('bc2d6e6f30884ddcafe2075f43829a11'),
	platform: 'Linux x86_64',
	shell: 'bash',
	state: 'online',
};

export const MAC_MINI: DemoMachine = {
	color: 'teal',
	label: 'mac-mini',
	machine: WorkbenchMachineIdSchema.parse('a645cddbe1b442a8a9b428c81e72a51b'),
	platform: 'Darwin arm64',
	shell: 'zsh',
	state: 'online',
};

export const DEMO_MACHINES = [BUILD_BOX, MAC_MINI];

/** The browser TUI reads the same saved names and colors as the Desktop. */
export const DEMO_MACHINE_CATALOG = JSON.stringify({
	version: 1,
	revision: 1,
	profiles: DEMO_MACHINES.map(({ color, label, machine }) => ({
		id: machine,
		label,
		connection: { kind: 'ssh', target: `dev@${label}` },
		session: 'default',
		enabled: true,
		remoteInstall: 'managed',
		extensions: { colorValue: color },
	})),
});
