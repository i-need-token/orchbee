/**
 * The environment of the machine helpers Desktop starts, `--desktop-machines` and
 * `--machine-session`: the Client's, naming `session` as `ORCHBEE_SESSION` when Desktop names one,
 * so each helper reaches that Session's saved machines as `--session` reaches its Server. Their
 * entries take no Session argument, and an inherited `ORCHBEE_RUNTIME_SCOPE` would choose first.
 */
export function machineEnvironment(
	environment: NodeJS.ProcessEnv,
	session: string | undefined,
): NodeJS.ProcessEnv {
	if (session === undefined) return environment;
	const named: NodeJS.ProcessEnv = { ...environment, ORCHBEE_SESSION: session };
	delete named['ORCHBEE_RUNTIME_SCOPE'];
	return named;
}
