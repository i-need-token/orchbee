import type { PendingRequest } from '../../../../../../../../agent-conversation-model';

/**
 * What a request asks, as one string: it changes where what shows on its card changes, and never
 * with where the request stands, so that a card takes no answer in the first moment after it does.
 */
export function requestContentKey(request: PendingRequest): string {
	if (request.kind === 'approval') {
		const { approval } = request;
		return JSON.stringify([
			request.id,
			approval.subject,
			approval.explanation,
			approval.workingDirectory,
			approval.changes.map(({ diff, unshown }) => [
				diff?.kind === 'deferred' ? diff.reference.token : diff?.text,
				unshown,
			]),
			approval.options.map(({ id, original }) => [id, original]),
		]);
	}
	if (request.kind === 'plan-review') {
		return JSON.stringify([
			request.id,
			request.review.planItemId,
			request.review.name,
			request.review.options.map(({ id, original }) => [id, original]),
		]);
	}
	return JSON.stringify([
		request.id,
		request.questions.questions.map(({ id, options, title }) => [
			id,
			title,
			options.map((option) => option.id),
		]),
	]);
}
