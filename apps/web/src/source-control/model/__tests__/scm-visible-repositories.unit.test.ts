import { describe, expect, it } from 'vitest';

import { DEFAULT_SCM_REPOSITORIES_VIEW_STATE } from '../scm-view-state';
import { showScmRepositories, visibleScmRepositories } from '../scm-visible-repositories';

const ALL = ['/w/a', '/w/b', '/w/c'];
const initial = DEFAULT_SCM_REPOSITORIES_VIEW_STATE;

describe('the repositories Changes shows', () => {
	it('keeps one hidden while it is away, and shows a new one', () => {
		const view = showScmRepositories(initial, ALL, ['/w/b', '/w/c'], 'multiple');
		expect(visibleScmRepositories(['/w/b', '/w/c', '/w/new'], view, 'multiple')).toEqual([
			'/w/b',
			'/w/c',
			'/w/new',
		]);
		const without = showScmRepositories(view, ['/w/b', '/w/c'], ['/w/c', '/w/b'], 'multiple');
		expect(visibleScmRepositories(ALL, without, 'multiple')).toEqual(['/w/c', '/w/b']);
	});

	it('always shows one', () => {
		const view = showScmRepositories(initial, ALL, ['/w/c'], 'multiple');
		expect(visibleScmRepositories(['/w/a', '/w/b'], view, 'multiple')).toEqual(['/w/a']);
		expect(visibleScmRepositories(['/w/a', '/w/b'], view, 'single')).toEqual(['/w/a']);
	});

	it('shows the several chosen before again once one was shown alone', () => {
		const several = showScmRepositories(initial, ALL, ['/w/a', '/w/c'], 'multiple');
		const single = showScmRepositories(several, ALL, ['/w/b'], 'single');
		expect(visibleScmRepositories(ALL, single, 'single')).toEqual(['/w/b']);
		expect(visibleScmRepositories(ALL, single, 'multiple')).toEqual(['/w/a', '/w/c']);
	});
});
