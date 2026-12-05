/**
 * The modules of shop-api that have no tests when the story starts, the tests the sub-Agents write
 * for them, and the shared helper three of them extend.
 */

/** A module with no tests, and what its tests check first. */
export interface DemoUntestedModule {
	/** Which lead's part holds it. */
	readonly part: 'a' | 'b' | 'c';
	readonly path: string;
	/** The test file a sub-Agent writes for it. */
	readonly testPath: string;
	readonly testContent: string;
	/** How many tests that file holds. */
	readonly tests: number;
	/** The helper it adds to the shared test helper first, after the person approves it. */
	readonly helper: DemoHelperEdit | null;
}

/** An addition to `test/helpers/db.ts`. */
interface DemoHelperEdit {
	readonly find: string;
	readonly path: string;
	readonly replace: string;
}

type ModuleSeed = readonly [path: string, exportName: string, firstCase: string, assertion: string];

const HELPERS_PATH = 'test/helpers/db.ts';
const HELPER_MARKER = '// Seed helpers\n';

const PART_A: readonly ModuleSeed[] = [
	[
		'src/services/pricing.ts',
		'linePrice',
		'multiplies the unit price by the quantity',
		'expect(linePrice({ quantity: 2, unitPrice: 900 })).toBe(1800);',
	],
	[
		'src/services/discounts.ts',
		'applyDiscount',
		'takes a percentage off the subtotal',
		'expect(applyDiscount(5000, { percent: 10 })).toBe(4500);',
	],
	[
		'src/services/tax.ts',
		'salesTax',
		'rounds the tax to the nearest cent',
		'expect(salesTax(1999, 0.0825)).toBe(165);',
	],
	[
		'src/services/shipping.ts',
		'shippingCost',
		'ships for free over the threshold',
		"expect(shippingCost({ country: 'US', subtotal: 7500 })).toBe(0);",
	],
	[
		'src/services/inventory.ts',
		'reserveStock',
		'refuses to reserve more than is in stock',
		"expect(() => reserveStock({ productId: 1, quantity: 99 })).toThrow('Not enough stock');",
	],
	['src/services/refunds.ts', 'refundOrder', '', ''],
	[
		'src/services/payments.ts',
		'capturePayment',
		'marks the payment as captured',
		"expect(capturePayment('pay_1').status).toBe('captured');",
	],
	[
		'src/services/invoices.ts',
		'invoiceNumber',
		'numbers invoices within their year',
		"expect(invoiceNumber(42, new Date('2026-03-01'))).toBe('INV-2026-0042');",
	],
	[
		'src/services/notifications.ts',
		'shippedEmail',
		'names the order in the subject',
		"expect(shippedEmail({ orderId: 7 }).subject).toContain('#7');",
	],
	[
		'src/services/search.ts',
		'searchProducts',
		'matches names whatever their case',
		"expect(searchProducts('MUG').map((product) => product.name)).toEqual(['Mug']);",
	],
	[
		'src/services/coupons.ts',
		'redeemCoupon',
		'refuses an expired coupon',
		"expect(() => redeemCoupon('SPRING24', new Date('2026-07-01'))).toThrow('expired');",
	],
	[
		'src/services/loyalty.ts',
		'pointsFor',
		'earns one point per whole dollar',
		'expect(pointsFor(4599)).toBe(45);',
	],
	[
		'src/services/returns.ts',
		'canReturn',
		'allows a return within 30 days',
		"expect(canReturn({ deliveredAt: '2026-05-01' }, new Date('2026-05-20'))).toBe(true);",
	],
	[
		'src/services/subscriptions.ts',
		'nextRenewal',
		'renews on the last day of a shorter month',
		"expect(nextRenewal(new Date('2026-01-31')).toISOString()).toBe('2026-02-28T00:00:00.000Z');",
	],
	[
		'src/services/currency.ts',
		'convert',
		'converts with the rate it is given',
		"expect(convert(1000, { from: 'USD', rate: 0.92, to: 'EUR' })).toBe(920);",
	],
	[
		'src/services/fulfillment.ts',
		'splitShipments',
		'groups lines by warehouse',
		"expect(splitShipments([{ warehouse: 'east' }, { warehouse: 'west' }])).toHaveLength(2);",
	],
];

const PART_B: readonly ModuleSeed[] = [
	[
		'src/routes/cart.ts',
		'cart',
		'adds a product to the cart',
		"expect((await client.post('/cart', { productId: 1, quantity: 1 })).status).toBe(201);",
	],
	[
		'src/routes/checkout.ts',
		'checkout',
		'turns the cart into an order',
		"expect((await client.post('/checkout')).body.status).toBe('paid');",
	],
	[
		'src/routes/customers.ts',
		'customers',
		'shows the signed-in customer',
		"expect((await client.get('/customers/me')).body.email).toBe('ada@example.com');",
	],
	[
		'src/routes/addresses.ts',
		'addresses',
		'saves a new address',
		"expect((await client.post('/addresses', { city: 'Lisbon' })).status).toBe(201);",
	],
	[
		'src/routes/reviews.ts',
		'reviews',
		'lists the reviews of a product',
		"expect((await client.get('/reviews?product=1')).body).toHaveLength(2);",
	],
	[
		'src/routes/wishlist.ts',
		'wishlist',
		'keeps a product once',
		"expect((await client.put('/wishlist/1')).status).toBe(204);",
	],
	[
		'src/routes/categories.ts',
		'categories',
		'lists categories in order',
		"expect((await client.get('/categories')).body[0].name).toBe('Kitchen');",
	],
	[
		'src/routes/webhooks.ts',
		'webhooks',
		'refuses an unsigned event',
		"expect((await client.post('/webhooks/stripe', {})).status).toBe(400);",
	],
	[
		'src/routes/admin.ts',
		'admin',
		'keeps customers out',
		"expect((await client.get('/admin/orders')).status).toBe(403);",
	],
	[
		'src/routes/health.ts',
		'health',
		'reports the database as up',
		"expect((await client.get('/health')).body).toEqual({ database: 'up' });",
	],
	[
		'src/routes/sessions.ts',
		'sessions',
		'ends the current session',
		"expect((await client.delete('/sessions/current')).status).toBe(204);",
	],
	[
		'src/middleware/rate-limit.ts',
		'rateLimit',
		'answers 429 past the limit',
		'expect(rateLimit({ limit: 2 }).hits(3)).toBe(429);',
	],
	[
		'src/middleware/cors.ts',
		'allowOrigin',
		'allows the shop front end',
		"expect(allowOrigin('https://shop.example.com')).toBe(true);",
	],
	[
		'src/middleware/errors.ts',
		'errorBody',
		'hides the stack in production',
		"expect(errorBody(new Error('boom'), 'production')).toEqual({ error: 'Something went wrong' });",
	],
	[
		'src/middleware/request-id.ts',
		'requestId',
		'keeps an id the client sent',
		"expect(requestId({ 'x-request-id': 'r-1' })).toBe('r-1');",
	],
	[
		'src/middleware/validate.ts',
		'validateBody',
		'names the field that failed',
		"expect(validateBody({ quantity: 'two' }).field).toBe('quantity');",
	],
];

const PART_C: readonly ModuleSeed[] = [
	[
		'src/lib/money.ts',
		'formatMoney',
		'formats cents as dollars',
		"expect(formatMoney(123456)).toBe('$1,234.56');",
	],
	[
		'src/lib/dates.ts',
		'startOfDay',
		'drops the time of day',
		"expect(startOfDay(new Date('2026-05-04T15:30:00Z')).toISOString()).toBe('2026-05-04T00:00:00.000Z');",
	],
	[
		'src/lib/slugify.ts',
		'slugify',
		'joins words with dashes',
		"expect(slugify('Blue Ceramic Mug')).toBe('blue-ceramic-mug');",
	],
	[
		'src/lib/paginate.ts',
		'paginate',
		'returns a cursor for the next page',
		'expect(paginate([1, 2, 3], { limit: 2 }).next).toBe(2);',
	],
	[
		'src/lib/retry.ts',
		'retry',
		'tries again after a failure',
		"expect(await retry(flaky, { times: 3 })).toBe('ok');",
	],
	[
		'src/lib/cache.ts',
		'memoize',
		'computes a value once',
		'expect(memoize(counter)() + memoize(counter)()).toBe(2);',
	],
	[
		'src/lib/logger.ts',
		'redact',
		'hides card numbers',
		"expect(redact('card 4242424242424242')).toBe('card ****4242');",
	],
	[
		'src/lib/config.ts',
		'readConfig',
		'falls back to port 3000',
		'expect(readConfig({}).port).toBe(3000);',
	],
	[
		'src/jobs/abandoned-carts.ts',
		'abandonedCarts',
		'finds carts left for a day',
		"expect(abandonedCarts(new Date('2026-05-04'))).toHaveLength(1);",
	],
	[
		'src/jobs/nightly-report.ts',
		'nightlyReport',
		'counts the orders of the day',
		"expect(nightlyReport('2026-05-04').orders).toBe(3);",
	],
	['src/jobs/reindex.ts', 'reindex', 'indexes every product', 'expect(reindex().indexed).toBe(3);'],
	[
		'src/jobs/expire-sessions.ts',
		'expireSessions',
		'ends sessions older than 30 days',
		"expect(expireSessions(new Date('2026-06-01'))).toBe(1);",
	],
	[
		'src/models/order.ts',
		'orderTotal',
		'adds up its lines',
		'expect(orderTotal([{ price: 900, quantity: 2 }, { price: 450, quantity: 1 }])).toBe(2250);',
	],
	[
		'src/models/product.ts',
		'isAvailable',
		'is unavailable at zero stock',
		'expect(isAvailable({ stock: 0 })).toBe(false);',
	],
	[
		'src/models/customer.ts',
		'displayName',
		'falls back to the email',
		"expect(displayName({ email: 'ada@example.com', name: null })).toBe('ada@example.com');",
	],
	[
		'src/models/address.ts',
		'formatAddress',
		'puts the city on its own line',
		"expect(formatAddress({ city: 'Lisbon', street: 'Rua Augusta 1' })).toBe('Rua Augusta 1\\nLisbon');",
	],
];

const HELPERS = `import { db } from '../../src/db.js';

/** Empties every table, so each test starts from the same database. */
export function resetDatabase(): void {
	for (const table of ['orders', 'products', 'users']) db.prepare(\`DELETE FROM \${table}\`).run();
}

${HELPER_MARKER}`;

/** The helpers three sub-Agents add, each asking the person first since every test shares the file. */
const HELPER_EDITS: Readonly<Record<string, DemoHelperEdit>> = {
	'src/jobs/nightly-report.ts':
		helperEdit(`export function seedOrdersOn(day: string, count: number): void {
	const insert = db.prepare(
		'INSERT INTO orders (customer_id, product_id, quantity, created_at) VALUES (1, 1, 1, ?)',
	);
	for (let index = 0; index < count; index += 1) insert.run(\`\${day}T12:00:00Z\`);
}
`),
	'src/routes/checkout.ts':
		helperEdit(`export function seedCart(lines: readonly { productId: number; quantity: number }[]): void {
	const insert = db.prepare('INSERT INTO cart_lines (customer_id, product_id, quantity) VALUES (1, ?, ?)');
	for (const line of lines) insert.run(line.productId, line.quantity);
}
`),
	'src/services/refunds.ts':
		helperEdit(`export function seedOrder(order: { status?: string; total: number }): { id: number } {
	const { lastInsertRowid } = db
		.prepare('INSERT INTO orders (customer_id, product_id, quantity, status, total) VALUES (1, 1, 1, ?, ?)')
		.run(order.status ?? 'paid', order.total);
	return { id: Number(lastInsertRowid) };
}
`),
};

const REFUNDS_TEST = `import { beforeEach, describe, expect, it } from 'vitest';

import { refundOrder } from '../../src/services/refunds.js';
import { resetDatabase, seedOrder } from '../helpers/db.js';

describe('refundOrder', () => {
	beforeEach(() => resetDatabase());

	it('refunds the whole order by default', () => {
		const order = seedOrder({ total: 4200 });
		expect(refundOrder(order.id)).toEqual({ amount: 4200, status: 'refunded' });
	});

	it('refunds part of an order', () => {
		const order = seedOrder({ total: 4200 });
		expect(refundOrder(order.id, { amount: 1000 }).status).toBe('partially-refunded');
	});

	it('never refunds more than was paid', () => {
		const order = seedOrder({ total: 4200 });
		expect(() => refundOrder(order.id, { amount: 5000 })).toThrow('more than was paid');
	});

	it('refuses an order that was already refunded', () => {
		const order = seedOrder({ status: 'refunded', total: 4200 });
		expect(() => refundOrder(order.id)).toThrow('already refunded');
	});
});
`;

function helperEdit(helper: string): DemoHelperEdit {
	return { find: HELPER_MARKER, path: HELPERS_PATH, replace: `${HELPER_MARKER}\n${helper}` };
}

/** `src/services/pricing.ts` is tested by `test/services/pricing.test.ts`. */
function testPathOf(path: string): string {
	return path.replace(/^src\//u, 'test/').replace(/\.ts$/u, '.test.ts');
}

/** The path from a test file's folder back to the checkout's root. */
function rootFrom(testPath: string): string {
	return testPath
		.split('/')
		.slice(1, -1)
		.map(() => '..')
		.join('/');
}

function routeTest(seed: ModuleSeed): string {
	const [path, , firstCase, assertion] = seed;
	const route = `/${path.replace(/^src\/routes\//u, '').replace(/\.ts$/u, '')}`;
	return `import { describe, expect, it } from 'vitest';

import { anonymous, signIn } from '../helpers.js';

describe('${route}', () => {
	it('${firstCase}', async () => {
		const client = await signIn();
		${assertion}
	});

	it('asks for a sign-in without a token', async () => {
		expect((await anonymous().get('${route}')).status).toBe(401);
	});

	it('answers 404 for an id it does not know', async () => {
		const client = await signIn();
		expect((await client.get('${route}/999')).status).toBe(404);
	});
});
`;
}

function functionTest(seed: ModuleSeed, testPath: string): string {
	const [path, exportName, firstCase, assertion] = seed;
	const awaits = assertion.includes('await ');
	return `import { describe, expect, it } from 'vitest';

import { ${exportName} } from '${rootFrom(testPath)}/${path.replace(/\.ts$/u, '.js')}';

describe('${exportName}', () => {
	it('${firstCase}', ${awaits ? 'async ' : ''}() => {
		${assertion}
	});

	it('refuses input it cannot use', () => {
		expect(() => ${exportName}(undefined as never)).toThrow(TypeError);
	});
});
`;
}

function moduleSource(seed: ModuleSeed): string {
	const [path, exportName, firstCase] = seed;
	if (path.startsWith('src/routes/')) {
		const table = exportName === 'health' ? 'users' : exportName;
		return `import { Router } from 'express';

import { db } from '../db.js';

export const ${exportName} = Router();

${exportName}.get('/', (request, response) => {
	response.json(db.prepare('SELECT * FROM ${table} WHERE customer_id = ?').all(request.user.id));
});

${exportName}.get('/:id', (request, response) => {
	const row = db.prepare('SELECT * FROM ${table} WHERE id = ?').get(request.params.id);
	if (row === undefined) return response.status(404).json({ error: 'Not found' });
	response.json(row);
});
`;
	}
	const summary = firstCase.length === 0 ? 'Refunds an order, whole or in part' : firstCase;
	return `/** ${summary.charAt(0).toUpperCase()}${summary.slice(1)}. */
export function ${exportName}(...input: readonly unknown[]): unknown {
	if (input[0] === undefined) throw new TypeError('${exportName} needs an input');
	return input;
}
`;
}

function untested(
	part: DemoUntestedModule['part'],
	seeds: readonly ModuleSeed[],
): DemoUntestedModule[] {
	return seeds.map((seed) => {
		const [path] = seed;
		const testPath = testPathOf(path);
		let testContent = functionTest(seed, testPath);
		if (path === 'src/services/refunds.ts') testContent = REFUNDS_TEST;
		else if (path.startsWith('src/routes/')) testContent = routeTest(seed);
		return {
			helper: HELPER_EDITS[path] ?? null,
			part,
			path,
			testContent,
			testPath,
			tests: testContent.split('\n').filter((line) => line.trimStart().startsWith('it(')).length,
		};
	});
}

/** The 48 modules, in the order the plan lists them: 16 to a part. */
export const DEMO_UNTESTED_MODULES: readonly DemoUntestedModule[] = [
	...untested('a', PART_A),
	...untested('b', PART_B),
	...untested('c', PART_C),
];

/** The sources of those modules, the shared test helper, and the script that finds them. */
export const DEMO_UNTESTED_FILES: Readonly<Record<string, string>> = {
	...Object.fromEntries(
		[...PART_A, ...PART_B, ...PART_C].map((seed) => [seed[0], moduleSource(seed)] as const),
	),
	[HELPERS_PATH]: HELPERS,
	'scripts/untested.mjs': `// Lists the modules under src that no test file covers; --split n --out dir writes them in n parts.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { out: { type: 'string' }, split: { type: 'string' } } });
const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
	);
const tests = new Set(walk('test').map((path) => path.replace(/^test/, 'src').replace('.test.ts', '.ts')));
const untested = walk('src').filter((path) => !tests.has(path));
if (values.split === undefined) {
	console.log(untested.join('\\n'));
} else {
	const parts = Number(values.split);
	const size = Math.ceil(untested.length / parts);
	mkdirSync(values.out, { recursive: true });
	for (let part = 0; part < parts; part += 1) {
		const name = String.fromCharCode(97 + part);
		const lines = untested.slice(part * size, (part + 1) * size);
		writeFileSync(join(values.out, \`\${name}.txt\`), \`\${lines.join('\\n')}\\n\`);
		console.log(\`\${values.out}/\${name}.txt  \${lines.length} modules\`);
	}
}
`,
};

/** The plan file a part's lead reads, one module to a line. */
export function demoTestPlan(part: DemoUntestedModule['part']): string {
	return `${DEMO_UNTESTED_MODULES.filter((module) => module.part === part)
		.map((module) => module.path)
		.join('\n')}\n`;
}

/** How many tests the suite holds once every module has its own. */
export const DEMO_SUITE_TESTS =
	DEMO_UNTESTED_MODULES.reduce((total, module) => total + module.tests, 0) + 3;
