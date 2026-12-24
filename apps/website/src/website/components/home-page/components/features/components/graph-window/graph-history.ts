/** The branches of the drawn repository, each a line with a color and a column of its own. */
export type GraphBranch = 'main' | 'passkeys' | 'totals' | 'search' | 'docs' | 'wishes';

/** A commit: its branch, the commits before it, the first of them on its own line, and what its row says.
 * `label` is the branch whose newest commit it is at some time, `merge` marks one that only joins two
 * lines, and `wide` one whose row stands beside four lines, where its text starts further in. */
interface GraphCommit {
	readonly id: string;
	readonly branch: GraphBranch;
	readonly parents: readonly string[];
	readonly subject: string;
	readonly label?: string;
	readonly merge?: boolean;
	readonly wide?: boolean;
}

// The shop the other pictures tell of, newest commit first. The first three come during the story.
export const COMMITS: readonly GraphCommit[] = [
	{
		id: 'merge-passkeys',
		branch: 'main',
		parents: ['merge-totals', 'passkey-tests'],
		subject: 'Merge branch feat/passkeys',
		merge: true,
	},
	{
		id: 'merge-totals',
		branch: 'main',
		parents: ['photos-smaller', 'totals-once'],
		subject: 'Merge branch fix/totals',
		merge: true,
	},
	{
		id: 'passkey-tests',
		branch: 'passkeys',
		parents: ['passkey-api'],
		subject: 'Test sign-in with a passkey',
		label: 'feat/passkeys',
	},
	{
		id: 'photos-smaller',
		branch: 'main',
		parents: ['stock-shown'],
		subject: 'Compress product photos',
	},
	{
		id: 'passkey-api',
		branch: 'passkeys',
		parents: ['sign-in-page'],
		subject: 'Write the passkey API',
		label: 'feat/passkeys',
	},
	{
		id: 'totals-once',
		branch: 'totals',
		parents: ['stock-shown'],
		subject: 'Round totals once, at the end',
		label: 'fix/totals',
	},
	{
		id: 'tags-indexed',
		branch: 'search',
		parents: ['stock-shown'],
		subject: 'Index product tags',
		label: 'faster-search',
		wide: true,
	},
	{
		id: 'stock-shown',
		branch: 'main',
		parents: ['merge-docs'],
		subject: 'Show stock on product pages',
		wide: true,
	},
	{
		id: 'sign-in-page',
		branch: 'passkeys',
		parents: ['merge-docs'],
		subject: 'Build the sign-in page',
	},
	{
		id: 'merge-docs',
		branch: 'main',
		parents: ['deps-updated', 'docs-start'],
		subject: 'Merge branch quick-start',
		merge: true,
	},
	{
		id: 'docs-start',
		branch: 'docs',
		parents: ['deps-updated'],
		subject: 'Rewrite the quick start',
		label: 'quick-start',
	},
	{ id: 'deps-updated', branch: 'main', parents: ['price-sort'], subject: 'Update dependencies' },
	{
		id: 'price-sort',
		branch: 'main',
		parents: ['merge-wishes'],
		subject: 'Sort products by price',
	},
	{
		id: 'merge-wishes',
		branch: 'main',
		parents: ['cart-kept', 'wishes-shared'],
		subject: 'Merge branch wish-list',
		merge: true,
	},
	{
		id: 'wishes-shared',
		branch: 'wishes',
		parents: ['wishes-added'],
		subject: 'Share a wish list by link',
		label: 'wish-list',
	},
	{ id: 'wishes-added', branch: 'wishes', parents: ['cart-kept'], subject: 'Add a wish list' },
	{ id: 'cart-kept', branch: 'main', parents: ['first'], subject: 'Keep the cart between visits' },
	{ id: 'first', branch: 'main', parents: [], subject: 'Start the shop' },
];
