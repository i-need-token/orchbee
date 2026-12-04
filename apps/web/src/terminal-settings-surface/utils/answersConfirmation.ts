/**
 * Whether a click answers a confirmation that took its action's place. The second click of the
 * double click that asked lands on the answer, so a click that continues a multi-click answers
 * nothing; a keyboard activation counts no click and answers.
 */
export function answersConfirmation(click: { readonly detail: number }): boolean {
	return click.detail <= 1;
}
