import type {
	ClientUpdateProgress,
	ClientUpdateRunning,
	ClientUpdateStopReason,
} from '../../client-update-progress';
import type { WorkbenchUpdateOffer } from '../types/workbench-client-update';

interface UpdateStanding {
	/** The step under way, or null while a press can carry the update out. */
	readonly running: ClientUpdateRunning | null;
	/** Why it stands still, or null while it runs or nobody has tried it yet. */
	readonly stopped: ClientUpdateStopReason | null;
}

/** Where the update `offer` stands, by the host's `progress` or by the reason its Session names. */
export function readUpdateStanding(
	offer: WorkbenchUpdateOffer | null,
	progress: ClientUpdateProgress | null,
): UpdateStanding {
	if (progress?.kind === 'running') return { running: progress, stopped: null };
	if (progress !== null) return { running: null, stopped: progress.reason };
	return {
		running: null,
		stopped: offer?.kind === 'session' && offer.state !== 'updating' ? offer.state : null,
	};
}
