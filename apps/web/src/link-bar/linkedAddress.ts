/** An address a link names, by its kind, and the text that copying it gives. */
interface LinkedAddress {
	readonly kind: 'email' | 'web';
	readonly text: string;
}

/** The addresses a `mailto:` link writes to, before what it fills in of the mail. */
const MAIL = /^mailto:(?<addresses>[^?]+)/iu;

/** Percent-encoded text as it reads, or as it stands where it is encoded wrong. */
function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** What a link to `url` names: a mail address, as a person writes it, or a web address, whole. */
export function linkedAddress(url: string): LinkedAddress {
	const addresses = MAIL.exec(url)?.groups?.['addresses'];
	return addresses === undefined
		? { kind: 'web', text: url }
		: { kind: 'email', text: decoded(addresses) };
}
