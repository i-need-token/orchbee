import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { prepareSheet } from '../sheet/prepareSheet';
import { ViewChange, type KeptFall } from '../ViewChange';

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
export function useViewChanges({
	control,
	presentationId,
	subscribeSwitches,
}: ViewChangesSource): React.RefObject<HTMLDivElement | null> {
	const layer = React.useRef<HTMLDivElement>(null);
	const controlNow = useMemoizedFn(control);
	React.useEffect(() => {
		let change: ViewChange | null = null;
		let kept: KeptFall | null = null;
		if (layer.current !== null) prepareSheet(layer.current.ownerDocument);
		const stop = subscribeSwitches((switched, to) => {
			if (switched !== presentationId || layer.current === null) return;
			if (change?.turn(to) === true) return;
			change?.end();
			change = null;
			try {
				change = ViewChange.start({ control: controlNow(), kept, layer: layer.current, to });
				kept = change?.kept ?? kept;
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
	return layer;
}
