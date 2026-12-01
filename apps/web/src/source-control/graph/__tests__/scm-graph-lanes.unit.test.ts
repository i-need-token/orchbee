import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
	layScmGraph,
	scmGraphColumn,
	type ScmGraphLane,
	type ScmGraphRow,
} from '../scm-graph-lanes';
import { scmGraphDrawing } from '../scm-graph-drawing';
import fixture from './fixtures/vscode-scm-graph.json';

const ColorSchema = z.enum([
	'base',
	'current',
	'lane-1',
	'lane-2',
	'lane-3',
	'lane-4',
	'lane-5',
	'remote',
]);
const TipSchema = z
	.tuple([z.string(), z.string()])
	.transform(([id, commit]) => ({ commit, id }))
	.nullable();
const WordsSchema = z.string().transform((text) => text.split(' ').filter((word) => word !== ''));
const GraphSchema = z.strictObject({
	base: TipSchema,
	colors: z.record(z.string(), ColorSchema.nullable()),
	commits: z.array(z.tuple([z.string(), WordsSchema, WordsSchema])),
	current: TipSchema,
	incoming: z.boolean(),
	mergeBase: z.string().nullable(),
	name: z.string(),
	outgoing: z.boolean(),
	remote: TipSchema,
	rows: z.array(z.unknown()),
});

const laneText = ({ color, id }: ScmGraphLane): string => `${id} ${color}`;

/** A row as the fixture writes VS Code's, with what it draws. */
function rowOf(row: ScmGraphRow<{ readonly id: string }>): unknown {
	const { circles, paths, width } = scmGraphDrawing(row);
	return {
		column: scmGraphColumn(row),
		id: row.id,
		input: row.input.map(laneText),
		kind: row.kind,
		output: row.output.map(laneText),
		parents: row.parents,
		references: row.references.map(({ color, id }) => `${id} ${color ?? '-'}`),
		shapes: [
			...paths.map(({ color, d }) => `${color} 1 ${d}`),
			...circles.map(
				({ center, fill, radius, stroke, strokeWidth }) =>
					`circle ${center} ${radius} ${strokeWidth} ${fill ?? '-'} ${stroke ?? '-'}`,
			),
		],
		width,
	};
}

describe('the graph', () => {
	it.each(z.array(GraphSchema).parse(fixture.graphs))('lays out and draws $name', (graph) => {
		const rows = layScmGraph({
			...graph,
			colors: new Map(Object.entries(graph.colors)),
			commits: graph.commits.map(([id, parents, references]) => ({
				id,
				parents,
				references: references.map((reference) => ({ id: reference })),
			})),
		});
		expect(rows.map(rowOf)).toEqual(graph.rows);
	});
});
