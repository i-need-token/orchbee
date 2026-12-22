import { useState } from 'react';

import type { AgentPage } from '../../../../../../../../agent-conversation-model';
import { HOOKS_REVIEW } from '../constants/page-titles';
import { samePage } from '../utils/page-words';

/** The list of background tasks, and what one of them printed. */
const TASKS = 'Tasks';
const TASK = 'Task Details';

/** A page the person came through; a form in its place counts as one of its own. */
interface PassedPage {
	readonly form: boolean;
	readonly title: string;
}

const NONE: readonly PassedPage[] = [];

/** The title of a page; the Agent may show it scrolled past its title, or under another one's. */
function titleOf({ rows, title }: AgentPage, last: PassedPage | undefined): string {
	const said = rows[0]?.text.trim() ?? '';
	if (HOOKS_REVIEW.test(said)) return said;
	if (title !== '' || last === undefined) return title;
	// What a task printed shows from its end on as it opens.
	const lists = rows.some(({ kind }) => kind === 'choice');
	return last.title === TASKS && !lists ? TASK : last.title;
}

function trailAfter(
	trail: readonly PassedPage[],
	page: PassedPage,
	stepped: string | null,
): readonly PassedPage[] {
	const last = trail.at(-1);
	if (last === undefined) return [page];
	if (last.title === page.title && last.form === page.form) return trail;
	const at = trail.findIndex(
		(passed) => passed.form === page.form && samePage(passed.title, page.title),
	);
	if (at !== -1) return [...trail.slice(0, at), page];
	// Only the page that shows can be scrolled past its title.
	const left = stepped === last.title || stepped === '';
	return [...(left ? trail : trail.slice(0, -1)), page];
}

/**
 * The pages the person came through to the one that shows, that one last, since the first of them
 * opened: going back to one drops those after it. A page that made way for another by itself, as the
 * list of tasks does for the output of one, is none of them: `stepped` is the title of the page they
 * last did something on, as the Agent showed it.
 */
export function usePageTrail(page: AgentPage, stepped: string | null): readonly PassedPage[] {
	const [trail, setTrail] = useState(NONE);
	const passed = {
		form: page.field?.search === false || page.form.length > 0,
		title: titleOf(page, trail.at(-1)),
	};
	const next = trailAfter(trail, passed, stepped);
	if (next !== trail) setTrail(next);
	return next;
}
