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
//! - `Overtime`: that command still runs past its watch with no process of the provider seen;
//!   slower reads wait for it to start the Agent or return to the prompt.
//! - `Ended`.
//!
//! Transitions of a creation's candidate, with the launch's acceptance as `accepted`:
//! - `Unread`, a sample with launch kind managed PowerShell, zsh, bash or fish: `Watching` until
//!   `accepted` + 10 s, nothing typed. Marked cmd: `Offering`. Another program: ends
//!   `unsupported-shell`. No launch kind: ends `terminal-too-old`. A read without a sample reads
//!   again; at `accepted` + 30 s it ends with no fact.
//! - `Offering`, a read that shows Client input or a shell command: ends with no fact. A read at
//!   `accepted` + 30 s or later: ends `prompt-unconfirmed`. A read the readiness rule admits, no
//!   sooner than a refusal's pause: `Sending`. Anything else reads again in 250 ms.
//! - `Sending`, the Host typed it: `Watching` until 3 s from then. A refusal that typed nothing:
//!   `Offering` after 250 ms, or the prompt's quiet period when it was settling, unless that
//!   reaches `accepted` + 30 s, which ends `prompt-unconfirmed`. A Host without the gate: ends
//!   `terminal-too-old`. Any other result: ends with no fact, never sent again.
//! - `Watching`, the shell idle after a process of the provider was seen: ends `exited`. Idle at
//!   the end of the watch with none seen: ends `not-found`. Busy then with none seen: `Overtime`.
//!   The end of the watch otherwise, an unread sample included: ends with no fact. Client input
//!   and shell commands are not refutations here.
//! - `Overtime`, read every 1 s: a process of the provider: `Watching` until 3 s from then, with
//!   it seen. The shell back at its own prompt, by the readiness rule, so a moment between two of
//!   a script's children never counts: ends `not-found` at that read. A read at `accepted` + 3 min,
//!   or one without a sample 30 s after the last read that had one: ends with no fact. Client
//!   input and shell commands are not refutations here either; the watch only reads.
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
//!   processes show.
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
