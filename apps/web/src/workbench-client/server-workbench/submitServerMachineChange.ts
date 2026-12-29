import type { ServerWorkbenchSession, ServerWorkbenchSubmission } from './ServerWorkbenchSession';

/** How many times a Change machine is sent while newer Workbenches keep overtaking it. */
const MACHINE_CHANGE_ATTEMPTS = 3;

/**
 * Submits a choice of machine for a level or a web page. The choice means the same on a newer
 * Workbench, so one that another change overtook is sent again, as the TUI sends it again.
 */
export async function submitServerMachineChange(
	session: Pick<ServerWorkbenchSession, 'submit'>,
	...submission: Parameters<ServerWorkbenchSession['submit']>
): Promise<ServerWorkbenchSubmission> {
	for (let attempt = 1; ; attempt += 1) {
		const submitted = await session.submit(...submission);
		const overtaken =
			submitted.kind === 'settled' &&
			submitted.outcome.kind === 'rejected' &&
			submitted.outcome.reason === 'revision-mismatch';
		if (!overtaken || attempt === MACHINE_CHANGE_ATTEMPTS) return submitted;
	}
}
