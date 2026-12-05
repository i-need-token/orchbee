import { websiteDemoMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	DOCS,
	MOBILE_APP,
	PAYMENTS,
	SHOP_API,
	SHOP_WEB,
	type DemoEdit,
	type DemoRepositorySeed,
} from './demo-repositories';

/** A task an Agent of the many-Agent scene takes on: what it reads, looks for and changes. */
export interface SwarmTask {
	readonly edits: readonly DemoEdit[];
	readonly reads: readonly string[];
	readonly search: string;
	readonly task: MessageDescriptor;
}

/** A command a sub-Agent runs, and what it prints. */
interface SwarmCommand {
	readonly command: string;
	readonly result: string;
}

/** A repository the many-Agent scene opens, with the tasks its Agents take on. */
export interface SwarmRepository {
	readonly benchmark: SwarmCommand;
	readonly name: string;
	readonly seed: DemoRepositorySeed;
	readonly tasks: readonly SwarmTask[];
	/** The worktrees opened beside its main checkout, by branch, in the order the scene opens them. */
	readonly worktrees: readonly string[];
}

/** What a sub-Agent in a child terminal is asked to do. */
export type SwarmSubtaskKind = 'benchmark' | 'review' | 'search' | 'tests';

export const SWARM_SUBTASKS: Readonly<
	Record<SwarmSubtaskKind, { readonly result: MessageDescriptor; readonly task: MessageDescriptor }>
> = {
	benchmark: {
		result: websiteDemoMessages.swarmResultBenchmark,
		task: websiteDemoMessages.swarmSubtaskBenchmark,
	},
	review: {
		result: websiteDemoMessages.swarmResultReview,
		task: websiteDemoMessages.swarmSubtaskReview,
	},
	search: {
		result: websiteDemoMessages.swarmResultSearch,
		task: websiteDemoMessages.swarmSubtaskSearch,
	},
	tests: {
		result: websiteDemoMessages.swarmResultTests,
		task: websiteDemoMessages.swarmSubtaskTests,
	},
};

const SHOP_API_TASKS: readonly SwarmTask[] = [
	{
		edits: [
			{
				find: `	const rows = db
		.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC')
		.all(request.user.id);
`,
				path: 'src/routes/orders.ts',
				replace: `	const limit = Math.min(Number(request.query.limit ?? 20), 100);
	const offset = Number(request.query.offset ?? 0);
	const rows = db
		.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
		.all(request.user.id, limit, offset);
`,
			},
		],
		reads: ['src/routes/orders.ts', 'test/orders.test.ts'],
		search: 'ORDER BY',
		task: websiteDemoMessages.swarmTaskPagination,
	},
	{
		edits: [
			{
				find: `import express from 'express';
`,
				path: 'src/server.ts',
				replace: `import express from 'express';
import { rateLimit } from 'express-rate-limit';
`,
			},
			{
				find: `app.use(express.json());
`,
				path: 'src/server.ts',
				replace: `app.use(express.json());
app.use('/login', rateLimit({ limit: 5, windowMs: 60_000 }));
`,
			},
		],
		reads: ['src/server.ts', 'src/middleware/auth.ts'],
		search: 'app.use',
		task: websiteDemoMessages.swarmTaskRateLimit,
	},
	{
		edits: [
			{
				find: `export function requireUser(request: Request, response: Response, next: NextFunction): void {
	const token = request.header('authorization')?.replace('Bearer ', '');
	const user = token === undefined ? undefined : db.prepare('SELECT * FROM users WHERE token = ?').get(token);
`,
				path: 'src/middleware/auth.ts',
				replace: `const findByToken = db.prepare('SELECT * FROM users WHERE token = ?');

/** The user a request's bearer token names, if any. */
export function findUser(request: Request): unknown {
	const token = /^Bearer (.+)$/u.exec(request.header('authorization') ?? '')?.[1];
	return token === undefined ? undefined : findByToken.get(token);
}

export function requireUser(request: Request, response: Response, next: NextFunction): void {
	const user = findUser(request);
`,
			},
		],
		reads: ['src/middleware/auth.ts'],
		search: 'requireUser',
		task: websiteDemoMessages.swarmTaskAuth,
	},
	{
		edits: [
			{
				find: '',
				path: 'migrations/004_refunds.sql',
				replace: `CREATE TABLE refunds (
	id INTEGER PRIMARY KEY,
	order_id INTEGER NOT NULL REFERENCES orders (id),
	amount INTEGER NOT NULL CHECK (amount > 0),
	reason TEXT,
	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX refunds_order ON refunds (order_id);
`,
			},
		],
		reads: ['migrations/003_orders.sql'],
		search: 'CREATE TABLE',
		task: websiteDemoMessages.swarmTaskMigration,
	},
	{
		edits: [
			{
				find: '',
				path: 'migrations/005_products_name.sql',
				replace: `-- Listing products by name read the whole table.
CREATE INDEX products_name ON products (name);
`,
			},
		],
		reads: ['src/routes/products.ts', 'migrations/002_products.sql'],
		search: 'ORDER BY name',
		task: websiteDemoMessages.swarmTaskSlowQuery,
	},
];

const SHOP_WEB_TASKS: readonly SwarmTask[] = [
	{
		edits: [
			{
				find: `.summary {
	border-top: 1px solid #e5e7eb;
`,
				path: 'src/components/Cart.module.css',
				replace: `.summary {
	border-top: 1px solid #9ca3af;
	color: #111827;
`,
			},
		],
		reads: ['src/components/Cart.module.css', 'src/components/Cart.tsx'],
		search: '#e5e7eb',
		task: websiteDemoMessages.swarmTaskA11y,
	},
	{
		edits: [
			{
				find: `	if (!response.ok) throw new Error(\`\${path} answered \${response.status}\`);
`,
				path: 'src/api.ts',
				replace: `	if (response.status === 404) throw new Error('We could not find that item. It may have sold out.');
	if (!response.ok) throw new Error('Something went wrong on our side. Try again in a minute.');
`,
			},
		],
		reads: ['src/api.ts'],
		search: 'throw new Error',
		task: websiteDemoMessages.swarmTaskErrors,
	},
	{
		edits: [
			{
				find: '',
				path: 'public/_headers',
				replace: `/images/*
  Cache-Control: public, max-age=31536000, immutable
`,
			},
		],
		reads: ['vite.config.ts', 'index.html'],
		search: 'images',
		task: websiteDemoMessages.swarmTaskCache,
	},
	{
		edits: [
			{
				find: `	it('shows the total of its items', () => {
		render(<Cart items={[{ id: 1, name: 'Mug', price: 12 }]} />);
		expect(screen.getByText('Total: $12.00')).toBeDefined();
`,
				path: 'src/components/Cart.test.tsx',
				replace: `	it('shows the total of its items', async () => {
		render(<Cart items={[{ id: 1, name: 'Mug', price: 12 }]} />);
		expect(await screen.findByText('Total: $12.00')).toBeDefined();
`,
			},
		],
		reads: ['src/components/Cart.test.tsx', 'src/components/Cart.tsx'],
		search: 'getByText',
		task: websiteDemoMessages.swarmTaskFlakyTest,
	},
];

const PAYMENTS_TASKS: readonly SwarmTask[] = [
	{
		edits: [
			{
				find: `require github.com/stripe/stripe-go/v79 v79.12.0
`,
				path: 'go.mod',
				replace: `require github.com/stripe/stripe-go/v81 v81.4.0
`,
			},
		],
		reads: ['go.mod', 'internal/charge/charge.go'],
		search: 'stripe-go',
		task: websiteDemoMessages.swarmTaskSdk,
	},
	{
		edits: [
			{
				find: `import (
	"bytes"
	"net/http"
)

func Send(url string, payload []byte) error {
	response, err := http.Post(url, "application/json", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	return response.Body.Close()
}
`,
				path: 'internal/webhook/sender.go',
				replace: `import (
	"bytes"
	"fmt"
	"net/http"
	"time"
)

const attempts = 3

func Send(url string, payload []byte) error {
	var err error
	for attempt := 1; attempt <= attempts; attempt++ {
		var response *http.Response
		response, err = http.Post(url, "application/json", bytes.NewReader(payload))
		if err == nil {
			response.Body.Close()
			if response.StatusCode < 500 {
				return nil
			}
			err = fmt.Errorf("webhook: %s answered %d", url, response.StatusCode)
		}
		time.Sleep(time.Duration(attempt) * 500 * time.Millisecond)
	}
	return err
}
`,
			},
		],
		reads: ['internal/webhook/sender.go'],
		search: 'http.Post',
		task: websiteDemoMessages.swarmTaskRetry,
	},
	{
		edits: [
			{
				find: `          go-version: '1.23'
      - run: go test ./...
`,
				path: '.github/workflows/test.yml',
				replace: `          go-version: '1.23'
          cache: true
      - run: go test -p 4 ./...
`,
			},
		],
		reads: ['.github/workflows/test.yml'],
		search: 'go test',
		task: websiteDemoMessages.swarmTaskCi,
	},
];

const MOBILE_APP_TASKS: readonly SwarmTask[] = [
	{
		edits: [
			{
				find: `const STEPS = ['Welcome', 'Choose your size', 'Turn on notifications', 'Add a card', 'Done'];
`,
				path: 'src/screens/Onboarding.tsx',
				replace: `const STEPS = ['Welcome', 'Turn on notifications', 'Done'];
`,
			},
		],
		reads: ['src/screens/Onboarding.tsx'],
		search: 'STEPS',
		task: websiteDemoMessages.swarmTaskOnboarding,
	},
	{
		edits: [
			{
				find: `import { Switch, Text, View } from 'react-native';

export function Settings() {
	return (
		<View>
			<Text>Notifications</Text>
			<Switch value />
		</View>
	);
}
`,
				path: 'src/screens/Settings.tsx',
				replace: `import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

export function Settings() {
	const [dark, setDark] = useState(false);
	return (
		<View>
			<Text>Notifications</Text>
			<Switch value />
			<Text>Dark mode</Text>
			<Switch onValueChange={setDark} value={dark} />
		</View>
	);
}
`,
			},
		],
		reads: ['src/screens/Settings.tsx', 'src/Screens.tsx'],
		search: 'Switch',
		task: websiteDemoMessages.swarmTaskDarkMode,
	},
];

const DOCS_TASKS: readonly SwarmTask[] = [
	{
		edits: [
			{
				find: '',
				path: 'releases/0.5.md',
				replace: `# 0.5

- Orders come in pages: pass \`limit\` and \`offset\`.
- The cart shows two columns on wide screens.
- Webhooks retry up to three times before they give up.
`,
			},
		],
		reads: ['index.md', 'guide/install.md'],
		search: 'Install',
		task: websiteDemoMessages.swarmTaskReleaseNotes,
	},
	{
		edits: [
			{
				find: '',
				path: 'guide/deploy.md',
				replace: `# Deploy

1. Merge to \`main\`. CI runs the tests and builds the image.
2. Tag the commit: \`git tag v0.5.0 && git push --tags\`.
3. Watch the rollout in the dashboard, and roll back with \`fly releases rollback\`.
`,
			},
			{
				find: `- [Workspaces](guide/workspaces.md)
`,
				path: 'index.md',
				replace: `- [Workspaces](guide/workspaces.md)
- [Deploy](guide/deploy.md)
`,
			},
		],
		reads: ['index.md'],
		search: 'guide/',
		task: websiteDemoMessages.swarmTaskDeploy,
	},
	{
		edits: [
			{
				find: `	themeConfig: {
`,
				path: '.vitepress/config.ts',
				replace: `	themeConfig: {
		search: { provider: 'local' },
`,
			},
		],
		reads: ['.vitepress/config.ts'],
		search: 'themeConfig',
		task: websiteDemoMessages.swarmTaskDocsSearch,
	},
];

/** The scene's repositories, in the order it opens their main checkouts. */
export const SWARM_REPOSITORIES: readonly SwarmRepository[] = [
	{
		benchmark: { command: 'npm run bench', result: 'orders list  x 1,204 ops/sec ±1.2% (was 873)' },
		name: 'shop-api',
		seed: SHOP_API,
		tasks: SHOP_API_TASKS,
		worktrees: ['pagination', 'rate-limit', 'refunds', 'auth-cleanup'],
	},
	{
		benchmark: {
			command: 'npm run bench',
			result: 'cart render  x 18,420 ops/sec ±0.8% (was 13,310)',
		},
		name: 'shop-web',
		seed: SHOP_WEB,
		tasks: SHOP_WEB_TASKS,
		worktrees: ['dark-mode', 'a11y', 'image-cache', 'checkout-errors'],
	},
	{
		benchmark: {
			command: 'go test -bench=. ./...',
			result: 'BenchmarkCreate-8    52310    22841 ns/op',
		},
		name: 'payments',
		seed: PAYMENTS,
		tasks: PAYMENTS_TASKS,
		worktrees: ['sdk-upgrade', 'webhook-retries', 'ci-cache'],
	},
	{
		benchmark: {
			command: 'npm run bench',
			result: 'onboarding mount  x 2,310 ops/sec ±1.6% (was 1,670)',
		},
		name: 'mobile-app',
		seed: MOBILE_APP,
		tasks: MOBILE_APP_TASKS,
		worktrees: ['onboarding', 'settings-dark-mode', 'push'],
	},
	{
		benchmark: { command: 'npm run build', result: 'build complete in 1.42s.' },
		name: 'docs',
		seed: DOCS,
		tasks: DOCS_TASKS,
		worktrees: ['search', 'release-notes', 'deploy-guide'],
	},
];
