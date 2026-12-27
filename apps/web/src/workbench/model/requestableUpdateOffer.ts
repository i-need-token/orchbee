import type { WorkbenchClientUpdate, WorkbenchUpdateOffer } from '../types/workbench-client-update';

/** An offer Update can carry out: a newer version of this Client, or a move of an older Session. */
type WorkbenchRequestableUpdateOffer = Exclude<
	WorkbenchUpdateOffer,
	{ readonly kind: 'terminals-left' }
>;

/**
 * What Update can carry out now, or null: an update under way takes no request, whoever began it,
 * and terminals left on older Hosts are the person's to restart, which no Update does.
 */
export function requestableUpdateOffer(
	clientUpdate: Pick<WorkbenchClientUpdate, 'getProgress' | 'getSnapshot'>,
): WorkbenchRequestableUpdateOffer | null {
	const offer = clientUpdate.getSnapshot();
	return offer === null ||
		offer.kind === 'terminals-left' ||
		(offer.kind === 'session' && offer.state === 'updating') ||
		clientUpdate.getProgress?.()?.kind === 'running'
		? null
		: offer;
}
