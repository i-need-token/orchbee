/** The branches of the drawn repository, each a line with a color and a column of its own. */
export type GraphBranch = 'main' | 'passkeys' | 'totals' | 'search' | 'docs' | 'wishes';

/** When a commit was made: so long ago, the day before, or on a day of this year. */
export type GraphTime =
	| { readonly unit: 'hour' | 'minute'; readonly count: number }
	| 'yesterday'
	| { readonly month: number; readonly day: number };

/** A commit: its branch, the commits before it, the first of them on its own line, and what its row says.
 * `label` is the branch whose newest commit it is, and `merge` marks one that only joins two lines. */
interface GraphCommit {
	readonly id: string;
	readonly branch: GraphBranch;
	readonly parents: readonly string[];
	readonly subject: string;
	readonly author: string;
	readonly time: GraphTime;
	readonly label?: string;
	readonly merge?: boolean;
}

const MIA = 'Mia Berg';
const THEO = 'Theo Lind';

// The shop the other pictures tell of, newest commit first. The newest is the one checked out.
export const COMMITS: readonly GraphCommit[] = [
	{
		id: 'merge-totals',
		branch: 'main',
		parents: ['photos-smaller', 'totals-once'],
		subject: 'Merge branch fix/totals',
		author: MIA,
		time: { unit: 'minute', count: 4 },
		label: 'main',
		merge: true,
	},
	{
		id: 'passkey-tests',
		branch: 'passkeys',
		parents: ['passkey-api'],
		subject: 'Test sign-in with a passkey',
		author: MIA,
		time: { unit: 'minute', count: 9 },
		label: 'feat/passkeys',
	},
	{
		id: 'photos-smaller',
		branch: 'main',
		parents: ['stock-shown'],
		subject: 'Compress product photos',
		author: THEO,
		time: { unit: 'minute', count: 26 },
	},
	{
		id: 'passkey-api',
		branch: 'passkeys',
		parents: ['sign-in-page'],
		subject: 'Write the passkey API',
		author: MIA,
		time: { unit: 'minute', count: 41 },
	},
	{
		id: 'totals-once',
		branch: 'totals',
		parents: ['stock-shown'],
		subject: 'Round totals once, at the end',
		author: MIA,
		time: { unit: 'hour', count: 1 },
		label: 'fix/totals',
	},
	{
		id: 'tags-indexed',
		branch: 'search',
		parents: ['stock-shown'],
		subject: 'Index product tags',
		author: THEO,
		time: { unit: 'hour', count: 2 },
		label: 'faster-search',
	},
	{
		id: 'stock-shown',
		branch: 'main',
		parents: ['merge-docs'],
		subject: 'Show stock on product pages',
		author: MIA,
		time: { unit: 'hour', count: 3 },
	},
	{
		id: 'sign-in-page',
		branch: 'passkeys',
		parents: ['merge-docs'],
		subject: 'Build the sign-in page',
		author: MIA,
		time: { unit: 'hour', count: 5 },
	},
	{
		id: 'merge-docs',
		branch: 'main',
		parents: ['deps-updated', 'docs-start'],
		subject: 'Merge branch quick-start',
		author: THEO,
		time: 'yesterday',
		merge: true,
	},
	{
		id: 'docs-start',
		branch: 'docs',
		parents: ['deps-updated'],
		subject: 'Rewrite the quick start',
		author: THEO,
		time: 'yesterday',
		label: 'quick-start',
	},
	{
		id: 'deps-updated',
		branch: 'main',
		parents: ['price-sort'],
		subject: 'Update dependencies',
		author: MIA,
		time: 'yesterday',
	},
	{
		id: 'price-sort',
		branch: 'main',
		parents: ['merge-wishes'],
		subject: 'Sort products by price',
		author: MIA,
		time: { month: 6, day: 12 },
	},
	{
		id: 'merge-wishes',
		branch: 'main',
		parents: ['cart-kept', 'wishes-shared'],
		subject: 'Merge branch wish-list',
		author: MIA,
		time: { month: 6, day: 12 },
		merge: true,
	},
	{
		id: 'wishes-shared',
		branch: 'wishes',
		parents: ['wishes-added'],
		subject: 'Share a wish list by link',
		author: THEO,
		time: { month: 6, day: 11 },
		label: 'wish-list',
	},
	{
		id: 'wishes-added',
		branch: 'wishes',
		parents: ['cart-kept'],
		subject: 'Add a wish list',
		author: THEO,
		time: { month: 6, day: 11 },
	},
	{
		id: 'cart-kept',
		branch: 'main',
		parents: [],
		subject: 'Keep the cart between visits',
		author: MIA,
		time: { month: 6, day: 10 },
	},
];
