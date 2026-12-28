import { agentConversationPageMessages, type MessageDescriptor } from '@orchbee/i18n';

const messages = agentConversationPageMessages;

/** What Antigravity CLI says where a sign-in, or the code a person gave for it, did not go through. */
export const SIGN_IN_TROUBLES: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^(?:Invalid authorization code|Invalid callback URL)\./u, messages.signInWrongCode],
	[/^Authorization state mismatch\./u, messages.signInOldCode],
	[/^Google sign-in was canceled or access was denied\b/u, messages.signInDenied],
	[/^Please enter the authorization code\.$/u, messages.signInNoCode],
];

/** What it says while a sign-in, or the end of one, goes on by itself. */
export const SIGN_IN_STEPS: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^Cancelling sign-in\b/u, messages.signInCancelling],
	[/^Signing in\b/u, messages.signInGoing],
];

/** What it says from the moment a person chose how to sign in until they are. */
export const SIGN_IN_TEXTS: readonly (readonly [RegExp, MessageDescriptor])[] = [
	...SIGN_IN_TROUBLES,
	[/^(?:Open the URL below|Waiting for you to sign in) in your browser\b/u, messages.signInPage],
	...SIGN_IN_STEPS,
];
