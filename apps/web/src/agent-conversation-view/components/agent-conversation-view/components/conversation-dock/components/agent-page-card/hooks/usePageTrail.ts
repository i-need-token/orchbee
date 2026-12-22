import { useState } from 'react';

import type { AgentPage } from '../../../../../../../../agent-conversation-model';
import { samePage } from '../utils/page-words';

/** A page the person came through; a form in its place counts as one of its own. */
interface PassedPage {
	readonly form: boolean;
	readonly title: string;
}

const NONE: readonly PassedPage[] = [];

function trailAfter(trail: readonly PassedPage[], page: PassedPage): readonly PassedPage[] {
	const last = trail.at(-1);
	// A page the Agent scrolled past its title is still the one it was.
	if (page.title === '' || (last?.title === page.title && last.form === page.form)) return trail;
	const at = trail.findIndex(
		(passed) => passed.form === page.form && samePage(passed.title, page.title),
	);
	return at === -1 ? [...trail, page] : [...trail.slice(0, at), page];
}

/**
 * The pages on the way to the one that shows, that one last, since the first of them opened: going
 * back to one drops those after it.
 */
export function usePageTrail({ field, title }: AgentPage): readonly PassedPage[] {
	const [trail, setTrail] = useState(NONE);
	const next = trailAfter(trail, { form: field?.search === false, title });
	if (next !== trail) setTrail(next);
	return next;
}
