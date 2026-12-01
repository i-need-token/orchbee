import type { FileError } from '../../file-session';

type ScmPickOutcome<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| { readonly kind: 'cancelled' };

/** How a pick ended: with what was picked, or without, as what it needs could not be read. */
type ScmPickEnd<Value> =
	| { readonly error: FileError | null; readonly kind: 'ended' }
	| { readonly kind: 'accepted'; readonly value: Value };

/** Runs a pick that ends once `fail` says that what it needs could not be read. */
export async function pickUntilFailed<Value>(
	signal: AbortSignal,
	pick: (signal: AbortSignal, fail: (error: FileError) => void) => Promise<ScmPickOutcome<Value>>,
): Promise<ScmPickEnd<Value>> {
	const ending = new AbortController();
	const failure: { error: FileError | null } = { error: null };
	const outcome = await pick(AbortSignal.any([signal, ending.signal]), (error) => {
		failure.error = error;
		ending.abort();
	});
	return outcome.kind === 'accepted' ? outcome : { error: failure.error, kind: 'ended' };
}
