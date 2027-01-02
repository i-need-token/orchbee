// Brings `src/usage/prices.tsv`, the list prices the usage report counts with, up to date with
// models.dev, which keeps the prices the providers publish. A maintainer runs it before a release
// and reads the difference; the product itself never asks for a price.
//
// The list keeps what a price was: a price that changed ends today and the new one follows it, and
// a model its provider no longer offers stays. A date the provider names is better than today's, so
// correct it by hand; a row whose last day has passed is never written again.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const listPath = resolve(import.meta.dirname, '../src/usage/prices.tsv');
const source = (provider) => `https://models.dev/experimental/v2.0/providers/${provider}.json`;
// A provider that also serves the models of others comes after their makers, whose price counts.
const providers = [
	'anthropic',
	'openai',
	'google',
	'xai',
	'moonshotai',
	'zai',
	'minimax',
	'deepseek',
	'mistral',
	'xiaomi',
	'meta',
	'alibaba',
	'stepfun',
];
const columns = [
	'model',
	'until',
	'above',
	'input',
	'write',
	'write-hour',
	'read',
	'output',
	'search',
	'fast',
	'ultrafast',
	'flex',
];
const speeds = { fast: ['priority', 'fast'], ultrafast: ['ultrafast'], flex: ['flex'] };
const none = '-';
const today = new Date().toISOString().slice(0, 10);

const models = parse(await readFile(listPath, 'utf8'));
const listed = new Set();
for (const offered of await Promise.all(providers.map(modelsOf))) {
	for (const [model, { cost, type }] of Object.entries(offered)) {
		if (type !== 'chat' || !priced(cost) || listed.has(model)) continue;
		listed.add(model);
		const now = periods(model, cost);
		const before = models.get(model);
		models.set(model, before === undefined ? now : continued(before, now));
	}
}
await writeFile(listPath, print(models));

async function modelsOf(provider) {
	const response = await fetch(source(provider), { signal: AbortSignal.timeout(30_000) });
	if (!response.ok) throw new Error(`${provider}: models.dev answered ${response.status}`);
	return (await response.json()).models;
}

/** Whether a model reads and writes text for money. */
function priced(cost) {
	return cost?.text?.input?.price > 0 && cost.text.output?.price > 0;
}

/** The periods of `before` that are over, and the ones that hold from today on. */
function continued(before, now) {
	const over = before.filter(({ until }) => until !== none && until <= today);
	const held = before.filter((period) => !over.includes(period));
	const next = now.filter(({ until }) => until === none || until > today);
	if (held.length === 0 || held[0].rows === next[0].rows) return [...over, ...next];
	return [...over, { until: today, rows: held[0].rows }, ...next];
}

/** The prices of one model from its first to its last period, each with its rows as text. */
function periods(model, cost) {
	const days = [...new Set(daysIn(cost))].toSorted();
	return [...days, none].map((until, index) => {
		// Any day of the period stands for all of it.
		const day = until === none ? (days.at(-1) ?? today) : dayBefore(until);
		if (index > 0 && day < days[index - 1]) throw new Error(`${model}: a period without a day`);
		return { until, rows: rows(model, cost, day) };
	});
}

function rows(model, cost, day) {
	const { input, output } = cost.text;
	const bounds = [0, ...(input.overrides ?? []), ...(output.overrides ?? [])].map((override) => {
		const context = override === 0 ? undefined : override.when.context;
		// A single token more or less is not worth a bound of its own.
		return context === undefined ? 0 : (context.gt ?? context.gte);
	});
	return [...new Set(bounds)]
		.toSorted((left, right) => left - right)
		.map((above) => {
			const facts = { date: day, context: above + 1, batch: false };
			const read = { ...input, ...applied(input.overrides, facts) };
			const written = { ...output, ...applied(output.overrides, facts) };
			const scale = factorOf(cost, { ...facts, service_tier: 'standard' });
			const price = (value) => number(value * scale);
			const write = writes(read.cache?.write);
			return [
				above,
				price(read.price),
				price(write.usual ?? read.price),
				price(write.hour ?? write.usual ?? read.price),
				price(read.cache?.read ?? read.price),
				price(written.price),
				number(cost.web_search?.price ?? 0),
				...Object.values(speeds).map((names) => {
					const factors = names.map(
						(name) => factorOf(cost, { ...facts, service_tier: name }) / scale,
					);
					const factor = factors.find((value) => value !== 1);
					return factor === undefined ? none : number(factor);
				}),
			].join('\t');
		})
		.join('\n');
}

/** What it costs to keep a prompt in the cache for its usual time and for an hour. */
function writes(write) {
	if (typeof write !== 'object') return { usual: write };
	return { usual: write['5m'] ?? write['30m'], hour: write['1h'] };
}

/** The last override that holds, as models.dev orders them. */
function applied(overrides, facts) {
	return overrides?.findLast(({ when }) => holds(when, facts) === true);
}

function factorOf(cost, facts) {
	let product = 1;
	for (const { when, factor } of cost.multipliers ?? []) {
		if (holds(when, facts) !== true) continue;
		const text = typeof factor === 'number' ? factor : factor.text;
		product *= typeof text === 'object' ? (text.input?.price ?? 1) : (text ?? 1);
	}
	return product;
}

/** Whether a condition holds; undefined where it asks for what a record does not say. */
function holds(when, facts) {
	const parts = Object.entries(when).map(([name, condition]) => {
		if (name === 'not') return negated(holds(condition, facts));
		if (name === 'any') return negated(every(condition.map((one) => negated(holds(one, facts)))));
		if (name === 'all') return every(condition.map((one) => holds(one, facts)));
		const fact = facts[name];
		if (fact === undefined) return undefined;
		return every(
			Object.entries(condition).map(([operator, value]) => {
				if (operator === 'equals') return fact === value;
				if (operator === 'in') return value.includes(fact);
				if (operator === 'gt') return fact > value;
				if (operator === 'gte') return fact >= value;
				if (operator === 'lt') return fact < value;
				if (operator === 'lte') return fact <= value;
				throw new Error(`models.dev uses the unknown condition ${operator}`);
			}),
		);
	});
	return every(parts);
}

function every(parts) {
	if (parts.includes(false)) return false;
	return parts.includes(undefined) ? undefined : true;
}

function negated(held) {
	return held === undefined ? undefined : !held;
}

/** Every day on which a condition inside `value` changes. */
function daysIn(value) {
	if (typeof value !== 'object' || value === null) return [];
	return Object.entries(value).flatMap(([name, inner]) =>
		name === 'date' ? Object.values(inner) : daysIn(inner),
	);
}

function dayBefore(day) {
	return new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
}

/** A price without the noise of binary fractions. */
function number(value) {
	return String(Number(value.toPrecision(10)));
}

function parse(text) {
	const parsed = new Map();
	for (const line of text.split('\n').slice(2)) {
		if (line === '') continue;
		const [model, until, ...rest] = line.split('\t');
		const known = parsed.get(model) ?? [];
		parsed.set(model, known);
		if (known.at(-1)?.until === until) known.at(-1).rows += `\n${rest.join('\t')}`;
		else known.push({ until, rows: rest.join('\t') });
	}
	return parsed;
}

function print(list) {
	const lines = [...list.entries()]
		.toSorted(([left], [right]) => (left < right ? -1 : 1))
		.flatMap(([model, known]) =>
			known.flatMap(({ until, rows: text }) =>
				text.split('\n').map((row) => `${model}\t${until}\t${row}`),
			),
		);
	return [today, columns.join('\t'), ...lines, ''].join('\n');
}
