// @vitest-environment jsdom

import {
	UserLaunchProfileCatalogSchema,
	UserLaunchProfileIdSchema,
	type UserLaunchProfile,
	type UserLaunchProfileCatalog,
	type UserLaunchProfileId,
} from '@orchbee/workbench-client-protocol';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { getByLabelText } from '@testing-library/react';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { chooseSelectOption } from '../../../../__tests__/select-choice';
import type {
	TerminalLaunchProfileClientOperationResult,
	TerminalLaunchProfileClientSnapshot,
	TerminalLaunchProfileControl,
} from '../../../../terminal-launch-profile-control';
import { TerminalLaunchProfileSettings } from '../TerminalLaunchProfileSettings';

beforeAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: true,
	});
});

afterAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: false,
	});
});

/** Takes down what each test mounted, also when the test failed or ran out of time first. */
const mountedHarnesses: (() => Promise<void>)[] = [];

afterEach(async () => {
	for (const dispose of mountedHarnesses.splice(0)) await dispose();
});

// Each step renders the profile list and its editor again: under a second a test alone, but over 9
// seconds on a heavily loaded machine, far over the default five.
describe('TerminalLaunchProfileSettings', { timeout: 30_000 }, () => {
	it('edits a literal custom launch', async () => {
		const harness = await createHarness();
		await act(async () => buttonWithText(harness.container, 'Edit').click());
		expect(
			requiredElement<HTMLInputElement>(harness.container.querySelector('#terminal-profile-name'))
				.required,
		).toBe(false);
		const command = requiredElement<HTMLElement>(
			harness.container.querySelector('#terminal-profile-command'),
		);
		await chooseSelectOption(command, 'Custom executable');
		const executable = requiredElement<HTMLInputElement>(
			harness.container.querySelector('#terminal-profile-executable'),
		);
		await act(async () => {
			setInputValue(executable, '/usr/local/bin/fish');
			executable.dispatchEvent(new Event('input', { bubbles: true }));
		});
		const addArgument = buttonWithText(harness.container, 'Add argument');
		await act(async () => {
			addArgument.click();
			addArgument.click();
		});
		const firstArgument = getByLabelText(harness.container, 'Argument 1');
		const secondArgument = getByLabelText(harness.container, 'Argument 2');
		if (
			!(firstArgument instanceof HTMLInputElement) ||
			!(secondArgument instanceof HTMLInputElement)
		) {
			throw new Error('Expected terminal argument inputs.');
		}
		await act(async () => {
			setInputValue(firstArgument, '--name');
			firstArgument.dispatchEvent(new Event('input', { bubbles: true }));
			setInputValue(secondArgument, 'two words');
			secondArgument.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await act(async () => buttonWithText(harness.container, 'Done').click());
		await vi.waitFor(() =>
			expect(harness.commands.at(-1)).toMatchObject({
				profile: {
					command: {
						arguments: ['--name', 'two words'],
						executable: '/usr/local/bin/fish',
						kind: 'custom-executable',
					},
				},
				type: 'desktop-terminal-launch-profile-update-requested',
			}),
		);
	});

	it('preserves the edited draft when Main cannot commit it', async () => {
		const harness = await createHarness();
		await act(async () => buttonWithText(harness.container, 'Edit').click());
		const command = requiredElement<HTMLElement>(
			harness.container.querySelector('#terminal-profile-command'),
		);
		await chooseSelectOption(command, 'Custom executable');
		const executable = requiredElement<HTMLInputElement>(
			harness.container.querySelector('#terminal-profile-executable'),
		);
		await act(async () => {
			setInputValue(executable, '/usr/local/bin/preserved-draft');
			executable.dispatchEvent(new Event('input', { bubbles: true }));
		});
		harness.client.failNextUpdate();

		await act(async () => buttonWithText(harness.container, 'Done').click());
		await vi.waitFor(() =>
			expect(harness.container.querySelector('[role="alert"]')?.textContent).toContain(
				"Couldn't save",
			),
		);

		expect(
			requiredElement<HTMLInputElement>(
				harness.container.querySelector('#terminal-profile-executable'),
			).value,
		).toBe('/usr/local/bin/preserved-draft');
	});

	it('creates, selects, and explicitly confirms a reset', async () => {
		const harness = await createHarness();
		await act(async () => buttonWithText(harness.container, 'Add profile').click());
		const name = requiredElement<HTMLInputElement>(
			harness.container.querySelector("input[placeholder='Profile name']"),
		);
		await act(async () => {
			setInputValue(name, 'Development');
			name.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await act(async () => buttonWithText(harness.container, 'Add profile').click());
		await vi.waitFor(() => expect(harness.container.textContent).toContain('Development'));
		await act(async () => buttonWithText(harness.container, 'Use as default').click());
		await vi.waitFor(() => {
			expect(harness.commands.at(-1)?.type).toBe(
				'desktop-terminal-launch-profile-default-requested',
			);
		});
		await vi.waitFor(() => expect(harness.container.textContent).toContain('Default'));
		await act(async () => {
			[...harness.container.querySelectorAll<HTMLButtonElement>('button')]
				.find((button) => button.getAttribute('aria-label') === 'Edit: Development')
				?.click();
		});
		expect(buttonWithText(harness.container, 'Delete').disabled).toBe(true);

		await act(async () =>
			requiredElement(
				harness.container.querySelector<HTMLButtonElement>(
					"button[aria-label='Restore default: Launch profiles']",
				),
			).click(),
		);
		expect(harness.container.textContent).toContain('Reset all profiles');
		await act(async () => buttonWithText(harness.container, 'Reset all profiles').click());
		await vi.waitFor(() => expect(harness.container.textContent).not.toContain('Development'));
		expect(harness.commands.at(-1)?.type).toBe('desktop-terminal-launch-profile-reset-requested');
	});

	it('takes no answer from the second click of the double click that asked', async () => {
		const harness = await createHarness();
		await act(async () => buttonWithText(harness.container, 'Add profile').click());
		const name = requiredElement<HTMLInputElement>(
			harness.container.querySelector("input[placeholder='Profile name']"),
		);
		await act(async () => {
			setInputValue(name, 'Development');
			name.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await act(async () => buttonWithText(harness.container, 'Add profile').click());
		await vi.waitFor(() => expect(harness.container.textContent).toContain('Development'));
		await act(async () => {
			[...harness.container.querySelectorAll<HTMLButtonElement>('button')]
				.find((button) => button.getAttribute('aria-label') === 'Edit: Development')
				?.click();
		});
		await act(async () => buttonWithText(harness.container, 'Delete').click());

		const secondClick = new MouseEvent('click', { bubbles: true, detail: 2 });
		await act(async () => {
			buttonWithText(harness.container, 'Delete this profile').dispatchEvent(secondClick);
		});
		expect(harness.container.textContent).toContain('Delete this profile');
		expect(harness.commands.map(({ type }) => type)).not.toContain(
			'desktop-terminal-launch-profile-delete-requested',
		);

		await act(async () => buttonWithText(harness.container, 'Delete this profile').click());
		await vi.waitFor(() =>
			expect(harness.commands.at(-1)?.type).toBe(
				'desktop-terminal-launch-profile-delete-requested',
			),
		);
	});
});

async function createHarness() {
	const client = new TestTerminalLaunchProfileControl();
	const container = document.createElement('div');
	document.body.append(container);
	const root = createRoot(container);
	mountedHarnesses.push(async () => {
		await act(async () => root.unmount());
		container.remove();
	});
	await act(async () => {
		root.render(
			createElement(
				OrchbeeI18nProvider,
				{ locale: 'en-US' },
				createElement(TerminalLaunchProfileSettings, { client, query: '' }),
			),
		);
	});
	return { client, commands: client.commands, container };
}

function builtInCatalog(): UserLaunchProfileCatalog {
	return UserLaunchProfileCatalogSchema.parse({
		defaultProfileId: 'system-default',
		profiles: [
			{
				command: { kind: 'system-shell', login: false },
				id: 'system-default',
				name: null,
			},
		],
		version: 1,
	});
}

interface RecordedCommand {
	readonly profile?: UserLaunchProfile | undefined;
	readonly type:
		| 'desktop-terminal-launch-profile-create-requested'
		| 'desktop-terminal-launch-profile-default-requested'
		| 'desktop-terminal-launch-profile-delete-requested'
		| 'desktop-terminal-launch-profile-reset-requested'
		| 'desktop-terminal-launch-profile-update-requested';
}

class TestTerminalLaunchProfileControl implements TerminalLaunchProfileControl {
	readonly commands: RecordedCommand[] = [];
	readonly #listeners = new Set<() => void>();
	#updateMustFail = false;
	#snapshot: TerminalLaunchProfileClientSnapshot = {
		capabilities: { installedShells: [], loginShell: true },
		catalog: builtInCatalog(),
		failureCode: null,
		pending: false,
		readOnly: false,
		refusal: null,
		source: 'stored',
	};

	createProfile = async (name: string): Promise<TerminalLaunchProfileClientOperationResult> => {
		this.commands.push({ type: 'desktop-terminal-launch-profile-create-requested' });
		const profiles = [
			...this.#snapshot.catalog.profiles,
			{
				command: { kind: 'system-shell', login: false } as const,
				id: UserLaunchProfileIdSchema.parse('profile-created'),
				name,
			},
		];
		return this.#commit({ ...this.#snapshot.catalog, profiles });
	};

	deleteProfile = async (
		profileId: UserLaunchProfileId,
	): Promise<TerminalLaunchProfileClientOperationResult> => {
		this.commands.push({ type: 'desktop-terminal-launch-profile-delete-requested' });
		return this.#commit({
			...this.#snapshot.catalog,
			profiles: this.#snapshot.catalog.profiles.filter((profile) => profile.id !== profileId),
		});
	};

	getSnapshot = (): TerminalLaunchProfileClientSnapshot => this.#snapshot;

	failNextUpdate(): void {
		this.#updateMustFail = true;
	}

	reset = async (): Promise<TerminalLaunchProfileClientOperationResult> => {
		this.commands.push({ type: 'desktop-terminal-launch-profile-reset-requested' });
		return this.#commit(builtInCatalog());
	};

	selectDefault = async (
		profileId: UserLaunchProfileId,
	): Promise<TerminalLaunchProfileClientOperationResult> => {
		this.commands.push({ type: 'desktop-terminal-launch-profile-default-requested' });
		return this.#commit({ ...this.#snapshot.catalog, defaultProfileId: profileId });
	};

	subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	updateProfile = async (
		profile: UserLaunchProfile,
	): Promise<TerminalLaunchProfileClientOperationResult> => {
		this.commands.push({ profile, type: 'desktop-terminal-launch-profile-update-requested' });
		if (this.#updateMustFail) {
			this.#updateMustFail = false;
			this.#snapshot = {
				...this.#snapshot,
				catalog: UserLaunchProfileCatalogSchema.parse(
					JSON.parse(JSON.stringify(this.#snapshot.catalog)),
				),
				failureCode: 'write-failed',
			};
			for (const listener of this.#listeners) listener();
			return { code: 'write-failed', kind: 'failed', snapshot: this.#snapshot };
		}
		return this.#commit({
			...this.#snapshot.catalog,
			profiles: this.#snapshot.catalog.profiles.map((candidate) =>
				candidate.id === profile.id ? profile : candidate,
			),
		});
	};

	#commit(catalog: UserLaunchProfileCatalog): TerminalLaunchProfileClientOperationResult {
		this.#snapshot = { ...this.#snapshot, catalog };
		for (const listener of this.#listeners) listener();
		return { kind: 'completed', snapshot: this.#snapshot };
	}
}

function buttonWithText(container: ParentNode, text: string): HTMLButtonElement {
	return requiredElement(
		[...container.querySelectorAll<HTMLButtonElement>('button')].find(
			(button) => button.textContent?.trim() === text,
		) ?? null,
	);
}

function requiredElement<ElementType extends Element>(element: ElementType | null): ElementType {
	if (element === null) throw new Error('Required test element is missing.');
	return element;
}

function setInputValue(input: HTMLInputElement, value: string): void {
	const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
	setter?.call(input, value);
}
