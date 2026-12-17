import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** The places at the ends of the docked Tab rows where a file alone in its Tab draws its title actions. */
interface WorkbenchRowContentActions {
	/** Takes an Area's place as its row shows and goes: one function for each Area, which stays the same. */
	readonly attach: (terminalContextId: string) => (element: HTMLElement | null) => void;
	/** An Area's place; null while its row does not show. */
	readonly of: (terminalContextId: string) => HTMLElement | null;
}

export function useWorkbenchRowContentActions(): WorkbenchRowContentActions {
	const [places, setPlaces] = React.useState<ReadonlyMap<string, HTMLElement>>(() => new Map());
	const [attachments] = React.useState(
		() => new Map<string, (element: HTMLElement | null) => void>(),
	);
	const attach = useMemoizedFn((terminalContextId: string) => {
		const known = attachments.get(terminalContextId);
		if (known !== undefined) return known;
		const take = (element: HTMLElement | null): void =>
			setPlaces((before) => {
				const next = new Map(before);
				if (element === null) next.delete(terminalContextId);
				else next.set(terminalContextId, element);
				return next;
			});
		attachments.set(terminalContextId, take);
		return take;
	});
	return { attach, of: (terminalContextId) => places.get(terminalContextId) ?? null };
}
