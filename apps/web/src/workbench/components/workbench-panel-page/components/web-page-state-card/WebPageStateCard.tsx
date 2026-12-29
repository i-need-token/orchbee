import { useOrchbeeIntl, webPageMessages, type MessageDescriptor } from '@orchbee/i18n';
import { Button, Input } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import type {
	WorkbenchWebPageCard,
	WorkbenchWebPageHost,
} from '../../../../types/workbench-web-pages';
import { webPageFilePath } from '../../../../web-pages/webPageFilePath';
import { WebPageCard } from '../../../web-page-card/WebPageCard';
import { describeWebPageSite } from '../../describeWebPageSite';
import { webPageMachineMenu } from '../../webPageMachineMenu';
import { WebPageMachineCard } from './components/web-page-machine-card/WebPageMachineCard';
import styles from './WebPageStateCard.module.css';

interface WebPageStateCardProps {
	readonly card: WorkbenchWebPageCard;
	readonly contentId: string;
	/** Takes the window's focus from the card to the page's place, which holds it for the page. */
	readonly holdFocus: () => void;
	readonly host: WorkbenchWebPageHost;
	/** What the window calls the machine a page on another one reaches the network through. */
	readonly machine: string | undefined;
	/** That machine's identity; `local` for this computer. */
	readonly machineId: string;
	/** The page's Change machine, where the Session changes its machine. */
	readonly machineMenu: WorkbenchActionMenuEntry | undefined;
	readonly onClosePage: () => void;
	/** Whether it is the card of the page's popup, which has no navigation of its own. */
	readonly popup: boolean;
	/** The address the page shows or was going to. */
	readonly url: string | null;
}

/** Each failure a load names, as a browser words the common ones; the rest say it did not load. */
const LOAD_FAILURES: Readonly<Record<string, MessageDescriptor>> = {
	ERR_ADDRESS_UNREACHABLE: webPageMessages.cardUnreachable,
	ERR_BLOCKED_BY_ADMINISTRATOR: webPageMessages.cardBlocked,
	ERR_BLOCKED_BY_CLIENT: webPageMessages.cardBlocked,
	ERR_BLOCKED_BY_RESPONSE: webPageMessages.cardBlocked,
	ERR_CONNECTION_CLOSED: webPageMessages.cardUnreachable,
	ERR_CONNECTION_FAILED: webPageMessages.cardUnreachable,
	ERR_CONNECTION_REFUSED: webPageMessages.cardUnreachable,
	ERR_CONNECTION_RESET: webPageMessages.cardUnreachable,
	ERR_CONNECTION_TIMED_OUT: webPageMessages.cardTimedOut,
	ERR_EMPTY_RESPONSE: webPageMessages.cardNotResponding,
	ERR_FILE_NOT_FOUND: webPageMessages.cardNotFound,
	ERR_INTERNET_DISCONNECTED: webPageMessages.cardOffline,
	ERR_NAME_NOT_RESOLVED: webPageMessages.cardNotFound,
	// What Chromium reports of every address a page's machine could not connect to.
	ERR_SOCKS_CONNECTION_FAILED: webPageMessages.cardUnreachable,
	ERR_TIMED_OUT: webPageMessages.cardTimedOut,
	ERR_TOO_MANY_REDIRECTS: webPageMessages.cardRedirects,
	ERR_UNSAFE_PORT: webPageMessages.cardBlocked,
};

/** The failures where nothing answered at the address, which another machine may reach. */
const UNANSWERED: ReadonlySet<MessageDescriptor | undefined> = new Set([
	webPageMessages.cardNotFound,
	webPageMessages.cardNotResponding,
	webPageMessages.cardTimedOut,
	webPageMessages.cardUnreachable,
]);

/** The host an address names, or the path of the file it is of. */
function hostOf(url: string | null): string {
	if (url === null) return '';
	try {
		return webPageFilePath(url) ?? new URL(url).hostname;
	} catch {
		return url;
	}
}

/**
 * What a page or its popup shows instead of itself, with the way on from it: a failed load with its
 * failure's name and Retry, and Change machine where nothing answered; a certificate the person may
 * accept for the site; a site's sign-in; a page process that ended or stopped answering; a page that
 * closed itself; or a machine that is not connected, or whose Orchbee must be updated before it opens
 * pages, with what its button in Settings › Machines does about it. A popup's card keeps only what
 * answers its site, since only its header closes it.
 */
export function WebPageStateCard({
	card,
	contentId,
	holdFocus,
	host,
	machine,
	machineId,
	machineMenu,
	onClosePage,
	popup,
	url,
}: WebPageStateCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { commands, pages } = host;
	// Before the card's elements leave the document, which would drop the focus they have. A sign-in
	// that leaves unanswered keeps it: the page never gets the rest of what the person types there.
	const signsIn = card.kind === 'authentication';
	React.useLayoutEffect(() => (signsIn ? undefined : holdFocus), [holdFocus, signsIn]);
	const site = describeWebPageSite(intl, url, machine);
	const reload = (label: MessageDescriptor, primary: boolean) => ({
		icon: 'refresh' as const,
		id: 'reload',
		label: intl.formatMessage(label),
		onPress: () => {
			holdFocus();
			commands.run('reload', contentId, 'button');
		},
		primary,
	});
	const menu = webPageMachineMenu(machineMenu);
	const changeMachine =
		menu === null
			? []
			: [{ icon: 'machine' as const, id: 'change-machine', label: menu.label, menu }];
	const closePage = {
		id: 'close-page',
		label: intl.formatMessage(webPageMessages.cardClosePage),
		onPress: onClosePage,
	};
	switch (card.kind) {
		case 'load-failed': {
			const failure = LOAD_FAILURES[card.error];
			return (
				<WebPageCard
					buttons={
						popup
							? []
							: [
									reload(webPageMessages.cardRetry, true),
									...(UNANSWERED.has(failure) ? changeMachine : []),
								]
					}
					details={[{ code: true, id: 'error', text: card.error }]}
					heading={intl.formatMessage(failure ?? webPageMessages.cardFailed, {
						host: hostOf(url),
						site,
					})}
				/>
			);
		}
		case 'certificate':
			return (
				<WebPageCard
					buttons={[
						{
							id: 'continue',
							label: intl.formatMessage(webPageMessages.cardContinueAnyway),
							onPress: () => {
								holdFocus();
								pages.acceptCertificate(contentId, card.promptId);
							},
						},
					]}
					details={[
						{ id: 'detail', text: intl.formatMessage(webPageMessages.cardCertificateDetail) },
						{ code: true, id: 'error', text: card.error },
					]}
					heading={intl.formatMessage(webPageMessages.cardCertificate, {
						site: describeWebPageSite(intl, card.origin, machine),
					})}
				/>
			);
		case 'authentication':
			return (
				<WebPageCard
					buttons={[]}
					heading={intl.formatMessage(webPageMessages.signIn, {
						site: describeWebPageSite(intl, card.origin, machine),
					})}
				>
					<SignInForm
						key={card.promptId}
						takesKeyboard={card.takesKeyboard}
						onAnswer={(credentials) => {
							holdFocus();
							pages.answerAuthentication(contentId, card.promptId, credentials);
						}}
					/>
				</WebPageCard>
			);
		case 'crashed':
			return (
				<WebPageCard
					buttons={popup ? [] : [reload(webPageMessages.reload, true)]}
					heading={intl.formatMessage(webPageMessages.cardCrashed)}
				/>
			);
		case 'unresponsive':
			return (
				<WebPageCard
					buttons={popup ? [] : [reload(webPageMessages.reload, true), closePage]}
					heading={intl.formatMessage(webPageMessages.cardUnresponsive)}
				/>
			);
		case 'closed':
			return (
				<WebPageCard
					buttons={popup ? [] : [reload(webPageMessages.cardReopen, true), closePage]}
					heading={intl.formatMessage(webPageMessages.cardClosed)}
				/>
			);
		case 'machine-too-old':
		case 'machine-unreachable':
			return (
				<WebPageMachineCard
					changeMachine={changeMachine}
					connections={host.machines}
					holdFocus={holdFocus}
					machine={machineId}
					name={machine}
					tooOld={card.kind === 'machine-too-old'}
				/>
			);
	}
}

interface SignInFormProps {
	readonly onAnswer: (
		credentials: { readonly password: string; readonly username: string } | null,
	) => void;
	readonly takesKeyboard: boolean;
}

/**
 * A site's sign-in, as a browser asks for one: a name and a password, which go only to the site. The
 * name takes the keyboard when the person was in the page.
 */
function SignInForm({ onAnswer, takesKeyboard }: SignInFormProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const name = React.useRef<HTMLInputElement>(null);
	React.useEffect(() => {
		if (takesKeyboard) name.current?.focus();
	}, [takesKeyboard]);
	const usernameId = React.useId();
	const passwordId = React.useId();
	const [username, setUsername] = React.useState('');
	const [password, setPassword] = React.useState('');
	return (
		<form
			className={styles['form']}
			onSubmit={(event) => {
				event.preventDefault();
				onAnswer({ password, username });
			}}
		>
			<label className={styles['field']} htmlFor={usernameId}>
				{intl.formatMessage(webPageMessages.signInUsername)}
			</label>
			<Input
				autoComplete='username'
				id={usernameId}
				ref={name}
				size='sm'
				spellCheck={false}
				value={username}
				onChange={(event) => setUsername(event.currentTarget.value)}
			/>
			<label className={styles['field']} htmlFor={passwordId}>
				{intl.formatMessage(webPageMessages.signInPassword)}
			</label>
			<Input
				autoComplete='current-password'
				id={passwordId}
				size='sm'
				type='password'
				value={password}
				onChange={(event) => setPassword(event.currentTarget.value)}
			/>
			<div className={styles['buttons']}>
				<Button size='sm' type='submit' variant='default'>
					{intl.formatMessage(webPageMessages.signInSubmit)}
				</Button>
				<Button size='sm' type='button' variant='outline' onClick={() => onAnswer(null)}>
					{intl.formatMessage(webPageMessages.signInCancel)}
				</Button>
			</div>
		</form>
	);
}
