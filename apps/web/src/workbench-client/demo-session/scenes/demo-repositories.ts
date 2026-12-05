import type { DemoWorldRepository } from '../session';

/** One repository of the simulated machine as its last commit has it. */
export interface DemoRepositorySeed {
	readonly commits: readonly { readonly hash: string; readonly subject: string }[];
	/** Every file by its path inside the checkout. */
	readonly files: ReadonlyMap<string, string>;
	/** How its tests run, and what they print when they pass. */
	readonly test: { readonly command: string; readonly result: string };
}

/** A change an Agent makes to one file: `find` becomes `replace`; an empty `find` writes a new file. */
export interface DemoEdit {
	readonly find: string;
	readonly path: string;
	readonly replace: string;
}

function files(entries: Readonly<Record<string, string>>): ReadonlyMap<string, string> {
	return new Map(Object.entries(entries));
}

/** A checkout of `seed` on `branch`, with nothing changed yet. */
export function demoCheckout(
	seed: DemoRepositorySeed,
	branch: string,
	divergence: { readonly ahead: number; readonly behind: number },
): DemoWorldRepository {
	return {
		ahead: divergence.ahead,
		behind: divergence.behind,
		branch,
		changed: new Map(),
		commits: seed.commits,
		files: seed.files,
	};
}

const ORDERS_ROUTE = `import { Router } from 'express';

import { db } from '../db.js';

export const orders = Router();

orders.get('/', (request, response) => {
	const rows = db
		.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC')
		.all(request.user.id);
	response.json(rows);
});

orders.get('/:id', (request, response) => {
	const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(request.params.id);
	if (order === undefined) return response.status(404).json({ error: 'Order not found' });
	response.json(order);
});

orders.post('/', (request, response) => {
	const { productId, quantity } = request.body;
	const result = db
		.prepare('INSERT INTO orders (customer_id, product_id, quantity) VALUES (?, ?, ?)')
		.run(request.user.id, productId, quantity);
	response.status(201).json({ id: result.lastInsertRowid });
});
`;

export const SHOP_API: DemoRepositorySeed = {
	commits: [
		{ hash: 'a3f9c21', subject: 'Add order totals to the receipt' },
		{ hash: 'e41b7d0', subject: 'List orders by customer' },
		{ hash: '7c2d118', subject: 'Add the products route' },
		{ hash: '19ab3f4', subject: 'Start the shop API' },
	],
	files: files({
		'.gitignore': 'node_modules\ndist\nshop.db\n',
		'README.md': `# shop-api

The API behind the shop: products, orders and the people who place them.

    npm install
    npm run dev

The server listens on http://localhost:3000.
`,
		'migrations/001_users.sql': `CREATE TABLE users (
	id INTEGER PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	token TEXT
);
`,
		'migrations/002_products.sql': `CREATE TABLE products (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	price INTEGER NOT NULL
);
`,
		'migrations/003_orders.sql': `CREATE TABLE orders (
	id INTEGER PRIMARY KEY,
	customer_id INTEGER NOT NULL REFERENCES users (id),
	product_id INTEGER NOT NULL REFERENCES products (id),
	quantity INTEGER NOT NULL,
	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`,
		'package.json': `{
	"name": "shop-api",
	"version": "0.4.0",
	"private": true,
	"type": "module",
	"scripts": {
		"dev": "tsx watch src/server.ts",
		"build": "tsc -p tsconfig.json",
		"test": "vitest run"
	},
	"dependencies": {
		"better-sqlite3": "^11.7.0",
		"express": "^4.21.2"
	},
	"devDependencies": {
		"@types/express": "^5.0.0",
		"tsx": "^4.19.2",
		"typescript": "^5.7.2",
		"vitest": "^2.1.8"
	}
}
`,
		'src/db.ts': `import Database from 'better-sqlite3';

export const db = new Database(process.env.DATABASE ?? 'shop.db');
db.pragma('journal_mode = WAL');
`,
		'src/middleware/auth.ts': `import type { NextFunction, Request, Response } from 'express';

import { db } from '../db.js';

export function requireUser(request: Request, response: Response, next: NextFunction): void {
	const token = request.header('authorization')?.replace('Bearer ', '');
	const user = token === undefined ? undefined : db.prepare('SELECT * FROM users WHERE token = ?').get(token);
	if (user === undefined) {
		response.status(401).json({ error: 'Sign in first' });
		return;
	}
	request.user = user;
	next();
}
`,
		'src/routes/orders.ts': ORDERS_ROUTE,
		'src/routes/products.ts': `import { Router } from 'express';

import { db } from '../db.js';

export const products = Router();

products.get('/', (_request, response) => {
	response.json(db.prepare('SELECT * FROM products ORDER BY name').all());
});

products.get('/:id', (request, response) => {
	const product = db.prepare('SELECT * FROM products WHERE id = ?').get(request.params.id);
	if (product === undefined) return response.status(404).json({ error: 'Product not found' });
	response.json(product);
});
`,
		'src/server.ts': `import express from 'express';

import { requireUser } from './middleware/auth.js';
import { orders } from './routes/orders.js';
import { products } from './routes/products.js';

const app = express();
app.use(express.json());
app.use('/products', products);
app.use('/orders', requireUser, orders);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
	console.log(\`shop-api listening on http://localhost:\${port}\`);
});
`,
		'test/orders.test.ts': `import { describe, expect, it } from 'vitest';

import { signIn } from './helpers.js';

describe('orders', () => {
	it('creates an order', async () => {
		const client = await signIn();
		const response = await client.post('/orders', { productId: 1, quantity: 2 });
		expect(response.status).toBe(201);
	});

	it('lists the orders of the signed-in customer', async () => {
		const client = await signIn();
		const response = await client.get('/orders');
		expect(response.body).toHaveLength(3);
	});
});
`,
		'test/products.test.ts': `import { describe, expect, it } from 'vitest';

import { anonymous } from './helpers.js';

describe('products', () => {
	it('lists the products by name', async () => {
		const response = await anonymous().get('/products');
		expect(response.body.map((product) => product.name)).toEqual(['Mug', 'Poster', 'T-shirt']);
	});
});
`,
		'tsconfig.json': `{
	"compilerOptions": {
		"module": "NodeNext",
		"outDir": "dist",
		"strict": true,
		"target": "ES2022"
	},
	"include": ["src"]
}
`,
	}),
	test: { command: 'npm test', result: 'Tests  8 passed (8)' },
};

/** Claude Code's change in the first scene: the order route checks the quantity first. */
export const VALIDATE_QUANTITY: DemoEdit = {
	find: `	const { productId, quantity } = request.body;
`,
	path: 'src/routes/orders.ts',
	replace: `	const { productId, quantity } = request.body;
	if (!Number.isInteger(quantity) || quantity < 1) {
		return response.status(400).json({ error: 'Quantity must be a positive whole number' });
	}
`,
};

/** The two tests Claude Code adds for its change. */
export const QUANTITY_TESTS: DemoEdit = {
	find: `		expect(response.status).toBe(201);
	});
`,
	path: 'test/orders.test.ts',
	replace: `		expect(response.status).toBe(201);
	});

	it('refuses a quantity of zero', async () => {
		const client = await signIn();
		const response = await client.post('/orders', { productId: 1, quantity: 0 });
		expect(response.status).toBe(400);
	});

	it('refuses a fractional quantity', async () => {
		const client = await signIn();
		const response = await client.post('/orders', { productId: 1, quantity: 1.5 });
		expect(response.status).toBe(400);
	});
`,
};

/** Gemini CLI's new file in the first scene. */
export const ORDERS_DOCS: DemoEdit = {
	find: '',
	path: 'docs/api/orders.md',
	replace: `# Orders

Every orders route needs a signed-in customer: send \`Authorization: Bearer <token>\`.

## GET /orders

The customer's orders, newest first.

## GET /orders/:id

One order, or 404 when there is none with that id.

## POST /orders

Places an order.

    { "productId": 1, "quantity": 2 }

Answers 201 with the new order's id.
`,
};

export const SHOP_WEB: DemoRepositorySeed = {
	commits: [
		{ hash: 'd8e2a17', subject: 'Show the cart total under the items' },
		{ hash: '5b90c4e', subject: 'Add the cart page' },
		{ hash: '0f3a6d2', subject: 'Link product cards to their pages' },
		{ hash: 'c71e905', subject: 'Start the shop front end' },
	],
	files: files({
		'.gitignore': 'node_modules\ndist\n',
		'README.md': `# shop-web

The shop's front end, built with React and Vite.

    npm install
    npm run dev
`,
		'index.html': `<!doctype html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<title>Shop</title>
	</head>
	<body>
		<div id="root"></div>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
`,
		'package.json': `{
	"name": "shop-web",
	"version": "0.6.0",
	"private": true,
	"type": "module",
	"scripts": {
		"dev": "vite",
		"build": "tsc && vite build",
		"test": "vitest run"
	},
	"dependencies": {
		"react": "^19.0.0",
		"react-dom": "^19.0.0"
	},
	"devDependencies": {
		"@vitejs/plugin-react": "^4.3.4",
		"typescript": "^5.7.2",
		"vite": "^6.0.7",
		"vitest": "^2.1.8"
	}
}
`,
		'src/App.tsx': `import { Cart } from './components/Cart';
import { ProductList } from './components/ProductList';

export function App() {
	return (
		<main>
			<ProductList />
			<Cart />
		</main>
	);
}
`,
		'src/api.ts': `export async function getJson<Value>(path: string): Promise<Value> {
	const response = await fetch(\`/api\${path}\`);
	if (!response.ok) throw new Error(\`\${path} answered \${response.status}\`);
	return response.json();
}
`,
		'src/components/Cart.module.css': `.cart {
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.summary {
	border-top: 1px solid #e5e7eb;
	padding-top: 16px;
}
`,
		'src/components/Cart.test.tsx': `import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Cart } from './Cart';

describe('Cart', () => {
	it('shows the total of its items', () => {
		render(<Cart items={[{ id: 1, name: 'Mug', price: 12 }]} />);
		expect(screen.getByText('Total: $12.00')).toBeDefined();
	});
});
`,
		'src/components/Cart.tsx': `import styles from './Cart.module.css';

interface CartItem {
	readonly id: number;
	readonly name: string;
	readonly price: number;
}

export function Cart({ items = [] }: { readonly items?: readonly CartItem[] }) {
	const total = items.reduce((sum, item) => sum + item.price, 0);
	return (
		<section className={styles.cart}>
			<ul>
				{items.map((item) => (
					<li key={item.id}>{item.name}</li>
				))}
			</ul>
			<p className={styles.summary}>Total: \${total.toFixed(2)}</p>
		</section>
	);
}
`,
		'src/components/ProductList.tsx': `import { useEffect, useState } from 'react';

import { getJson } from '../api';

export function ProductList() {
	const [products, setProducts] = useState<{ id: number; name: string }[]>([]);
	useEffect(() => {
		void getJson<{ id: number; name: string }[]>('/products').then(setProducts);
	}, []);
	return (
		<ul>
			{products.map((product) => (
				<li key={product.id}>{product.name}</li>
			))}
		</ul>
	);
}
`,
		'src/main.tsx': `import { createRoot } from 'react-dom/client';

import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
`,
		'vite.config.ts': `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [react()],
	server: { proxy: { '/api': 'http://localhost:3000' } },
});
`,
	}),
	test: { command: 'npm test', result: 'Tests  3 passed (3)' },
};

/** opencode's change in the first scene: the cart becomes a grid on wide screens. */
export const CART_GRID: DemoEdit = {
	find: `.cart {
	display: flex;
	flex-direction: column;
	gap: 16px;
}
`,
	path: 'src/components/Cart.module.css',
	replace: `.cart {
	display: grid;
	grid-template-columns: 1fr;
	gap: 16px;
}

@media (min-width: 960px) {
	.cart {
		grid-template-columns: 2fr 1fr;
		align-items: start;
	}

	.summary {
		position: sticky;
		top: 16px;
	}
}
`,
};

export const DOCS: DemoRepositorySeed = {
	commits: [
		{ hash: '6d41b9e', subject: 'Write the install guide' },
		{ hash: 'b2c07f3', subject: 'Explain how Agents work' },
		{ hash: '8e5a1d0', subject: 'Start the handbook' },
	],
	files: files({
		'.vitepress/config.ts': `import { defineConfig } from 'vitepress';

export default defineConfig({
	title: 'Handbook',
	themeConfig: {
		sidebar: [{ text: 'Guide', items: [{ link: '/guide/install', text: 'Install' }] }],
	},
});
`,
		'README.md': `# Handbook

What the team needs to know, one page per topic. Run \`npm run dev\` to read it locally.
`,
		'guide/agents.md': `# Agents

Every Agent runs in its own terminal. Give each one a single task and a clear way to check it.
`,
		'guide/install.md': `# Install

1. Clone the repostiory and run npm install, then copy .env.example to .env and fill in the databse url.
2. Run npm run dev.

The shop opnes at http://localhost:5173.
`,
		'guide/workspaces.md': `# Workspaces

A Workspace is one checkout. Open a worktree as its own Workspace to work on two branches at once.
`,
		'index.md': `# Handbook

- [Install](guide/install.md)
- [Agents](guide/agents.md)
- [Workspaces](guide/workspaces.md)
`,
		'package.json': `{
	"name": "handbook",
	"private": true,
	"scripts": {
		"dev": "vitepress dev",
		"build": "vitepress build"
	},
	"devDependencies": {
		"vitepress": "^1.5.0"
	}
}
`,
	}),
	test: { command: 'npm run build', result: 'build complete in 2.31s.' },
};

/** Codex's change when a visitor starts it on the install guide. */
export const INSTALL_GUIDE: DemoEdit = {
	find: `1. Clone the repostiory and run npm install, then copy .env.example to .env and fill in the databse url.
2. Run npm run dev.

The shop opnes at http://localhost:5173.
`,
	path: 'guide/install.md',
	replace: `You need Node.js 22 or later; get it from nodejs.org.

1. Clone the repository and run \`npm install\`.
2. Copy \`.env.example\` to \`.env\` and fill in the database URL.
3. Run \`npm run dev\`.

The shop opens at http://localhost:5173.
`,
};

export const PAYMENTS: DemoRepositorySeed = {
	commits: [
		{ hash: '3e8f0a4', subject: 'Retry declined charges once' },
		{ hash: 'a90d5c1', subject: 'Sign webhook payloads' },
		{ hash: '27b6e8f', subject: 'Start the payments service' },
	],
	files: files({
		'.github/workflows/test.yml': `name: test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: '1.23'
      - run: go test ./...
`,
		'README.md': `# payments

Charges cards and tells the shop when a payment settles.

    go run .
`,
		'go.mod': `module example.com/payments

go 1.23

require github.com/stripe/stripe-go/v79 v79.12.0
`,
		'internal/charge/charge.go': `package charge

import (
	"context"
	"errors"
)

var ErrDeclined = errors.New("charge: declined")

type Request struct {
	Amount   int64
	Currency string
	Token    string
}

func Create(ctx context.Context, request Request) (string, error) {
	if request.Amount <= 0 {
		return "", errors.New("charge: amount must be positive")
	}
	return provider.Charge(ctx, request)
}
`,
		'internal/charge/charge_test.go': `package charge

import (
	"context"
	"testing"
)

func TestCreateRejectsZeroAmount(t *testing.T) {
	if _, err := Create(context.Background(), Request{Amount: 0, Currency: "usd"}); err == nil {
		t.Fatal("expected an error for a zero amount")
	}
}
`,
		'internal/webhook/sender.go': `package webhook

import (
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
		'main.go': `package main

import (
	"log"
	"net/http"
)

func main() {
	http.HandleFunc("/charges", handleCharge)
	log.Println("payments listening on :8081")
	log.Fatal(http.ListenAndServe(":8081", nil))
}
`,
	}),
	test: {
		command: 'go test ./...',
		result: 'ok      example.com/payments/internal/charge    0.412s',
	},
};

export const MOBILE_APP: DemoRepositorySeed = {
	commits: [
		{ hash: 'f05c3b8', subject: 'Remember the last signed-in account' },
		{ hash: '91d2e6a', subject: 'Add the settings screen' },
		{ hash: '4a7f2c9', subject: 'Start the shop app' },
	],
	files: files({
		'App.tsx': `import { NavigationContainer } from '@react-navigation/native';

import { Screens } from './src/Screens';

export default function App() {
	return (
		<NavigationContainer>
			<Screens />
		</NavigationContainer>
	);
}
`,
		'README.md': `# mobile-app

The shop on iOS and Android, built with Expo.

    npm install
    npx expo start
`,
		'app.json': `{
	"expo": {
		"name": "Shop",
		"slug": "shop",
		"version": "1.8.0"
	}
}
`,
		'package.json': `{
	"name": "mobile-app",
	"version": "1.8.0",
	"private": true,
	"scripts": {
		"start": "expo start",
		"test": "jest"
	},
	"dependencies": {
		"@react-navigation/native": "^7.0.14",
		"expo": "~52.0.25",
		"react-native": "0.76.6"
	}
}
`,
		'src/Screens.tsx': `import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { Onboarding } from './screens/Onboarding';
import { Settings } from './screens/Settings';

const Stack = createNativeStackNavigator();

export function Screens() {
	return (
		<Stack.Navigator>
			<Stack.Screen component={Onboarding} name="Onboarding" />
			<Stack.Screen component={Settings} name="Settings" />
		</Stack.Navigator>
	);
}
`,
		'src/screens/Onboarding.tsx': `import { Button, Text, View } from 'react-native';

const STEPS = ['Welcome', 'Choose your size', 'Turn on notifications', 'Add a card', 'Done'];

export function Onboarding({ navigation }) {
	return (
		<View>
			{STEPS.map((step) => (
				<Text key={step}>{step}</Text>
			))}
			<Button onPress={() => navigation.navigate('Settings')} title="Continue" />
		</View>
	);
}
`,
		'src/screens/Settings.tsx': `import { Switch, Text, View } from 'react-native';

export function Settings() {
	return (
		<View>
			<Text>Notifications</Text>
			<Switch value />
		</View>
	);
}
`,
	}),
	test: { command: 'npm test', result: 'Tests: 14 passed, 14 total' },
};
