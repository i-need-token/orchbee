import type { WorkbenchUpdateOffer } from '../types/workbench-client-update';

/** An offer Update can carry out: a newer version of this Client, or a move of an older Session. */
export type WorkbenchRequestableUpdateOffer = Exclude<
	WorkbenchUpdateOffer,
	{ readonly kind: 'terminals-left' }
>;

/**
 * Whether Update can carry out `offer` now: a Session move that already runs takes no request, and
 * terminals left on older Hosts are the person's to restart, which no Update does.
 */
export function isRequestableUpdateOffer(
	offer: WorkbenchUpdateOffer | null,
): offer is WorkbenchRequestableUpdateOffer {
	return (
		offer !== null &&
		offer.kind !== 'terminals-left' &&
		!(offer.kind === 'session' && offer.state === 'updating')
	);
}
