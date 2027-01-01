# Agent records

`orchbee-agent-records` reads what coding Agents keep on their own machine of the conversations they
hold: which conversation a running Claude Code, Codex or Antigravity CLI has open, the record it
writes, its title, the last answer in it and the one being written now, the earlier conversations of
a folder, what an Antigravity run's log and key bindings say of the run, the person's own commands
for Antigravity CLI and the model its settings name, the session any resumable Agent's run holds
([which files tell it](../../apps/orchbee-server/docs/agent-session-resume.md#process-source)), and
what every answer used. `orchbee-server` calls it for the Agents on its own
computer, and `orchbee-files` for those on the machine it runs on. Both have to find the same record,
which is why the readers are one crate.

What the Server wants to know of an Agent's files again and again is a `Question` with one `Answer`,
put to a `Reader` of its own for this computer and sent to the `orchbee-files` process of any other
machine, which puts it to its own. So nothing about an Agent has to be written twice, and an answer
reads the same wherever the Agent runs. The asker drops an answer from another machine that is none
to its question, or that names what only the asker can know. To have the Server learn something new
from an Agent's files, add a question here; both ends are always of one build.

Every reader is a function of a home folder and a run, or of a conversation's name, and asks the
system only about the processes of that run. Only the sessions of runs are asked for together, since
runs of one Agent are told apart by what each was sent. A run is given as the samples of its terminal
describe it: its process ids with their creation times, its folder, its command line and when Enter was
pressed there. Times are compared with each other only as this machine's clock gives them.

These files belong to the Agents, which change their form without notice, and hold a person's work.
So nothing here writes anything of them, a `Reader` keeps words of a conversation only while somebody
goes on asking for them, every read is bounded, and what is missing, larger than expected, malformed
or ambiguous names nothing. A caller that gets nothing goes on without it.
Where nothing tells two runs of one Agent apart, no conversation is named rather than one guessed.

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

## What the answers used

`usage` gives every answer that a record holds with its time, its model and its tokens. The Agents
count differently, and these rules bring them to one meaning, in which the parts add up to what the
provider charges:

- The five kinds of tokens do not overlap: new input, input written to a cache for five minutes and
  for an hour, input read from a cache, and output. Thinking is a part of the output. Codex and
  Gemini CLI write cached input as a part of the input, and OpenCode and Gemini CLI write thinking
  beside the output.
- An answer has the same key wherever its Agent copied it, so whoever adds up can count it once. What
  makes it one differs: the provider's id of the answer where a record holds one, else what cannot be
  the same for two answers.
- A cost counts only where the Agent wrote one above zero. Zero is what an Agent writes for a model
  it knows no price of. The `cost` of GitHub Copilot is a share of the plan's requests, not money.
- What an Agent asks a model without writing it down is missing, such as the title of a conversation.
  Claude Code's own total was 3 % higher than these in the middle of 115 conversations.
- A number that only stands for a whole conversation is not given as an answer: nobody could tell
  which day or model it belongs to, or whether it was counted before. That leaves out Droid, Crush
  and Goose. Cursor, Kiro and Amp keep no use on the machine at all.

What an account may still use stands at the ends of the records Codex writes, and in what Claude Code
and Antigravity hand over through [a plugin](../../apps/orchbee-worker/README.md#claude-codes-limits)
and [a status line](../../apps/orchbee-worker/README.md#antigravitys-limits) of Orchbee's. `usage`
gives it without reading a record whole, and says which of the numbers told to that status line are
news. It also knows the commands with which the Agents ask their providers themselves, and reads what
those print; running one is the caller's.

OpenCode, Antigravity CLI and others keep databases. `sqlite` reads those files itself, because
SQLite would create a file beside one, take a lock its Agent might wait for, or need a C compiler in
every build. It reads committed changes from the write-ahead log and starts again when the database
changed under it. `sqlite_table` reads the last rows of one table the same way, and again only what
the log gained since, for an answer that is read several times a second while it is written.

To add an Agent, write a module below `usage` that turns its record into answers, and name the Agent
in `UsageAgent`; a name reaches the ledgers people already have, so it never changes. Take the counts
from real records and compare the sums with what the Agent itself reports.

## Commands

```sh
cargo test -p orchbee-agent-records --locked
```
