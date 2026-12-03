import { terminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
} from '../../../workbench';
import { DesktopWorkbenchSurfaces } from '../DesktopWorkbenchSurfaces';

type Options = ConstructorParameters<typeof DesktopWorkbenchSurfaces>[0];

/** A window that shows this computer's Session, whose Workbench subscribes when the test says. */
function createSurfaces() {
	let subscription: WorkbenchAgentNavigationSubscription | undefined;
	const session = {
		snapshot: { navigation: { directories: [], projects: [], workspaces: [] } },
		subscribe: () => () => undefined,
	};
	const options = {
		createRouting: (...[, , , subscribe]: Parameters<Options['createRouting']>) => {
			subscription = subscribe;
			return { dispose: () => undefined };
		},
		local: { runtime: {}, session },
		machines: { getSnapshot: () => null, subscribe: () => () => undefined },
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
});
