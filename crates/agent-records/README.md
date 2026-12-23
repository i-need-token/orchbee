# Agent records

`orchbee-agent-records` reads what Claude Code, Codex and Antigravity CLI keep on their own machine
of the conversations they hold: which conversation a running Agent has open, the record it writes,
and the last answer in that record. `orchbee-server` finds a run's conversation with it, to reopen
it after a restart and to name its record to a Client that shows it. `orchbee-files` reads the last
answer of a run with it, on the machine where the Agent runs. The two run on different machines and
have to find the same record, which is why the readers are one crate.

These files belong to the Agents, which change their form without notice, and hold a person's work.
So nothing here writes or keeps anything of them, every read is bounded, and what is missing, larger
than expected, malformed or ambiguous names nothing. A caller that gets nothing goes on without it.
Where two runs of one Agent share a folder and nothing tells them apart, no conversation is named
rather than one guessed.

## The last answer

The last answer is the message that ended the last turn, as the Agent wrote it. A turn that still
runs, was stopped or failed has none, and the answer of an earlier turn is never given in its place:
whoever asked for the result of the last one would take it for that. An Agent's sub-agents write
beside it, and their messages never count.

| Agent           | Its turn has ended when                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| Claude Code     | the last message of the conversation is its own, ends the turn by itself, and is not an API error it wrote down |
| Codex           | `task_complete` names the last message of the turn without an error, and no turn started after it               |
| Antigravity CLI | the last step, leaving checkpoints out, is a response with a text and no tool call                              |

A record grows to many megabytes, so it is read backwards from its end, and only as far as the last
turn takes.

## Commands

```sh
cargo test -p orchbee-agent-records --locked
```
