# Desktop pages process

The desktop window hosts its Session's web pages through `orchbee --desktop-pages`, which its Main
starts with pipes while the window holds a web page, and ends ten seconds after the last.
Like the [machines process](machines.md#desktop-machines-process), it is an internal pairing of one
build, so its name carries no version and a release may change it. Main starts it with
`ORCHBEE_SESSION` naming the window's Session where Desktop names one, and without an inherited
`ORCHBEE_RUNTIME_SCOPE`. A switch to another Session ends it, and Main starts one for that Session
once the window holds its pages; one that ends on its own starts again while the window still
holds pages, a second later, then twice as long each time up to 30 seconds, until one becomes the
page host.

Once Main names its own process, the process joins the Session's running Server, starting none,
and asks again a second later, then twice as long each time up to eight seconds, until it can. It
attaches as the Session's page host with `workbench.page-host` `attach` (OBWP 91/92) on a State
stream, naming Main's process, so that the Server knows the window runs while that process does. A
refusal, such as `busy` while another Desktop hosts the Session's pages, asks again on a new stream
two seconds later, and a lost connection makes a new one. Main's lines become the Server's requests one at a time, in Main's
order, each answered within ten seconds or given up; a refusal is a diagnostic on standard error,
which names no page's content.

Every line is one UTF-8 JSON object ended by LF with `"version": 1`; a line of another shape,
version or kind is dropped with a diagnostic on standard error and never ends the process. Main's
lines are at most the longest page host request and 64 KiB more, which a screenshot's answer
needs, and a longer one is discarded up to its LF. Its standard input ending ends it once its
requests are answered, within one second.

| From    | `kind`            | Members                                                                     | Meaning                                                                                                                                                                                                                                                                                                                                 |
| ------- | ----------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main    | `desktop`         | `processId`                                                                 | Main's own process, which the process names when it attaches; it connects only after this line                                                                                                                                                                                                                                          |
| Main    | `report`          | `contentId`, `state`, `confirmsLeaving`, `debugConnection`, `peek`, `shows` | What a page of the window is now. Its state, whether it confirms leaving and whether a debug connection is open go as `report` when they change; once it is ready, the address and title it shows (`shows`, `{title, url}`, or null without a page instance) go as `content.web.update` for a content and `update-peek` for a Peek page |
| Main    | `forget`          | `contentId`                                                                 | The content left the window's pages                                                                                                                                                                                                                                                                                                     |
| Main    | `answer`          | `operationId`, `outcome`, `raised`                                          | How a handed-over operation ended; one past the protocol's bounds is answered `failed` with `unavailable`                                                                                                                                                                                                                               |
| Main    | `unloaded`        | `unloadId`, `unloaded`                                                      | Whether the page left for a handed-over unload                                                                                                                                                                                                                                                                                          |
| Main    | `reloaded`        | `reloadId`                                                                  | The page loaded again for a handed-over reload                                                                                                                                                                                                                                                                                          |
| Main    | `register-peek`   | `request`, `clientId`, `url`, `machine`, `profile`, `opener`                | The window opens a Peek, under a number from 1 to 2⁵³ − 1 that the answer repeats; it waits up to ten seconds for the process to become the page host                                                                                                                                                                                   |
| Main    | `end-peek`        | `contentId`                                                                 | A Peek page the Server named ended without entering the layout                                                                                                                                                                                                                                                                          |
| Main    | `profile-cleared` | `profileId`                                                                 | Main cleared the logins of a profile being deleted on every machine; the process sends `browser-profile.delete-complete` while it is the page host                                                                                                                                                                                      |
| Main    | `machines`        | `machines`                                                                  | The remote Machines of the window's pages, by machine ID, once after `desktop` and whenever they change: the process runs the front of each and stops the others'                                                                                                                                                                       |
| Main    | `listen`          | `request`, `machine`, `port`                                                | Open a port on that Machine whose connections reach port `port` of this computer's 127.0.0.1, under a number the answer repeats; it waits up to ten seconds for the process to attach to the machine hub                                                                                                                                |
| Main    | `end-listen`      | `request`                                                                   | Main needs the port of that request no more: the process closes it with its connections                                                                                                                                                                                                                                                 |
| Main    | `detach`          | `reason`                                                                    | The window leaves the Session, `session-switched` or `quitting`, which the Server records; the process attaches no more                                                                                                                                                                                                                 |
| Process | `host`            | `attached`                                                                  | It became the page host, or stopped being it; the Server then ended the Peek pages it named and every operation it handed over                                                                                                                                                                                                          |
| Process | `operation`       | `operationId`, `contentId`, `operator`, `timeoutMs`, `operation`            | An operation the inbox handed over, once                                                                                                                                                                                                                                                                                                |
| Process | `withdraw`        | `operationId`                                                               | The operation left the inbox before Main answered it: Main stops it and answers nothing                                                                                                                                                                                                                                                 |
| Process | `agent-pages`     | `enabled`                                                                   | Whether Agents may use pages, once after each attach and whenever it changes: while they may not, Main closes every debug connection and opens none                                                                                                                                                                                     |
| Process | `profile-clear`   | `profileId`                                                                 | A named profile is being deleted, once after each attach: Main clears its logins and answers `profile-cleared`, trying again later after a failure. A completion the Server does not take asks again with the next inbox                                                                                                                |
| Process | `unload`          | `unloadId`, `contentId`                                                     | Run the page's leave check and unload it                                                                                                                                                                                                                                                                                                |
| Process | `reload`          | `reloadId`, `contentId`                                                     | Load an unloaded page again where the window shows it                                                                                                                                                                                                                                                                                   |
| Process | `peek-registered` | `request`, `contentId`, `profile`                                           | The Server named the Peek's page and settled its profile                                                                                                                                                                                                                                                                                |
| Process | `machine`         | `machine`, `proxy`, `state`                                                 | A named Machine's front and state, whenever either changes: `proxy` is its front's `127.0.0.1:<port>`, or null without one, and `state` is `online`, `too-old` or `unreachable` as below                                                                                                                                                |
| Process | `listening`       | `request`, `port`                                                           | The Machine opened the port asked for: programs there reach it at `port` of their own 127.0.0.1                                                                                                                                                                                                                                         |
| Process | `listen-ended`    | `request`                                                                   | The Machine opened no port, or the port is gone, as with the Machine's connection; Main asks again if it still wants one                                                                                                                                                                                                                |
| Process | `peek-refused`    | `request`                                                                   | The Server named no page, did not answer in time, or the process stopped being the page host first                                                                                                                                                                                                                                      |

`register-peek`, `end-peek`, `peek-registered`, `peek-refused` and a `report` whose `peek` is true
carry the page that a window of 0.1.0-beta.36 or beta.37 shows over its layout, its Peek. Such a
window starts this process of a later release once a package upgrade replaced its files while it ran.
Main writes and expects none of them, and every `report` of its own has `peek` false.

The members of `report`, `answer`, `register-peek`, `operation`, `unload` and `reload` keep the
shapes `workbench.page-host` gives them in the [Workbench protocol](../../../schemas/workbench/README.md).
A title the Workbench keeps has no line breaks or control characters, so each becomes a space, and
it is cut at 512 characters. An address is left out unless it is an absolute `http` or `https` one
or, to a Session that lists `workbench-local-pages`, that of a file. After the process attaches
again, it reports every page again, and the address and title go only when they changed.

## Remote Machines

A page of a remote Machine reaches the network only through that Machine. For each Machine the last
`machines` line names, the process runs the Machine's
[page proxy](../../../crates/machine-hub-client/README.md#page-proxy), a loopback SOCKS5 front, over
one attachment to the machine hub that only watches and opens
[`join`](machines.md#attach-or-start): it starts no hub and no attempt and holds neither, since the
window's [machines process](machines.md#desktop-machines-process) holds the hub while a Machine is
saved. It attaches while a Machine is named or Main asks for a port on one, and closes the
attachment once neither holds; an attachment
that fails or ends is tried again a second later, then twice as long each time up to 30 seconds. A
front starts once the process is attached, stops once its Machine is no longer named or the
attachment ends, and ends with the process.

`state` is `online` while the hub says the Machine is `online` and its front runs, `too-old` while
the hub says it needs an update or its front's last CONNECT was reset `unsupported`, and
`unreachable` otherwise: in any other Machine state, before the hub said one, and while the process
is not attached. A Machine back `online` after its front read `unsupported` gets a new front, so an
update shows. Chromium reports every refused CONNECT alike, so Main follows `state`, never a page's
failure. Main points each partition of a remote Machine at `socks5://<proxy>` with nothing bypassed,
loopback included, before the partition loads anything, and loads a page only while its Machine is
`online`; [Desktop](../../desktop/README.md#web-pages) owns the rest.

The other way, a program in a Machine's terminal reaches a page's debug connection at a
[port of that Machine](../../../crates/machine-hub-client/README.md#machine-port), which the process
holds for Main over the same attachment. The page may be any page of the window, so its own Machine
plays no part. A port ends with the attachment too, and is never opened again by the process.
