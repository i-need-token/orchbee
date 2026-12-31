import { agentObservationMessages, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as z from 'zod';

import { FIXTURE_INTL } from '../../../__tests__/server-workbench-snapshot';
import {
	formatWorkbenchAgentNoticeBody,
	type WorkbenchAgentNoticePlace,
} from '../formatWorkbenchAgentNoticeBody';

const nameSchema = z.string().nullable().default(null);
const placeSchema = z.number().nullable().default(null);
const corpus = z
	.strictObject({
		cases: z.array(
			z.strictObject({
				expected: z.array(
					z.union([
						z.string(),
						z.strictObject({ panel: z.number() }),
						z.strictObject({ tab: z.number() }),
						z.strictObject({ terminal: z.number() }),
					]),
				),
				name: z.string(),
				place: z.strictObject({
					checkout: nameSchema,
					panelName: nameSchema,
					panelNameRepeats: z.boolean().default(false),
					panelPosition: placeSchema,
					session: nameSchema,
					tabName: nameSchema,
					tabNameRepeats: z.boolean().default(false),
					tabPosition: placeSchema,
					terminal: z
						.strictObject({ name: z.string().nullable(), position: z.number() })
						.nullable()
						.default(null),
					workspace: z.string().default('storefront'),
				}),
			}),
		),
		contractVersion: z.literal(1),
	})
	.parse(
		JSON.parse(
			await readFile(
				new URL(
					'../../../../../../schemas/workbench/v1/agent-notice-bodies-conformance-v1.json',
					import.meta.url,
				),
				'utf8',
			),
		),
	);

type Part = (typeof corpus)['cases'][number]['expected'][number];

/** A part in the window's own words. */
function word(part: Part): string {
	if (typeof part === 'string') return part;
	if ('tab' in part) {
		return FIXTURE_INTL.formatMessage(workbenchTabMessages.positionTitle, {
			position: `${part.tab}`,
		});
	}
	if ('panel' in part) {
		return FIXTURE_INTL.formatMessage(agentObservationMessages.notificationPanel, {
			position: `${part.panel}`,
		});
	}
	return part.terminal === 0
		? FIXTURE_INTL.formatMessage(workbenchMessages.workspaceAgentLocationPrimaryTerminal)
		: FIXTURE_INTL.formatMessage(workbenchMessages.workspaceAgentLocationChildTerminal, {
				position: part.terminal,
			});
}

it.each(corpus.cases)('$name', ({ expected, place }) => {
	const { terminal } = place;
	const shown: WorkbenchAgentNoticePlace['terminal'] =
		terminal === null
			? null
			: {
					name: terminal.name,
					...(terminal.position === 0
						? { kind: 'primary' }
						: { kind: 'child', position: terminal.position }),
				};
	expect(
		formatWorkbenchAgentNoticeBody(FIXTURE_INTL, 'claude', { ...place, terminal: shown }),
	).toBe(expected.map(word).join(' · '));
});
