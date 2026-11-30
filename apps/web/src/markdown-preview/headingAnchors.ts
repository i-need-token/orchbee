/** What GitHub leaves out of a heading's anchor: all but letters, marks, digits, connectors and `-`. */
const LEFT_OUT = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\- ]/gu;

/**
 * Names the headings of one document in order, as GitHub and VS Code name their anchors: the text in
 * lower case with hyphens for its spaces, and a number after a name an earlier heading has.
 */
export function headingAnchors(): (heading: string) => string {
	const repeats = new Map<string, number>();
	return (heading) => {
		const name = heading.trim().toLowerCase().replace(LEFT_OUT, '').replace(/ /gu, '-');
		const count = repeats.get(name);
		repeats.set(name, count === undefined ? 0 : count + 1);
		return count === undefined ? name : `${name}-${count + 1}`;
	};
}
