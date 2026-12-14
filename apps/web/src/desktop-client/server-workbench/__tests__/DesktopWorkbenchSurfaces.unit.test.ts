import { terminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
} from '../../../workbench';
import { DesktopWorkbenchSurfaces } from '../DesktopWorkbenchSurfaces';

type Options = ConstructorParameters<typeof DesktopWorkbenchSurfaces>[0];

/**
 * A window that shows this computer's Session, whose Workbench subscribes when the test says, and
 * the saved machines `machines` reads.
 */
function createSurfaces({
	machines = { getSnapshot: () => null, subscribe: () => () => undefined },
	snapshot = { navigation: { directories: [], projects: [], workspaces: [] } },
}: { readonly machines?: unknown; readonly snapshot?: unknown } = {}) {
	let subscription: WorkbenchAgentNavigationSubscription | undefined;
	const session = { snapshot, subscribe: () => () => undefined };
	const options = {
		createRouting: (...[, , , subscribe]: Parameters<Options['createRouting']>) => {
			subscription = subscribe;
			return { dispose: () => undefined };
		},
		local: { runtime: {}, session },
		machines,
		render: () => undefined,
	} as unknown as Options;
	const surfaces = new DesktopWorkbenchSurfaces(options);
	surfaces.start();
	const mount = (navigate: (agent: WorkbenchAgentNavigationInput) => void): void => {
		subscription?.(navigate);
	};
	return { mount, surfaces };
}

describe('DesktopWorkbenchSurfaces', () => {
	it('opens the exact tray Agent on the mounted Workbench, or once it mounts', () => {
		const { mount, surfaces } = createSurfaces();
		const navigate = vi.fn<(agent: WorkbenchAgentNavigationInput) => void>();
		const agent = {
			binding: '1:epoch:terminal',
			presentationId: terminalPresentationId('agent-child'),
			workspaceId: 'w1',
		};
		surfaces.openAgent(() => agent);
		expect(navigate).not.toHaveBeenCalled();
		mount(navigate);
		expect(navigate).toHaveBeenCalledExactlyOnceWith(agent);

		navigate.mockClear();
		surfaces.openAgent(() => null);
		expect(navigate).not.toHaveBeenCalled();
		surfaces.openAgent(() => agent);
		expect(navigate).toHaveBeenCalledExactlyOnceWith(agent);
	});

	it('lets a Workspace leave its deleted machine, and says it was deleted only from a read catalog', () => {
		const deleted = '7f3c2a10-5b4e-4d6f-9a8b-1c2d3e4f5a6b';
		let catalog = 'unreadable';
		const listeners = new Set<() => void>();
		const { surfaces } = createSurfaces({
			// No machine is saved: the last one was deleted.
			machines: {
				getSnapshot: () => ({
					catalog,
					local: { summary: '' },
					machines: [],
					placement: { here: 'local', labels: {}, rows: [{ machine: null }] },
				}),
				subscribe: (listener: () => void) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
			},
			snapshot: {
				navigation: {
					directories: [
						{ directoryId: 'there', machine: deleted, path: '/home/a/app', workerId: 'w2' },
						{ directoryId: 'here', path: '/Users/a/app', workerId: 'w1' },
					],
					projects: [],
					workspaces: [
						{ primaryDirectoryId: 'there', terminalContextId: 'c1', workspaceId: 'moved' },
						{ primaryDirectoryId: 'here', terminalContextId: 'c2', workspaceId: 'stayed' },
					],
				},
				terminalContexts: [],
			},
		});
		expect(surfaces.getSnapshot().workspacesOnDeletedMachines).toEqual([]);

		catalog = 'read';
		for (const listener of listeners) listener();
		const { placement, workspacesOnDeletedMachines } = surfaces.getSnapshot();
		expect(workspacesOnDeletedMachines).toEqual(['moved']);
		expect(placement?.levels.workspaces).toEqual({ moved: deleted, stayed: 'local' });
		expect(placement?.rows.map((row) => row.machine)).toEqual(['local']);
	});

	it('marks only Workspaces on other machines, each disconnected unless online or making its first connection', () => {
		const states = [
			'online',
			'connecting',
			'reconnecting',
			'offline',
			'needs-login',
			'hub-elevated',
		];
		const { surfaces } = createSurfaces({
			machines: {
				getSnapshot: () => ({
					catalog: 'read',
					local: { summary: '' },
					machines: states.map((state) => ({ color: 'blue', label: state, machine: state, state })),
					placement: { here: 'Desk', labels: {}, rows: [{ machine: null }] },
				}),
				subscribe: () => () => undefined,
			},
			snapshot: {
				navigation: {
					directories: [
						{ directoryId: 'here', path: '/Users/a/app', workerId: 'w0' },
						...states.map((state) => ({
							directoryId: state,
							machine: state,
							path: '/home/a/app',
							workerId: state,
						})),
					],
					projects: [],
					workspaces: ['here', ...states].map((id) => ({
						primaryDirectoryId: id,
						terminalContextId: id,
						workspaceId: id,
					})),
				},
				terminalContexts: [],
			},
		});
		const workspaces = surfaces.getSnapshot().marks?.workspaces ?? {};
		expect(
			Object.fromEntries(Object.entries(workspaces).map(([id, mark]) => [id, mark.disconnected])),
		).toEqual({
			connecting: false,
			'hub-elevated': true,
			'needs-login': true,
			offline: true,
			online: false,
			reconnecting: true,
		});
		// Only an Orchbee running as administrator keeping the machine connections reads as blocked.
		expect(
			Object.entries(workspaces)
				.filter(([, mark]) => mark.blocked)
				.map(([id]) => id),
		).toEqual(['hub-elevated']);
	});
});
