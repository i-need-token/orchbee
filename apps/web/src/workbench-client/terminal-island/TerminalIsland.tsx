import { type ReactNode, useContext, useMemo } from 'react';

import {
	ProjectedTerminalSurfaceCapabilityContext,
	type ProjectedTerminalSurfaceCapability,
} from '../projected-terminal-surface';
import type { TerminalProjectionRequest } from '../terminal-projection';

interface TerminalIslandProps {
	/** The terminal surfaces this island shows, as a Panel renders its own. */
	readonly children: ReactNode;
	/**
	 * Whether the person can take the terminal's input here, with Type here or a click on it. The
	 * island never takes the terminal's size either way.
	 */
	readonly takesInput: boolean;
	/**
	 * Asks the island to take the terminal's input now and give it the keys, as the person's own
	 * request: each number larger than the last asks again. Without input to take, it asks nothing.
	 */
	readonly inputRequest?: number | undefined;
}

/**
 * Shows the terminal surfaces inside it as a terminal shown inside another view, as an Agent
 * conversation shows its Agent's terminal: live, at the size the terminal's controller gave it.
 * Where the terminal is larger than the island, the island shows the cells around the cursor, as any
 * surface that does not size the terminal does, or, while the cursor is hidden, the rows up to the
 * last one with content, since an Agent's prompt can sit above blank rows. It never sizes the terminal, and it takes the
 * terminal's input only at the person's request.
 */
export function TerminalIsland({
	children,
	inputRequest = 0,
	takesInput,
}: TerminalIslandProps): ReactNode {
	const capability = useContext(ProjectedTerminalSurfaceCapabilityContext);
	const islandCapability = useMemo(
		() => (capability === null ? null : islandCapabilityOf(capability, takesInput, inputRequest)),
		[capability, inputRequest, takesInput],
	);
	return (
		<ProjectedTerminalSurfaceCapabilityContext.Provider value={islandCapability}>
			{children}
		</ProjectedTerminalSurfaceCapabilityContext.Provider>
	);
}

function islandCapabilityOf(
	capability: ProjectedTerminalSurfaceCapability,
	takesInput: boolean,
	inputRequest: number,
): ProjectedTerminalSurfaceCapability {
	const { projectionClient } = capability;
	return {
		...capability,
		hiddenCursorCrop: 'content',
		inputRequest: takesInput ? inputRequest : 0,
		// The bar types into the terminal, so it shows only where the island takes the input.
		mobileInputBar: takesInput && capability.mobileInputBar !== false,
		// The island shows the terminal at another surface's size, so it keeps no picture of it for
		// the Panel to start from.
		presentationSnapshots: undefined,
		projectionClient: {
			open: (presentationId) =>
				projectionClient.view?.(presentationId, takesInput) ?? unviewableRequest(),
		},
	};
}

/** A window that shows no terminal inside another view refuses the island as an attach fails. */
function unviewableRequest(): TerminalProjectionRequest {
	return {
		release: () => undefined,
		result: Promise.reject(new Error('This window shows no terminal inside another view.')),
	};
}
