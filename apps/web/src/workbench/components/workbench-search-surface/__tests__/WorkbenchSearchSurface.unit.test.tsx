// @vitest-environment jsdom

import {
	ActionRuntime,
	defineAction,
	noActionInput,
	type ActionInputValidation,
	type ActionScope,
} from '@orchbee/actions';
import { OrchbeeI18nProvider, workbenchMessages } from '@orchbee/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WORKBENCH_SEARCH_FILTERS } from '../../../types/workbench-search';
import {
	createWorkbenchSearchState,
	transitionWorkbenchSearch,
} from '../model/workbench-search-state';
import type {
	WorkbenchSearchProvider,
	WorkbenchSearchProviderArgumentPicker,
	WorkbenchSearchProviderArgumentRead,
	WorkbenchSearchProviderSection,
} from '../../../types/workbench-search-provider';
import { WorkbenchSearchSurface } from '../WorkbenchSearchSurface';

interface SearchHarnessProps {
	readonly argumentPickerForAction?:
		| ((actionId: string) => WorkbenchSearchProviderArgumentPicker | undefined)
		| undefined;
	readonly filter?: 'actions' | 'all';
	readonly providers?: readonly WorkbenchSearchProvider[] | undefined;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}

function SearchHarness({
	argumentPickerForAction,
	filter = 'actions',
	providers,
	runtime,
	scope,
}: SearchHarnessProps): React.ReactNode {
	const [state, update] = React.useReducer(transitionWorkbenchSearch, undefined, () =>
		transitionWorkbenchSearch(createWorkbenchSearchState(), {
			filter,
			type: 'open',
		}),
	);
	return state.kind === 'closed' ? null : (
		<WorkbenchSearchSurface
			actionRuntime={runtime}
			actionScope={scope}
			argumentPickerForAction={argumentPickerForAction}
			entryFilterOf={() => null}
			filters={WORKBENCH_SEARCH_FILTERS}
			focusScopeId={null}
			platform='standard'
			providers={providers}
			recent={[]}
			reportActionOutcome={(_source, start) => start()}
			shortcutLabelForAction={() => undefined}
			state={state}
			update={update}
			onChosen={noop}
		/>
	);
}

function createProvider(
	sections: () =>
		| readonly WorkbenchSearchProviderSection[]
		| Promise<readonly WorkbenchSearchProviderSection[]>,
): WorkbenchSearchProvider {
	return {
		filters: ['all'],
		getDefaultSections: sections,
		id: 'remote',
		kind: 'agents',
		label: 'Remote commands',
		resultLimit: 5,
		search: sections,
	};
}

function noop(): void {}

interface PendingRead {
	readonly reject: (reason: unknown) => void;
	readonly resolve: (read: WorkbenchSearchProviderArgumentRead) => void;
	readonly signal: AbortSignal;
}

/** An Action whose one choice comes from a picker that reads when it opens. */
function renderReadPicker() {
	const reads: PendingRead[] = [];
	const chosen = vi.fn<(value: string) => void>();
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	runtime.register(
		scope,
		defineAction({
			category: { id: 'projects', title: workbenchMessages.actionCategoryProjects },
			execution: { concurrency: 'parallel', concurrencyKey: () => 'pick', mode: 'foreground' },
			getAvailability: () => ({ kind: 'enabled' }),
			getDiscoveryAvailability: () => ({ kind: 'enabled' }),
			handler: {
				execute: (_context, input) => {
					chosen(input.value);
					return { kind: 'completed' };
				},
			},
			id: 'test.pick',
			input: {
				name: 'PickInput',
				parse: (input: unknown) =>
					typeof input === 'object' &&
					input !== null &&
					'value' in input &&
					typeof input.value === 'string'
						? { data: { value: input.value }, success: true }
						: { code: 'expected-pick-input', success: false },
			},
			title: workbenchMessages.branchOpen,
		}),
	);
	const picker: WorkbenchSearchProviderArgumentPicker = {
		kind: 'read',
		placeholder: 'Search checkouts…',
		prompt: 'Choose a checkout',
		read: (signal) =>
			new Promise((resolve, reject) => {
				reads.push({ reject, resolve, signal });
			}),
		readFailed: 'Checkouts unavailable',
		reading: 'Reading repository…',
	};
	const rendered = render(
		<OrchbeeI18nProvider locale='en-US'>
			<SearchHarness
				argumentPickerForAction={(actionId) => (actionId === 'test.pick' ? picker : undefined)}
				runtime={runtime}
				scope={scope}
			/>
		</OrchbeeI18nProvider>,
	);
	return { chosen, reads, unmount: rendered.unmount };
}

/** A line of words in the list, which no key or pointer can choose. */
async function expectLine(text: string): Promise<void> {
	await waitFor(() => expect(screen.getByText(text)).toBeDefined());
	expect(screen.queryAllByRole('option')).toHaveLength(0);
}

afterEach(() => cleanup());

describe('WorkbenchSearchSurface', () => {
	it('keeps the keys in the field as a click or Tab changes the filter', async () => {
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workbench');
		render(
			<OrchbeeI18nProvider locale='en-US'>
				<SearchHarness runtime={runtime} scope={scope} />
			</OrchbeeI18nProvider>,
		);

		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		const selected = () => screen.getByRole('tab', { selected: true }).textContent;
		expect(document.activeElement).toBe(input);
		fireEvent.change(input, { target: { value: 'set' } });
		const settingsFilter = screen.getByRole('tab', { name: /Settings/u });
		fireEvent.pointerDown(settingsFilter);
		fireEvent.click(settingsFilter);
		expect(document.activeElement).toBe(input);
		expect(selected()).toContain('Settings');

		fireEvent.keyDown(input, { key: 'Tab' });
		expect(selected()).toContain('Files');
		fireEvent.keyDown(input, { key: 'Tab' });
		expect(selected()).toContain('All');
		fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
		expect(selected()).toContain('Files');
		expect(document.activeElement).toBe(input);
		expect((input as HTMLInputElement).value).toBe('set');
	});

	it('keeps focus in the combobox while filtering and running a nested action input', async () => {
		const execute = vi.fn<(choice: string) => void>();
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workbench');
		const choiceInput: ActionInputValidation<{ readonly choice: string }> = {
			name: 'TestChoiceInput',
			parse: (input) =>
				typeof input === 'object' &&
				input !== null &&
				'choice' in input &&
				typeof input.choice === 'string'
					? { success: true, data: { choice: input.choice } }
					: { success: false, code: 'expected-test-choice' },
		};
		runtime.register(
			scope,
			defineAction({
				category: { id: 'view', title: workbenchMessages.actionCategoryView },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'layout',
					mode: 'foreground',
				},
				getDiscoveryAvailability: () => ({ kind: 'enabled' }),
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (_context, input) => {
						execute(input.choice);
						return { kind: 'completed' };
					},
				},
				id: 'test.layout.choose',
				input: choiceInput,
				title: { defaultMessage: 'Choose layout', id: 'test.layout.choose' },
			}),
		);
		render(
			<OrchbeeI18nProvider locale='en-US'>
				<SearchHarness
					argumentPickerForAction={(actionId) =>
						actionId === 'test.layout.choose'
							? {
									kind: 'options',
									options: [
										{ id: 'compact', input: { choice: 'compact' }, keywords: [], label: 'Compact' },
										{ id: 'roomy', input: { choice: 'roomy' }, keywords: [], label: 'Roomy' },
									],
									placeholder: 'Search options…',
									prompt: 'Choose an option for Choose layout',
								}
							: undefined
					}
					runtime={runtime}
					scope={scope}
				/>
			</OrchbeeI18nProvider>,
		);

		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		expect(document.activeElement).toBe(input);
		expect(input.getAttribute('placeholder')).toBe('Search actions…');
		expect(screen.getByRole('tab', { name: 'Actions' }).getAttribute('aria-selected')).toBe('true');

		fireEvent.change(input, { target: { value: 'layout' } });
		expect(screen.getByRole('option', { name: /Choose layout/u })).toBeDefined();
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(input.getAttribute('placeholder')).toBe('Search options…');
		expect(screen.getByText('Choose an option for Choose layout')).toBeDefined();

		fireEvent.click(screen.getByRole('button', { name: 'Back' }));
		await waitFor(() => expect(input.getAttribute('placeholder')).toBe('Search actions…'));
		expect((input as HTMLInputElement).value).toBe('layout');
		expect(document.activeElement).toBe(input);

		fireEvent.keyDown(input, { key: 'Enter' });
		fireEvent.click(screen.getByRole('option', { name: /Roomy/u }));
		await waitFor(() => expect(execute).toHaveBeenCalledWith('roomy'));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('reads a picker once per opening, says why it offers nothing until it can, and drops a read it left', async () => {
		const { chosen, reads } = renderReadPicker();
		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		const enter = async (count: number) => {
			fireEvent.keyDown(input, { key: 'Enter' });
			await waitFor(() => expect(reads).toHaveLength(count));
		};
		const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));
		fireEvent.change(input, { target: { value: 'Open Existing Branch' } });

		await enter(1);
		expect(screen.getByText('Choose a checkout')).toBeDefined();
		await expectLine('Reading repository…');
		back();
		expect(reads[0]?.signal.aborted).toBe(true);
		reads[0]?.resolve({ kind: 'unavailable', label: 'Too late' });

		// A new opening reads again instead of showing what an earlier one learned.
		await enter(2);
		await expectLine('Reading repository…');
		reads[1]?.reject(new Error('lost'));
		await expectLine('Checkouts unavailable');
		expect(screen.queryByText('Too late')).toBeNull();

		back();
		await enter(3);
		reads[2]?.resolve({ kind: 'unavailable', label: 'Not in a Git repository' });
		await expectLine('Not in a Git repository');
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(chosen).not.toHaveBeenCalled();

		back();
		await enter(4);
		reads[3]?.resolve({
			kind: 'options',
			options: [{ id: 'main', input: { value: 'main' }, keywords: [], label: 'main' }],
		});
		fireEvent.click(await screen.findByRole('option', { name: 'main' }));
		await waitFor(() => expect(chosen).toHaveBeenCalledExactlyOnceWith('main'));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('abandons a picker read when Search closes', async () => {
		const { reads, unmount } = renderReadPicker();
		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		fireEvent.change(input, { target: { value: 'Open Existing Branch' } });
		fireEvent.keyDown(input, { key: 'Enter' });
		await waitFor(() => expect(reads).toHaveLength(1));

		unmount();

		expect(reads[0]?.signal.aborted).toBe(true);
	});

	it('renders asynchronous provider progress and invokes the provider-owned Action token', async () => {
		const execute = vi.fn<() => { readonly kind: 'completed' }>(() => ({ kind: 'completed' }));
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workbench');
		const registration = runtime.register(
			scope,
			defineAction({
				category: { id: 'navigation', title: workbenchMessages.actionCategoryNavigation },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'remote',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: { execute },
				id: 'remote.open',
				input: noActionInput,
				title: { defaultMessage: 'Open remote item', id: 'test.remote.open' },
			}),
		);
		const discovered = runtime
			.discover({ scope, source: 'command-surface' })
			.find((result) => result.descriptor.id === 'remote.open');
		if (discovered?.kind !== 'ready') {
			throw new Error('Expected a ready remote Action');
		}
		let resolveSections: (sections: readonly WorkbenchSearchProviderSection[]) => void = noop;
		const sections = new Promise<readonly WorkbenchSearchProviderSection[]>((resolve) => {
			resolveSections = resolve;
		});
		const providers = [createProvider(() => sections)];

		render(
			<OrchbeeI18nProvider locale='en-US'>
				<SearchHarness filter='all' providers={providers} runtime={runtime} scope={scope} />
			</OrchbeeI18nProvider>,
		);

		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		expect(document.activeElement).toBe(input);
		fireEvent.change(input, { target: { value: 'remote' } });
		expect(await screen.findByText('Searching Remote commands…')).toBeDefined();
		resolveSections([
			{
				id: 'remote',
				label: 'Remote',
				order: 80,
				results: [
					{
						availability: { kind: 'enabled' },
						icon: { kind: 'product', name: 'action' },
						id: 'open',
						invocation: { kind: 'ready', prepared: discovered.invocation },
						keywords: ['remote'],
						label: 'Open remote item',
					},
				],
			},
		]);

		const option = await screen.findByRole('option', { name: 'Open remote item' });
		expect(screen.queryByText('Searching Remote commands…')).toBeNull();
		expect(document.activeElement).toBe(input);
		fireEvent.click(option);
		await waitFor(() => expect(execute).toHaveBeenCalledOnce());
		expect(screen.queryByRole('dialog')).toBeNull();
		registration.dispose();
	});

	it('keeps a failed provider local and retries only after explicit user input', async () => {
		let attempt = 0;
		const provider = {
			...createProvider(() => []),
			search: () => {
				attempt += 1;
				return attempt === 1
					? Promise.reject(new Error('offline'))
					: [{ id: 'remote', label: 'Remote', order: 80, results: [] }];
			},
		};
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workbench');

		render(
			<OrchbeeI18nProvider locale='en-US'>
				<SearchHarness filter='all' providers={[provider]} runtime={runtime} scope={scope} />
			</OrchbeeI18nProvider>,
		);
		const input = await screen.findByRole('combobox', { name: 'Search Orchbee' });
		fireEvent.change(input, { target: { value: 'remote' } });

		expect(await screen.findByText("Couldn't search Remote commands.")).toBeDefined();
		expect(attempt).toBe(1);
		fireEvent.click(screen.getByRole('option', { name: 'Retry' }));
		await waitFor(() => expect(attempt).toBe(2));
		await waitFor(() => expect(screen.queryByText("Couldn't search Remote commands.")).toBeNull());
	});
});
