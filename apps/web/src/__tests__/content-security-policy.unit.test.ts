import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import configuration from '../../rsbuild.config';

const page = z.object({
	html: z.object({
		meta: z.object({ 'content-security-policy': z.object({ content: z.string() }) }),
	}),
});

/** The sources each directive of the page's policy admits. */
function policy(command: 'build' | 'dev'): ReadonlyMap<string, readonly string[]> {
	const { html } = page.parse(configuration({ command, env: command, envMode: command }));
	const directives = html.meta['content-security-policy'].content.split(';');
	return new Map(
		directives.map((directive) => {
			const [name = '', ...sources] = directive.trim().split(/\s+/u);
			return [name, sources];
		}),
	);
}

describe("the page's content security policy", () => {
	it.each(['build', 'dev'] as const)(
		'loads nothing from outside but images over https (%s)',
		(command) => {
			const directives = policy(command);
			// What the page connects to is no part of what it loads.
			const loaded = [...directives].filter(([name]) => name !== 'connect-src');
			// The page makes every address of these kinds itself.
			const own = new Set(['blob:', 'data:']);
			const outside = loaded.flatMap(([name, sources]) =>
				sources
					.filter((source) => !source.startsWith("'") && !own.has(source))
					.map((source) => [name, source]),
			);
			expect(outside).toEqual([['img-src', 'https:']]);
			// Which a kind without a directive of its own follows.
			expect(directives.get('default-src')).toEqual(["'self'"]);
		},
	);
});
