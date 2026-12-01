import { terminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
} from '../../../workbench';
import type { DesktopRemoteSession } from '../DesktopRemoteSessions';
import {
	DesktopWorkbenchSurfaces,
	type DesktopWorkbenchSurface,
} from '../DesktopWorkbenchSurfaces';
import { LOCAL_MACHINE } from '../local-machine';

type Options = ConstructorParameters<typeof DesktopWorkbenchSurfaces>[0];

/** A window that shows this computer and reaches `machines`, where each question waits for an answer. */
function createSurfaces(machines: readonly string[]) {
	const answers: ((proceed: boolean) => void)[] = [];
	const rendered: (string | null)[] = [];
	const subscriptions = new Map<string | null, WorkbenchAgentNavigationSubscription>();
	const edits = {
		askToLeave: vi.fn<() => Promise<boolean>>(
			() => new Promise((resolve) => answers.push(resolve)),
		),
		unsaved: true,
	};
	const session = {
		snapshot: { navigation: { directories: [], projects: [], workspaces: [] } },
		subscribe: () => () => undefined,
	};
	const remotes = new Map(
		machines.map((machine) => [machine, { session } as unknown as DesktopRemoteSession]),
	);
	const options = {
		createRemoteRuntime: () => ({ dispose: () => undefined }),
		createRouting: (...[, machine, , , subscribe]: Parameters<Options['createRouting']>) => {
			subscriptions.set(machine, subscribe);
			return {
				dispose: () => {
					if (subscriptions.get(machine) === subscribe) subscriptions.delete(machine);
				},
			};
		},
		edits,
		local: { runtime: {}, session },
		machines: { getSnapshot: () => null, subscribe: () => () => undefined },
		remoteSessions: {
			dispose: () => undefined,
			follow: () => undefined,
			get: (machine: string) => remotes.get(machine),
			subscribe: () => () => undefined,
		},
		render: ({ machine }: DesktopWorkbenchSurface) => rendered.push(machine),
	} as unknown as Options;
	const surfaces = new DesktopWorkbenchSurfaces(options);
	surfaces.start();
	const answer = async (proceed: boolean): Promise<void> => {
		answers.shift()?.(proceed);
		await Promise.resolve();
	};
	return { answer, edits, rendered, subscriptions, surfaces };
}

describe('DesktopWorkbenchSurfaces', () => {
	it('shows another machine only once the question about unsaved edits lets it, and a cancel stays', async () => {
		const { answer, edits, rendered, surfaces } = createSurfaces(['mac']);
		surfaces.open('mac', 'w1');
		expect(rendered).toEqual([null]);
		await answer(false);
		expect(rendered).toEqual([null]);

		// A Workspace of the machine on screen leaves no edits behind.
		surfaces.open(LOCAL_MACHINE, 'w2');
		expect(edits.askToLeave).toHaveBeenCalledOnce();
		expect(rendered).toEqual([null, null]);

		surfaces.open('mac', 'w1');
		await answer(true);
		expect(rendered).toEqual([null, null, 'mac']);
	});

	it('lets go of a machine chosen while its question shows once another is chosen', async () => {
		const { answer, rendered, surfaces } = createSurfaces(['mac', 'linux']);
		surfaces.open('mac', 'w1');
		surfaces.open('linux', 'w2');
		await answer(true);
		expect(rendered).toEqual([null]);
		await answer(true);
		expect(rendered).toEqual([null, 'linux']);
	});

	it('opens the exact tray Agent on the current or newly mounted Workbench', async () => {
		const { answer, rendered, subscriptions, surfaces } = createSurfaces(['mac']);
		const navigate = vi.fn<(agent: WorkbenchAgentNavigationInput) => void>();
		const agent = {
			binding: '1:epoch:terminal',
			presentationId: terminalPresentationId('agent-child'),
			workspaceId: 'w1',
		};
		subscriptions.get(null)?.(navigate);
		surfaces.openAgent(LOCAL_MACHINE, () => agent);
		expect(navigate).toHaveBeenCalledExactlyOnceWith(agent);
		expect(rendered).toEqual([null]);

		navigate.mockClear();
		let target: WorkbenchAgentNavigationInput | null = agent;
		surfaces.openAgent('mac', () => target);
		target = null;
		await answer(true);
		expect(rendered).toEqual([null]);
		expect(navigate).not.toHaveBeenCalled();

		surfaces.openAgent('mac', () => agent);
		await answer(true);
		expect(rendered).toEqual([null, 'mac']);
		subscriptions.get('mac')?.(navigate);
		expect(navigate).toHaveBeenCalledExactlyOnceWith(agent);
	});
});
