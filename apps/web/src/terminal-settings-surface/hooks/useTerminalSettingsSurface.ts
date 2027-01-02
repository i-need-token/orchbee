import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { useTerminalSettings, type TerminalSettingsLanding } from '../../terminal-settings';
import { TERMINAL_SETTING_ENTRIES } from '../constants/terminal-setting-entries';
import type { TERMINAL_SETTINGS_CATEGORIES } from '../constants/terminal-settings-categories';
import { useTerminalSettingsMachines } from './useTerminalSettingsMachines';
import type {
	SettingsChildPageEntry,
	SettingsSurfaceSlots,
} from '../contexts/settings-surface-slots';
import type {
	SettingsReleaseNotesPage,
	TerminalSettingsCategory,
	TerminalSettingsSurfaceProps,
} from '../types/terminal-settings-surface';
import { shownTerminalSettingsCategories } from '../utils/shownTerminalSettingsCategories';

interface TerminalSettingsSurfaceState {
	readonly categories: typeof TERMINAL_SETTINGS_CATEGORIES;
	readonly category: TerminalSettingsCategory;
	/** A child page covers the category's heading and content. */
	readonly childPageOpen: boolean;
	readonly childPageReference: (element: HTMLElement | null) => void;
	readonly contentReference: React.RefObject<HTMLElement | null>;
	readonly dismissBanner: (id: string) => void;
	/** The open child page holds values not yet saved. */
	readonly holdsDraft: () => boolean;
	readonly isBannerDismissed: (id: string) => boolean;
	/** The repository whose page Settings opened on, by the folder of its main checkout. */
	readonly landedRepository: string | null;
	readonly noticeReference: (element: HTMLElement | null) => void;
	readonly onCategorySelect: (category: TerminalSettingsCategory) => void;
	readonly onQueryChange: (query: string) => void;
	readonly onSurfaceKeyDown: React.KeyboardEventHandler<HTMLDivElement>;
	readonly open: boolean;
	readonly query: string;
	readonly releaseNotes: SettingsReleaseNotesPage;
	readonly searchReference: React.RefObject<HTMLInputElement | null>;
	readonly searching: boolean;
	readonly slots: SettingsSurfaceSlots;
}

/** The category of each fixed row, by the row's id, which a landing to a setting opens. */
const SETTING_CATEGORIES: ReadonlyMap<string, TerminalSettingsCategory> = new Map(
	Object.values(TERMINAL_SETTING_ENTRIES).map((entry) => [entry.id, entry.category]),
);

/** The repository whose page `landing` asks for. */
function repositoryOf(landing: TerminalSettingsLanding | null): string | null {
	return landing !== null && typeof landing === 'object' && 'setting' in landing
		? (landing.repository ?? null)
		: null;
}

/** An open child page, and where leaving it returns: the scroll offset and the control it came from. */
interface OpenChildPage {
	readonly entry: SettingsChildPageEntry;
	/** Null where Settings opened on the page itself. */
	readonly opener: Element | null;
	readonly scrollTop: number;
}

/**
 * Page state for the Settings dialog: the open category, the search query, dismissed banners, and
 * the child page an action opened. Escape leaves a child page first, then clears a query, and
 * otherwise returns to where the user was.
 */
export function useTerminalSettingsSurface({
	about,
	controller,
	fileBarOffered = false,
	initialCategory,
	machines,
	macosTerminalInputSettingsController,
	onRequestClose,
	terminalDefaultSettingsControl,
	terminalFeedbackSettingsController,
	terminalInteractionSettingsController,
	terminalLaunchProfileClient,
}: TerminalSettingsSurfaceProps): TerminalSettingsSurfaceState {
	const snapshot = useTerminalSettings(controller);
	const [category, setCategory] = React.useState<TerminalSettingsCategory>(
		initialCategory ?? 'general',
	);
	const [query, setQuery] = React.useState('');
	const [dismissed, setDismissed] = React.useState<ReadonlySet<string>>(() => new Set());
	const searchReference = React.useRef<HTMLInputElement>(null);
	const contentReference = React.useRef<HTMLElement>(null);
	const [childPageHost, setChildPageHost] = React.useState<HTMLElement | null>(null);
	const [noticeHost, setNoticeHost] = React.useState<HTMLElement | null>(null);
	const [childPage, setChildPage] = React.useState<OpenChildPage | null>(null);
	const returning = React.useRef<OpenChildPage | null>(null);
	// The row the latest landing named, a new value each time, which takes focus once it shows.
	const [landingRow, setLandingRow] = React.useState<{ readonly id: string } | null>(null);
	const [releaseNotesShown, setReleaseNotesShown] = React.useState(false);
	const [landedRepository, setLandedRepository] = React.useState<string | null>(null);

	// Settings opens on this page or without it; one left open when it closed does not come back.
	const [wasOpen, setWasOpen] = React.useState(false);
	if (wasOpen !== snapshot.open) {
		setWasOpen(snapshot.open);
		const landed = snapshot.open && snapshot.landing === 'release-notes';
		const repository = snapshot.open ? repositoryOf(snapshot.landing) : null;
		setReleaseNotesShown(landed);
		setLandedRepository(repository);
		if (landed || repository !== null) {
			setCategory(landed ? 'about' : 'worktrees');
			setQuery('');
		}
	}

	const enterChildPage = useMemoizedFn((entry: SettingsChildPageEntry): (() => void) => {
		const content = contentReference.current;
		const focused = content?.ownerDocument.activeElement ?? null;
		const opened: OpenChildPage = {
			entry,
			opener: content?.contains(focused) === true ? focused : null,
			scrollTop: content?.scrollTop ?? 0,
		};
		setChildPage(opened);
		return () => {
			returning.current = opened;
			setChildPage((current) => (current === opened ? null : current));
		};
	});
	// How many places in Settings hold typed values not yet saved.
	const drafts = React.useRef(0);
	const holdDraft = useMemoizedFn((): (() => void) => {
		drafts.current += 1;
		return () => {
			drafts.current -= 1;
		};
	});
	const slots = React.useMemo<SettingsSurfaceSlots>(
		() => ({ childPageHost, enterChildPage, holdDraft, noticeHost }),
		[childPageHost, enterChildPage, holdDraft, noticeHost],
	);

	// A child page opens at its top; going back puts back the list's scroll offset and focus. A page
	// left by switching category or searching has no opener on screen and keeps the new view's top.
	// Going back from a page Settings opened on leaves the focus in search, as any opening does.
	React.useLayoutEffect(() => {
		const content = contentReference.current;
		if (childPage !== null) {
			if (content !== null) content.scrollTop = 0;
			return;
		}
		const left = returning.current;
		returning.current = null;
		if (left?.opener === null && content?.ownerDocument.activeElement === document.body) {
			content.scrollTop = 0;
			searchReference.current?.focus();
		}
		if (left === null || !(left.opener instanceof HTMLElement) || !left.opener.isConnected) return;
		if (content !== null) content.scrollTop = left.scrollTop;
		left.opener.focus({ preventScroll: true });
	}, [childPage]);

	const machinesReported = useTerminalSettingsMachines(machines) !== null;
	const categories = shownTerminalSettingsCategories(
		{
			about,
			fileBarOffered,
			macosTerminalInputSettingsController,
			terminalDefaultSettingsControl,
			terminalFeedbackSettingsController,
			terminalInteractionSettingsController,
			terminalLaunchProfileClient,
		},
		machinesReported,
	);

	// About checks, unless an update already waits there for the person to take.
	const checkThisComputer = useMemoizedFn((): void => {
		if ((about?.offer?.getSnapshot() ?? null) === null) about?.check?.start();
	});
	React.useEffect(() => {
		if (!snapshot.open) return;
		// A theme list returns to the Themes button that opened it, keeping the category and search.
		const landing = snapshot.landing;
		if (landing !== null && typeof landing === 'object' && 'colorTheme' in landing) {
			const control = contentReference.current?.querySelector<HTMLElement>(
				`[data-color-theme-trigger='${landing.colorTheme}']`,
			);
			if (control) {
				// A press outside the list moves focus after this Effect, so the button takes focus
				// once that press has finished.
				const timer = setTimeout(() => control.focus(), 0);
				return () => clearTimeout(timer);
			}
		}
		setQuery('');
		// The page's title takes the focus as it opens.
		if (landing === 'release-notes' || repositoryOf(landing) !== null) return;
		if (landing !== null && typeof landing === 'object' && 'setting' in landing) {
			const settingCategory = SETTING_CATEGORIES.get(landing.setting);
			if (settingCategory !== undefined) {
				// A setting's row takes focus, as a deep link's destination does, never its control.
				setCategory(settingCategory);
				setLandingRow({ id: landing.setting });
				return;
			}
		}
		if (landing === 'keyboard-shortcuts') setCategory('keyboard');
		if (landing === 'machines') setCategory('machines');
		if (landing === 'update-this-computer') {
			setCategory('about');
			checkThisComputer();
		}
		searchReference.current?.focus();
	}, [checkThisComputer, snapshot.landing, snapshot.open]);

	// Once the landing's category shows, its row takes focus and comes into view; a row the window
	// does not show leaves focus in search.
	React.useLayoutEffect(() => {
		if (landingRow === null) return;
		const row = [
			...(contentReference.current?.querySelectorAll<HTMLElement>('[data-setting-id]') ?? []),
		].find((element) => element.dataset['settingId'] === landingRow.id);
		if (row === undefined) searchReference.current?.focus();
		else row.focus();
	}, [landingRow]);

	const onCategorySelect = (nextCategory: TerminalSettingsCategory): void => {
		setCategory(nextCategory);
		setQuery('');
		setReleaseNotesShown(false);
		setLandedRepository(null);
		if (contentReference.current !== null) contentReference.current.scrollTop = 0;
	};

	return {
		categories,
		category: categories.some((definition) => definition.id === category) ? category : 'general',
		childPageOpen: childPage !== null,
		childPageReference: setChildPageHost,
		contentReference,
		dismissBanner: (id) => setDismissed((current) => new Set([...current, id])),
		isBannerDismissed: (id) => dismissed.has(id),
		landedRepository,
		noticeReference: setNoticeHost,
		onCategorySelect,
		onQueryChange: (next) => {
			setQuery(next);
			setReleaseNotesShown(false);
			setLandedRepository(null);
		},
		holdsDraft: () => drafts.current > 0,
		onSurfaceKeyDown: (event) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return;
			event.preventDefault();
			if (childPage !== null) {
				childPage.entry.back();
				return;
			}
			if (query.length > 0) {
				setQuery('');
				searchReference.current?.focus();
				return;
			}
			onRequestClose();
		},
		open: snapshot.open,
		query,
		releaseNotes: {
			leave: () => setReleaseNotesShown(false),
			open: () => setReleaseNotesShown(true),
			shown: releaseNotesShown,
		},
		searchReference,
		searching: query.trim().length > 0,
		slots,
	};
}
