//! Delivers the Agent start of every Tab, split, Workspace or Worktree creation that carried one,
//! and every typed start a person asked for in a terminal that already runs, so no Client types
//! it: one candidate per terminal, which types at most one line and publishes at most one
//! `agentStartFailure` on its Presentation. It never types into a running program, reserves a
//! name, or replays a line. The reference is `apps/orchbee-server/docs/agent-start-delivery.md`.
//!
//! # Candidate
//!
//! States, by the Host's launch kind once a read shows it:
//! - `Unread`: no process sample has been read yet.
//! - `Offering`: a creation's marked cmd, or a typed start's marked shell, waits for a prompt worth
//!   the Host's gate to take the line.
//! - `Sending`: the one line is at the Host's prompt gate.
//! - `Watching`: a creation's managed shell, PowerShell, zsh, bash or fish, runs the start as its
//!   first command, or the Host typed the line; the early check reads the terminal until the watch
//!   ends.
//! - `Overtime`: that command still runs past its watch with no process of the provider seen, or a
//!   creation's first message still waits for the Agent; slower reads wait for the Agent or for the
//!   command's end.
//! - `Ending`: the command ended while the message waits, in a terminal that a person typed into.
//! - `Ended`.
//!
//! A creation's command is the first one its shell marks. Its marks say that it runs, which a shell
//! yet to come to it counts as, that it ended, or that the shell ran another line after it. Where
//! they tell nothing, an idle shell stands for its end.
//!
//! Transitions of a creation's candidate, with the launch's acceptance as `accepted`:
//! - `Unread`, a sample with launch kind managed PowerShell, zsh, bash or fish: `Watching` until
//!   `accepted` + 10 s, nothing typed. Marked cmd: `Offering`. Another program: ends
//!   `unsupported-shell`. No launch kind: ends `terminal-too-old`. A read without a sample reads
//!   again; at `accepted` + 30 s it ends with no fact, unless the message waits.
//! - `Offering`, a read that shows Client input or a shell command: ends with no fact, and leaves
//!   the terminal to the person. A read at `accepted` + 30 s or later: ends `prompt-unconfirmed`. A
//!   read the readiness rule admits, no sooner than a refusal's pause: `Sending`. Anything else
//!   reads again in 250 ms.
//! - `Sending`, the Host typed it: `Watching` until 3 s from then. Client input or a shell command
//!   admitted before the send: ends as in `Offering`. A refusal that typed nothing:
//!   `Offering` after 250 ms, or the prompt's quiet period when it was settling, unless that
//!   reaches `accepted` + 30 s, which ends `prompt-unconfirmed`. A Host without the gate: ends
//!   `terminal-too-old`. Any other result: ends with no fact, never sent again.
//! - `Watching`, the command ended: over. Where its marks tell nothing, the shell idle after a
//!   process of the provider was seen, or idle at the end of the watch: over. The command still at
//!   work at the end of the watch with none seen: `Overtime`. The end of the watch otherwise, an
//!   unread sample included: ends with no fact, or `Overtime` while the message waits.
//! - `Overtime`, read every 1 s: a process of the provider: `Watching` until 3 s from then, with it
//!   seen, or on in `Overtime` while the message waits. The command ended, or the shell back at its
//!   own prompt by the readiness rule, so a moment between two of a script's children never counts:
//!   over at that read. Unless the message waits, a read at `accepted` + 3 min, or one without a
//!   sample 30 s after the last read that had one: ends with no fact.
//! - Over: ends `exited` where a process of the provider was seen and `not-found` otherwise; but
//!   `Ending` while the message waits in a terminal that a person typed into.
//! - `Ending`, input since the command ended, or anything that runs in the terminal 2 s after it:
//!   ends with that fact, and leaves the terminal to the person. A process of the provider:
//!   `Watching` until 3 s from then, with it seen. The shell left alone for 2 s: ends with the
//!   fact.
//! - `Watching`, `Overtime` or `Ending`, the shell ran another line: ends, with that fact unless
//!   the line started the Agent, and leaves the terminal to the person. Client input alone refutes
//!   nothing here: it goes into the command that still runs, or into the Agent.
//! - Any state, the Presentation left or rebound, its terminal of the launch's generation stopped
//!   answering, or a guard refused the send before anything was typed: ends with no fact.
//!
//! A typed start's candidate, with its request as `accepted`, differs where its terminal already
//! ran, so that the person who asked is told why nothing was typed:
//! - `Unread`, a sample with any marked launch kind, managed PowerShell, zsh, bash or fish, or
//!   marked cmd: `Offering`. A read without a sample at `accepted` + 10 s: ends
//!   `prompt-unconfirmed`.
//! - `Offering`, a read that shows Client input since the request, or a command running in the
//!   shell: ends `prompt-unconfirmed`. A read at `accepted` + 10 s or later: the same. A read that
//!   shows the shell idle at its prompt, or idle and silent, where only the Host's gate can tell:
//!   `Sending`. A shell command the terminal echoed before the request is no refutation.
//! - `Sending`, a refusal because the prompt still settles or the shell has marked none since its
//!   launch: `Offering` again as a creation's, unless that reaches `accepted` + 10 s. Any other
//!   refusal that typed nothing, or Client input admitted before the send: ends
//!   `prompt-unconfirmed`.
//! - `Watching`, a shell that reports its command still running is not idle yet, whatever its
//!   processes show. Its marks tell nothing of the start's command, since it marked others before,
//!   and no message waits for it, so it never comes to `Ending`.
//! - Its end publishes its fact and touches nothing the terminal's creation left: no first
//!   message, draft, new conversation or catalog row.
//!
//! A terminal carries one candidate at a time: a typed start for a terminal that has one is refused
//! before anything is taken. The Server stopping drops every candidate with nothing typed and no
//! fact.
mod driver;
mod model;
#[cfg(test)]
mod tests;

pub(super) use driver::AgentStartDelivery;
