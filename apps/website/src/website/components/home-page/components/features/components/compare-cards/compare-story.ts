import { tellStory } from '../../../../../figure/tellStory';

// Ten Agents at work, and one of them asks the person something. In a pile of terminal windows the
// person brings one after the other to the front until it is the right one. In Orchbee its row turns
// yellow; the person answers it, and the next one, before the search in the pile is over. The two
// pictures play side by side on one clock, so both threads are as long as each other.

const LENGTH = 12_600;

/** The person goes through the windows of the pile. */
const search = {
	asks: 1000,
	looks: 900,
	first: 700,
	second: 1500,
	third: 1500,
	fourth: 1500,
	found: 1600,
	enter: 900,
	answered: 400,
};

/** The person goes by the colors in Orchbee's Sidebar. */
const sight = {
	asks: 1000,
	goes: 500,
	press: 850,
	opens: 100,
	enter: 900,
	answered: 400,
	asksAgain: 1300,
	goesAgain: 500,
	pressAgain: 850,
	opensAgain: 100,
	enterAgain: 900,
	answeredAgain: 400,
	finishes: 1200,
	goesOn: 500,
	pressOn: 850,
	seen: 100,
};

const total = (moments: Readonly<Record<string, number>>): number =>
	Object.values(moments).reduce((sum, after) => sum + after, 0);

export const SEARCH = tellStory(search, { still: 'fourth', rest: LENGTH - total(search) });
export const SIGHT = tellStory(sight, { still: 'asks', rest: LENGTH - total(sight) });
