/**
 * Asks the person one thing at a time, in the order asked for, as VS Code saves several new files one
 * after another: an answer of false, given up or failed, also ends the asks that wait by then.
 */
export function serialAsks(): (ask: () => Promise<boolean>) => Promise<boolean> {
	let last: Promise<unknown> = Promise.resolve();
	let ended = 0;
	return (ask) => {
		const batch = ended;
		const answer = last.then(async () => {
			if (batch !== ended) return false;
			const answered = await ask();
			if (!answered) ended += 1;
			return answered;
		});
		last = answer.catch(() => undefined);
		return answer;
	};
}
