# Ports and processes

The Server answers `workbench.processes`, the
[session process reads](../../../schemas/workbench/README.md#session-process-reads): what runs in
the Session's terminals on every machine, which of it is a service, and how one of them ends. It
manages no process of its own, sets no limits, and never ends a program outside those terminals.

## Whose program it is

A process belongs to a terminal because the Terminal Host of its machine says so, from what the
system keeps: the Job object on Windows, the session on macOS and Linux, and there the terminal
identity a program that left the session still inherited. What Codex runs in its background server is
in none of these, and the Host finds [the terminal that asked for it](../../terminal-host/docs/runtime-model.md#process-table).
Walking up from a listening process to its terminal was rejected: the shell and script runners
between the two exit first. On a PC with 44 listening ports, four of them dev servers in terminals,
it found none of the four.

A reading joins the Hosts of one machine to this Session's terminals. A program of another Session
there is outside, like any other program, and is never said to be that Session's.

## What a service is

Every port a program of a terminal listens on is a service, unless one of these holds it:

| Holder                                                                               | Why it stays out                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| The Agent, a Model Context Protocol server it runs, or another Agent's program       | The port is how the Agent talks to itself                                                               |
| A browser, its driver, or a program given a remote debugging port, and what they run | Automation opens them by the dozen                                                                      |
| Node's inspector, or a JavaScript runtime on 9229 through 9239                       | An environment variable opens one for every Node program, which no command line shows                   |
| An editor or another desktop application                                             | Its ports are its own                                                                                   |
| A build daemon                                                                       | It outlives the build that started it                                                                   |
| Orchbee's own programs                                                               | A person can do nothing with them here                                                                  |
| A program that serves another port, for a loopback port of 32768 or above            | The system chose it, as for a worker's channel; one that is all a program listens on is still a service |

They are the other holders of a port, with the kind that says which, because a person who finds a
port taken has to learn by whom. A new runtime, browser, application or daemon is a name in
`program.rs`.

A service goes by the outermost process that holds its port, so a server and its workers are one.
Its command and its running time are those of what was typed (`npm run dev`), its program is what
listens (`vite`): the one says which server it is, the other what answers.

On macOS and Linux npm writes the command it was given over its own arguments, and Postgres what each
of its processes is for. A program whose only argument is neither a path nor its own name therefore
goes by that argument.

## What a stop ends

A stop ends the process that holds the port, everything it started, and the parents that were
started only to run it, so `npm run dev` does not stay behind or start its server again. It stops
climbing at a shell that goes on, the Agent, a browser, an application, a daemon or Orchbee, and at
a parent that runs something else as well or is a service itself. Ending only the listening process
was rejected for the script runners it leaves, and ending the terminal's foreground job for what an
Agent runs beside it.

Where the climb reaches the terminal's first program, as in a terminal opened to run one command,
the terminal ends with it, so the request has to say so.

- An end starts from a reading taken after the request, never from the list a person saw, and names
  each process by its identifier and creation time. The Host confirms both on the process itself.
- An Agent that watches its server may start it again. The Server does not prevent that.

## When machines are read

One reader per machine takes a sample every two seconds while a `watch` stream is open or a request
waits, and for ten seconds after, so a page shown again goes on where it was. Otherwise nothing is
read, which is why a report has no history and a processor share needs a second reading. A push from
the Hosts was rejected: the systems announce no listening port, so a Host would have to look all the
time.

A sample goes in the low lane of its Worker connection and a Host answers from its latest finished
one, so terminal input never waits for it. A machine out of reach keeps what it last listed, with
the state that says so.

A process's creation time is by its machine's clock, and a report by this computer's. The Server keeps
the difference it saw at the machine's first sample until it differs by more than three seconds, so a
running time does not shift with how long each answer travelled.

## Other programs

With `others`, one Host per machine also names the holders in no terminal: program, command line,
port and process identifier. Their command keeps the folder of the script it runs, since no terminal
says which worktree it belongs to. Nothing ends one: the Host has no request for it.

## Port forwards

A forward belongs to the Session, not to the Client that asked for it: it stays until somebody ends
it, its machine leaves the Session, or the Session stops. The Session's binding record keeps which
ones there are and their ports here. The Server that follows an update serves them again, and waits
up to 30 seconds for a port its predecessor still holds before it takes another, so an address in
use elsewhere stays right. The listener is the
[machine hub client's](../../../crates/machine-hub-client/README.md#port-forward).

A release build forwards nothing while `orchbee_local_runtime::web_pages_live` is false, because its
machine hubs offer no `tcp` channel; the request is then `unsupported`.
