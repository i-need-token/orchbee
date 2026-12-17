import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';

import {
	WORKBENCH_ACTION_IDS,
	workbenchBrowserProfileSignInsInput,
	workbenchBrowserProfileSignInsLeaveInput,
	type WorkbenchActionCatalog,
} from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchWebPageLogins, WorkbenchWebPages } from '../types/workbench-web-pages';

interface RegisterBrowserProfileSignInsActionsOptions {
	/**
	 * The pages with these contents as a question names them, the first few by name and the rest
	 * counted; keep it stable across renders.
	 */
	readonly pagesNamed: (contentIds: readonly string[]) => string;
	/** A profile's name as its menu shows it; null for a named one the Session no longer lists. */
	readonly profileName: (profile: WorkbenchWebPageLogins) => string | null;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly webPages: WorkbenchWebPages;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** The named profile is gone. */
const SCOPE_CHANGED: ActionResult<never> = { code: 'scope-changed', kind: 'blocked' };
const NOT_CLEARED: ActionResult<never> = {
	failure: { code: 'sign-ins-not-cleared' },
	kind: 'failed',
};
/** The clears of one profile run one at a time, in the order asked. */
const EXECUTION = {
	concurrency: 'serialize',
	concurrencyKey: ({ profile }: { readonly profile: WorkbenchWebPageLogins }) =>
		profile.kind === 'named' ? `named:${profile.profileId}` : 'default',
	mode: 'foreground',
} as const;

/**
 * Clearing a browser profile's sign-ins on this computer, for every machine, after asking: Default's
 * or a named one's, since Temporary keeps none. Each page that uses the profile first runs its leave
 * check; where one asks before it is left, nothing is cleared, and a question that appears on its own
 * names those pages, whose Leave and Clear clears without the check.
 */
export function registerBrowserProfileSignInsActions({
	pagesNamed,
	profileName,
	reportActionOutcome,
	scope,
	typedRuntime,
	webPages,
}: RegisterBrowserProfileSignInsActionsOptions): readonly ActionDisposable[] {
	const availability = (profile: WorkbenchWebPageLogins): ActionAvailability =>
		profileName(profile) === null ? HIDDEN : ENABLED;
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				confirmation: ({ profile }) => {
					const name = profileName(profile);
					return name === null
						? null
						: {
								confirmLabel: webPageMessages.profileClearConfirm,
								description: webPageMessages.profileClearDescription,
								risk: 'destructive',
								title: { ...webPageMessages.profileClearTitle, values: { name } },
							};
				},
				execution: EXECUTION,
				getAvailability: (_context, { profile }) => availability(profile),
				handler: {
					execute: async (context, { profile }) => {
						if (profileName(profile) === null) return SCOPE_CHANGED;
						context.markCommitted();
						const cleared = await webPages.clearLogins(profile, false);
						if (cleared.kind === 'failed') return NOT_CLEARED;
						if (cleared.kind === 'cleared') return { kind: 'completed' };
						reportActionOutcome(
							context.source,
							() =>
								typedRuntime.execute(
									WORKBENCH_ACTION_IDS.clearBrowserProfileSignInsConfirmed,
									{ contentIds: cleared.contentIds, profile },
									{ scope, source: context.source },
								),
							webPageMessages.profileClearFailed,
						);
						return { kind: 'unchanged' };
					},
				},
				id: WORKBENCH_ACTION_IDS.clearBrowserProfileSignIns,
				input: workbenchBrowserProfileSignInsInput,
				title: webPageMessages.profileClearConfirm,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				confirmation: ({ contentIds, profile }) => {
					const name = profileName(profile);
					if (name === null) return null;
					const count = contentIds.length;
					return {
						appearsOnItsOwn: true,
						confirmLabel: webPageMessages.profileClearLeaveConfirm,
						description: {
							...webPageMessages.profileClearLeaveDescription,
							values: { count, name, pages: pagesNamed(contentIds) },
						},
						risk: 'destructive',
						title: { ...webPageMessages.profileClearLeaveTitle, values: { count } },
					};
				},
				execution: EXECUTION,
				// It names the pages Desktop said ask first, so only the first clear raises it.
				getAvailability: (_context, { profile }) => availability(profile),
				handler: {
					execute: async (context, { profile }) => {
						if (profileName(profile) === null) return SCOPE_CHANGED;
						context.markCommitted();
						const cleared = await webPages.clearLogins(profile, true);
						return cleared.kind === 'cleared' ? { kind: 'completed' } : NOT_CLEARED;
					},
				},
				id: WORKBENCH_ACTION_IDS.clearBrowserProfileSignInsConfirmed,
				input: workbenchBrowserProfileSignInsLeaveInput,
				title: webPageMessages.profileClearLeaveConfirm,
			}),
		),
	];
}
