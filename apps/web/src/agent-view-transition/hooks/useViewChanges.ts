import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { prepareDust } from '../dust/prepareDust';
import { ViewChange } from '../ViewChange';

type AgentView = 'conversation' | 'terminal';

export interface ViewChangesSource {
	/** The control that switches the view, which a change sets out from; null where none shows. */
	readonly control: () => Element | null;
	/** The Panel's main Presentation. */
	readonly presentationId: string;
	/** Hears each switch a person makes, before the Panel it names shows the other view. */
	readonly subscribeSwitches: (
		listener: (presentationId: string, view: AgentView) => void,
	) => () => void;
}

/** Plays each change of the Panel's view over it, one at a time, for as long as the Panel stands. */
export function useViewChanges({ control, presentationId, subscribeSwitches }: ViewChangesSource): {
	readonly layer: React.RefObject<HTMLDivElement | null>;
	readonly tint: React.RefObject<HTMLDivElement | null>;
} {
	const layer = React.useRef<HTMLDivElement>(null);
	const tint = React.useRef<HTMLDivElement>(null);
	const controlNow = useMemoizedFn(control);
	React.useEffect(() => {
		let change: ViewChange | null = null;
		if (layer.current !== null) prepareDust(layer.current.ownerDocument);
		const stop = subscribeSwitches((switched, view) => {
			if (switched !== presentationId || layer.current === null || tint.current === null) return;
			change?.end();
			change = null;
			try {
				change = ViewChange.start({ layer: layer.current, tint: tint.current }, view, controlNow());
			} catch (error) {
				// The Panel shows the other view all the same, plainly.
				reportError(error);
			}
		});
		return () => {
			stop();
			change?.end();
		};
	}, [controlNow, presentationId, subscribeSwitches]);
	return { layer, tint };
}
