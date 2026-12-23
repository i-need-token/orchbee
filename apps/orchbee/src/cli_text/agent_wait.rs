//! Localized text of `agent wait`: its help, the Agents it ended on with what each answered last or
//! the end of its terminal, and what each did when a deadline ended it.

use super::{HelpDetails, Locale, escape};
use crate::cli_outcome::{Failure, LastAnswer, WaitDisplay, WaitedAgent, WaitedState};
use orchbee_workbench_protocol::PanelAgentState;

pub(super) const HELP_AGENT_WAIT_EN: HelpDetails = HelpDetails::new(
    "orchbee agent wait (<agent>... | --panel <panel> | --terminal <terminal>) [--until <condition>]... [--timeout <ms> | --forever] [--client <id>] [--after-revision <n>] [--format text|json]",
    "Wait until an Agent has finished its turn or asks something, then print its\nstate and what it said: its whole last answer when you are the Agent that started\nit and it is Claude Code, Codex or Antigravity, else the end of its terminal.\n\nSeveral Agents are waited for until all of them have finished at the same time,\nso Agents that write to each other are through with it; one that asks something\nends the wait for all. An Agent that has ended counts as finished there, while a\nwait for it alone fails.\n\nThere is no time limit unless --timeout sets one, 1-86400000 ms (one day);\n--forever says so explicitly. A wait changes nothing, so one that was cut off,\nwith Ctrl+C for example, can be run again. An Orchbee update does not end it: the\nwait looks for the same Agents for up to a minute and goes on from the state they\nshow then.\n\nThe wait also ends, with exit code 7, a few seconds after a message came to you\nthat you could not read before this command has ended: act on it, then wait again.\n\n--until sets the states to wait for and can be repeated; the default is idle,\ndone, blocked. idle means at rest at its prompt, after a finished turn too; done\nmeans a finished turn, whether it succeeded or failed; blocked, or\nneeds-attention, means it asks something. Such a state has to last two seconds,\nsince an Agent may go on with a message that waits for it; working and unknown\ncount at once. canceled, interrupted, ended, fresh, stale and disconnected need\nan Agent that reports its own session.\n\nJSON uses orchbee.agent.wait v1: `answer` holds that last answer or null, and the\nterminal's text is left out. --client adds what one Client shows of the Agent.\n--after-revision takes only what came after that Session revision, also a state\nthat has passed. Both take one Agent.",
);

pub(super) const HELP_AGENT_WAIT_ZH: HelpDetails = HelpDetails::new(
    "orchbee agent wait (<agent>... | --panel <panel> | --terminal <terminal>) [--until <条件>]... [--timeout <毫秒> | --forever] [--client <id>] [--after-revision <n>] [--format text|json]",
    "等到 Agent 完成这一轮或提出问题，然后输出它的状态和它说了什么：如果是你启动的 Claude Code、Codex 或 Antigravity，输出它完整的最后一次回答；否则输出它的终端末尾。\n\n可以同时等多个 Agent：全部在同一时刻都已完成才结束，因此互相发消息的 Agent 此时也已谈完；其中一个提出问题时，整个等待立即结束。等多个时，已退出的 Agent 算作完成；只等它一个时则返回失败。\n\n没有时限，除非用 --timeout 设置 1-86400000 毫秒（一天）；--forever 明确表示不限时。等待不改变任何内容，被中断（例如按 Ctrl+C）后可以重新运行。更新 Orchbee 不会中断等待：最多用一分钟重新找到同一批 Agent，再从它们当时的状态继续。\n\n等待期间有消息发给你，而你要等这条命令结束才能读到它时，等待也会在几秒后结束，退出码为 7：先处理消息，再重新等待。\n\n--until 设置要等的状态，可以重复；默认 idle、done、blocked。idle 表示停在输入框前，刚完成一轮也算；done 表示完成了一轮，无论成功还是失败；blocked（或 needs-attention）表示它提出了问题。这些状态要保持两秒才算数，因为 Agent 可能接着处理一条排队的消息；working 和 unknown 出现即算。canceled、interrupted、ended、fresh、stale、disconnected 只适用于自己上报会话的 Agent。\n\nJSON 使用 orchbee.agent.wait v1：answer 是这个最后回答，没有时为 null，不含终端内容。--client 附加某个客户端对该 Agent 的显示状态；--after-revision 只看该会话修订之后的变化，已经过去的状态也算；两者都只能用于一个 Agent。",
);

impl super::CliText {
    /// What `agent wait` prints of the Agents it ended on.
    pub(crate) fn cli_agents_waited(self, agents: &[WaitedAgent]) -> String {
        let blocks = agents
            .iter()
            .map(|waited| {
                let said = match &waited.answer {
                    Some(answer) => self.last_answer(answer),
                    None => self.cli_agent_screen(&waited.agent),
                };
                let end = if said.is_empty() { "\n" } else { &said };
                format!("{}{end}", self.waited_agent(waited))
            })
            .collect::<Vec<_>>()
            .join("\n");
        let asks = agents
            .iter()
            .find(|waited| waited.state == WaitedState::Is(PanelAgentState::Blocked));
        let said = agents.iter().find(|waited| !waited.agent.screen.is_empty());
        let next = match (self.locale, asks, said) {
            (Locale::EnUs, Some(asks), _) => {
                let address = &asks.agent.address;
                format!(
                    "\nAnswer {address}, for example with `orchbee agent send-keys {address} enter`, then wait again.\n"
                )
            }
            (Locale::ZhCn, Some(asks), _) => {
                let address = &asks.agent.address;
                format!(
                    "\n请回答 {address}，例如 `orchbee agent send-keys {address} enter`，然后重新等待。\n"
                )
            }
            (Locale::EnUs, None, Some(said)) => format!(
                "\nTo read more: orchbee agent read {} --lines 300\n",
                said.agent.address
            ),
            (Locale::ZhCn, None, Some(said)) => format!(
                "\n查看更多：orchbee agent read {} --lines 300\n",
                said.agent.address
            ),
            (_, None, None) => String::new(),
        };
        format!("{blocks}{next}")
    }

    /// What an Agent answered last, set apart from the words around it as its screen is, with the
    /// tabs of the code in it.
    fn last_answer(self, answer: &LastAnswer) -> String {
        let rows = answer
            .text
            .lines()
            .map(|row| {
                let cells = row.split('\t').map(escape::unquoted).collect::<Vec<_>>();
                format!("  {}\n", cells.join("\t"))
            })
            .collect::<String>();
        let omitted = answer.omitted_bytes;
        match (self.locale, omitted) {
            (Locale::EnUs, 0) => format!(" Its last answer:\n\n{rows}"),
            (Locale::ZhCn, 0) => format!("它的最后一次回答：\n\n{rows}"),
            (Locale::EnUs, _) => format!(
                " Its last answer:\n\n{rows}\nThe end of it, {omitted} bytes, is left out. Ask for it in parts or in a file.\n"
            ),
            (Locale::ZhCn, _) => format!(
                "它的最后一次回答：\n\n{rows}\n结尾的 {omitted} 字节没有显示。请让它分几次回答，或写进文件。\n"
            ),
        }
    }

    /// The match of a wait whose Agent no snapshot named.
    pub(crate) fn cli_agent_terminal_wait_matched(self, conditions: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("The Agent is {conditions}.\n"),
            Locale::ZhCn => format!("Agent 的状态：{conditions}。\n"),
        }
    }

    /// The end of a wait for a message to the Agent that runs it.
    pub(super) fn cli_agent_wait_left(self, wait: &WaitDisplay) -> String {
        let agents = self.cli_agents_left(wait);
        match self.locale {
            Locale::EnUs => format!(
                "The wait ended early because a message has come for you. It is next in your conversation, unless you have read it already: act on it, then run this wait again.{agents}\n"
            ),
            Locale::ZhCn => format!(
                "有一条发给你的消息到了，等待因此提前结束。它接下来就会出现在你的对话里（除非你已经读过）：先处理它，再重新运行这个等待。{agents}\n"
            ),
        }
    }

    /// The Agents an ended wait was for, each with what it was last seen to do, after the sentence
    /// that says why the wait ended; nothing where none was seen.
    pub(super) fn cli_agents_left(self, wait: &WaitDisplay) -> String {
        let separator = match self.locale {
            Locale::EnUs => " ",
            Locale::ZhCn => "",
        };
        wait.agents
            .iter()
            .map(|waited| {
                let unreachable = self.cli_agent_unreachable(&waited.agent);
                let unreachable = unreachable.unwrap_or_default();
                format!("{separator}{}{unreachable}", self.waited_agent(waited))
            })
            .collect()
    }

    /// The refusal or end of a wait for one Agent in a terminal that is not there to wait for;
    /// none for any other failure.
    pub(super) fn cli_agent_wait_refusal(self, failure: &Failure, reason: &str) -> Option<String> {
        let agent = failure.agent()?;
        let (address, product) = (&agent.address, &agent.product);
        Some(match (self.locale, reason) {
            (Locale::EnUs, "own-agent") => format!(
                "{address} ({product}) is the Agent that runs this command, so a wait for it would not end. `orchbee agent list` shows the others.\n"
            ),
            (Locale::ZhCn, "own-agent") => format!(
                "{address}（{product}）就是运行本命令的 Agent，等它不会结束。用 `orchbee agent list` 查看其他 Agent。\n"
            ),
            (Locale::EnUs, _) => {
                let screen = self.cli_agent_screen(agent);
                let end = if screen.is_empty() { "\n" } else { &screen };
                format!("{address} ({product}) no longer runs in its terminal.{end}")
            }
            (Locale::ZhCn, _) => {
                let screen = self.cli_agent_screen(agent);
                let end = if screen.is_empty() { "\n" } else { &screen };
                format!("{address}（{product}）已不在它的终端里运行。{end}")
            }
        })
    }

    fn waited_agent(self, waited: &WaitedAgent) -> String {
        let (address, product) = (&waited.agent.address, &waited.agent.product);
        let does = self.waited_state(waited.state);
        match self.locale {
            Locale::EnUs => format!("{address} ({product}) {does}."),
            Locale::ZhCn => format!("{address}（{product}）{does}。"),
        }
    }

    const fn waited_state(self, state: WaitedState) -> &'static str {
        use PanelAgentState::{Blocked, Done, Error, Idle, Opening, Unknown, Working};
        use WaitedState::{Ended, Is, Unseen, Was};
        match (self.locale, state) {
            (Locale::EnUs, Is(Idle)) => "is idle",
            (Locale::ZhCn, Is(Idle)) => "处于空闲",
            (Locale::EnUs, Is(Done)) => "has finished",
            (Locale::ZhCn, Is(Done)) => "已完成",
            (Locale::EnUs, Is(Error)) => "stopped with an error",
            (Locale::ZhCn, Is(Error)) => "因错误停下了",
            (Locale::EnUs, Is(Blocked)) => "waits for an answer in its own terminal",
            (Locale::ZhCn, Is(Blocked)) => "正在自己的终端里等待回答",
            (Locale::EnUs, Is(Working)) => "is working",
            (Locale::ZhCn, Is(Working)) => "正在工作",
            (Locale::EnUs, Is(Opening | Unknown)) => "runs in a state Orchbee cannot tell",
            (Locale::ZhCn, Is(Opening | Unknown)) => "正在运行，但 Orchbee 无法判断它的状态",
            (Locale::EnUs, Was(Blocked)) => "asked something and is working again",
            (Locale::ZhCn, Was(Blocked)) => "提过问，现在又在工作",
            (Locale::EnUs, Was(_)) => "finished a turn and is working again",
            (Locale::ZhCn, Was(_)) => "完成过一轮，现在又在工作",
            (Locale::EnUs, Ended) => "is no longer running",
            (Locale::ZhCn, Ended) => "已不在运行",
            (Locale::EnUs, Unseen) => "has not been seen for a minute",
            (Locale::ZhCn, Unseen) => "已有一分钟看不到它的状态",
        }
    }
}
