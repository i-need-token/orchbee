/** Below a tenth left, a person may want to change their plans. */
const SCARCE = 0.9;

/** Whether little enough is left of an allowance, `used` from 0 to 1, that a person should see it. */
export function isLimitScarce(used: number | null): boolean {
	return used !== null && used >= SCARCE;
}
