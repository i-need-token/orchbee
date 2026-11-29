# Session switcher

The Session switcher shows this computer's Sessions in a window, switches the window to one, and
creates, renames, stops and deletes one. `session_control` reads the Sessions and makes those
changes for the `session` commands and the switcher alike, so a Session the switcher stops or
deletes ends as `session stop` and `session delete` end it. Rename sets only the display name; a
Session's name is its folder and runtime name and never changes.

Development and test builds offer the switcher, and a release build withholds it; see
[release-withheld surfaces](../README.md#release-withheld-surfaces). Offering it in a release is a
change to `session_control::switcher_offered()` alone.

## Desktop sessions process

The desktop window reaches this computer's Sessions through `orchbee --desktop-sessions`, which its
Main starts once with pipes and keeps for Desktop's life. Like the
[machines process](machines.md#desktop-machines-process), it is an internal pairing of one build,
so its name carries no version and a release may change it. Main starts it with `ORCHBEE_SESSION`
naming the window's Session where Desktop names one, and the process reports the Session its
environment names, which the window shows until the person switches. Every line is one UTF-8 JSON
object ended by LF with `"version": 1`. Main's lines are at most 16 KiB, and a longer one is
discarded up to its LF; a line of another shape is dropped with a diagnostic on standard error, and
answered `refused` with `malformed` when it carried a request number. Its standard input ending
ends it.

| From    | `kind`     | Members                        | Meaning                                                                                                                          |
| ------- | ---------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Process | `started`  | `available`, `session`         | Its first line; `available` is `false` where the build withholds the switcher, and the process exits                             |
| Process | `sessions` | `sessions`                     | Every Session but one being deleted, `default` first and the rest in the order they were made, whenever the list changes         |
| Process | `answer`   | `request`, `outcome`, `reason` | How a request ended: `done`, `refused` with the reason `session` gives, or `failed` with the stage that failed                   |
| Main    | `refresh`  |                                | Read the list again at once, as the menu asks when it opens                                                                      |
| Main    | `request`  | `request`, `intent`            | One change, under a number from 1 to 2⁵³ − 1 that its answer repeats; the process carries requests out side by side as they come |

A Session is its `name`, `label` (its display name, or null), `state` and `terminals` (how many
its Server runs, or null while none answers). `state` is `running`, `starting`, `stopping` or
`stopped`; a Session the read cannot place reads `stopped`, since switching to it starts it and a
start that fails says why. An intent is `create` with `name`, `label` and `copy` (the Session whose
settings and saved machines it copies, or null for the defaults), `rename` with `name` and `label`
(null clears it), `stop` with `name`, or `delete` with `name`.

The process reads every Session about every one and a half seconds without starting one, and at
once when Main asks or a request ends, because Sessions start and stop from processes that tell no
one: `session` commands, a TUI, an Agent. A stop and a deletion run in the process, as `session
stop` and `session delete` run them, rather than through the page's Server connection, because the
switcher acts on Sessions the window does not show. A stop answers once the Session has stopped,
and the Session reads `stopping` meanwhile, even while its Server still answers.
A switch never reaches the process: Main carries it out, as the
[Desktop README](../../desktop/README.md#session-switching) describes.
