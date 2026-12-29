import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import * as React from 'react';

import { useUpdateNotes } from '../../release-notes';
import { readUpdateStanding } from '../model/readUpdateStanding';
import type { WorkbenchUpdateOffer } from '../types/workbench-client-update';
import type { WorkbenchClientUpdateView } from './useWorkbenchClientUpdate';

/** What every sign of an update says of it. */
interface WorkbenchUpdateStanding extends ReturnType<typeof readUpdateStanding> {
	/** What it brings, newest version first; empty where the host has no notes of it. */
	readonly notes: readonly ReleaseNotesVersion[];
	readonly offer: Exclude<WorkbenchUpdateOffer, { readonly kind: 'terminals-left' }>;
}

const NO_PROGRESS = (): null => null;

/** Where the update of `source` stands, or null while there is none for a person to carry out. */
export function useWorkbenchUpdateStanding(
	source: WorkbenchClientUpdateView['source'],
): WorkbenchUpdateStanding | null {
	const offer = React.useSyncExternalStore(
		source.subscribe,
		source.getSnapshot,
		source.getSnapshot,
	);
	const readProgress = source.getProgress ?? NO_PROGRESS;
	const progress = React.useSyncExternalStore(source.subscribe, readProgress, readProgress);
	const notes = useUpdateNotes(source, source.ownVersion, offer?.version);
	return offer === null || offer.kind === 'terminals-left'
		? null
		: { notes, offer, ...readUpdateStanding(offer, progress) };
}
