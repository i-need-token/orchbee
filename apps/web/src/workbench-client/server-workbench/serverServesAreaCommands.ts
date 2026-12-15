/**
 * Whether the Session serves the Area commands: a Panel content's own move and close, a merge of a
 * floating Area, file contents, and the `float` and `content` forms of the Panel commands. Only a
 * Session whose `client-server` handshake answer lists `workbench-areas` serves them, and no Server
 * offers it yet, so none does: the window sends none of them and offers none of what needs them.
 */
export function serverServesAreaCommands(_negotiated: readonly string[] | null): boolean {
	return false;
}
