import type { ClientUpdateProgress } from './client-update-progress';

/** What Update offers now and where it stands, as a host tells it. */
interface ClientUpdateSource {
	readonly getProgress?: (() => ClientUpdateProgress | null) | undefined;
	readonly getSnapshot: () => { readonly kind: string } | null;
}

/**
 * Whether the way to About carries a dot: a newer version is out that nothing has downloaded, as
 * while automatic download is off, and nobody has asked for it yet. Once someone did, or a version
 * is ready, Update has its own sign.
 */
export function marksNewVersion(source: ClientUpdateSource | undefined): boolean {
	return source?.getSnapshot()?.kind === 'available' && (source.getProgress?.() ?? null) === null;
}
