//! Localized text of messages to Agents: the line in front of a message, which its receiver reads,
//! and what `agent send` reports.

use super::{HelpDetails, Locale};
use crate::cli_outcome::{AgentDisplay, Failure};

pub(super) const HELP_AGENT_SEND_EN: HelpDetails = HelpDetails::new(
    "orchbee agent send (<agent> | --panel <panel> | --terminal <terminal>) (<text> | --file <path> | --stdin) [--format text|json]",
    "Send a message to another Agent of this Session, on any machine. It gets the\nmessage as a new prompt, also while it works. When an Agent runs this command, a\nline in front of the message names that Agent and the command that answers it;\nan answer arrives in its own terminal the same way.\n\nAn Agent that does not run yet, or that asks a question in its terminal, is\nwaited for, up to 30 seconds. While the question stays open nothing is sent:\nanswer it with 'agent send-keys' first. 'agent prompt' types a text exactly as\nit is, such as a slash command.\n\nPut the whole text in one pair of quotes. Use '--file' or '--stdin' for a text\nthat holds quotes or line breaks. JSON uses orchbee.agent.send v1.",
);

pub(super) const HELP_AGENT_SEND_ZH: HelpDetails = HelpDetails::new(
    "orchbee agent send (<agent> | --panel <panel> | --terminal <terminal>) (<text> | --file <path> | --stdin) [--format text|json]",
    "给本会话中的另一个 Agent 发送消息，它在哪台机器上都可以。对方会把它当作一条新提示收到，正在工作时也一样。由 Agent 运行本命令时，消息前会有一行写明是哪个 Agent 发的、用什么命令回复；回复也会这样出现在它自己的终端里。\n\n对方还没有运行，或正在终端里提问时，最多等待 30 秒。提问一直没有回答时不会发送：请先用 'agent send-keys' 回答。要原样输入文字，例如斜杠命令，请用 'agent prompt'。\n\n把整段文字放进一对引号。文字里有引号或换行时，用 '--file' 或 '--stdin'。JSON 使用 orchbee.agent.send v1。",
);

/// The sender of a message, as the line in front of it names the sender.
#[derive(Clone, Copy, Debug)]
pub(crate) struct MessagePeer<'a> {
    /// What a command names it by.
    pub(crate) address: &'a str,
    pub(crate) product: &'a str,
    pub(crate) machine: &'a PeerMachine,
}

/// The machine an Agent runs on, seen from whoever reads about it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PeerMachine {
    /// The reader's own.
    Same,
    /// The Session's own computer, which `local` names.
    Local,
    /// A saved machine, by its label.
    Labelled(String),
    Other,
}

/// Who sent a message, as far as its report tells the sender what comes next.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MessageSender {
    /// An Agent, which the receiver can answer.
    Agent,
    NoAgent,
    /// Nothing told which terminal sent it.
    Unknown,
}

/// A message its receiver has.
#[derive(Clone, Copy, Debug)]
pub(crate) struct SentMessage<'a> {
    pub(crate) address: &'a str,
    pub(crate) product: &'a str,
    /// The receiver's state before it had the message, and the one it was seen in after.
    pub(crate) before: &'a str,
    pub(crate) state: &'a str,
    pub(crate) sender: MessageSender,
}

impl super::CliText {
    /// The line in front of a message from one Agent to another.
    pub(crate) fn cli_message_header(self, from: MessagePeer<'_>) -> String {
        let (sender, address) = (self.peer(from), from.address);
        match self.locale {
            Locale::EnUs => format!(
                "[Orchbee: message from the Agent {sender}. To answer, run: orchbee agent send {address} \"<answer>\"]"
            ),
            Locale::ZhCn => format!(
                "[Orchbee：来自 Agent {sender}的消息。要回复，请运行：orchbee agent send {address} \"<回复>\"]"
            ),
        }
    }

    /// The line in front of the task of an Agent that another one started, as `name` where it was
    /// given one.
    pub(crate) fn cli_task_header(self, from: MessagePeer<'_>, name: Option<&str>) -> String {
        let (sender, address) = (self.peer(from), from.address);
        match self.locale {
            Locale::EnUs => {
                let name = name.map_or_else(String::new, |name| format!(" as \"{name}\""));
                format!(
                    "[Orchbee: the Agent {sender} started you{name} for the task below and reads your last message as the result, so give the result again if you write anything after it. To write to it while you work, run: orchbee agent send {address} \"<message>\"; its answer arrives here. orchbee agent list shows the other Agents.]"
                )
            }
            Locale::ZhCn => {
                let name = name.map_or_else(String::new, |name| format!("，给你的名字是“{name}”"));
                format!(
                    "[Orchbee：Agent {sender}为下面的任务启动了你{name}，会把你的最后一条消息当作结果来读；给出结果后如果又写了别的，请再给一次结果。工作中要给它写消息，请运行：orchbee agent send {address} \"<消息>\"，它的回复会出现在这里。orchbee agent list 会列出其他 Agent。]"
                )
            }
        }
    }

    /// The sender by its address, with its program and, on another machine, where it runs. The
    /// Chinese form ends without a space before the word after it.
    fn peer(self, from: MessagePeer<'_>) -> String {
        let MessagePeer {
            address,
            product,
            machine,
        } = from;
        match (self.locale, machine) {
            (Locale::EnUs, PeerMachine::Same) => format!("{address} ({product})"),
            (Locale::EnUs, PeerMachine::Local) => {
                format!("{address} ({product} on the session's computer)")
            }
            (Locale::EnUs, PeerMachine::Labelled(label)) => {
                format!("{address} ({product} on {label})")
            }
            (Locale::EnUs, PeerMachine::Other) => {
                format!("{address} ({product} on another computer)")
            }
            (Locale::ZhCn, PeerMachine::Same) => format!("{address}（{product}）"),
            (Locale::ZhCn, PeerMachine::Local) => {
                format!("{address}（会话所在电脑上的 {product}）")
            }
            (Locale::ZhCn, PeerMachine::Labelled(label)) => {
                format!("{address}（{label} 上的 {product}）")
            }
            (Locale::ZhCn, PeerMachine::Other) => format!("{address}（另一台电脑上的 {product}）"),
        }
    }

    pub(crate) fn cli_message_sent(self, sent: SentMessage<'_>) -> String {
        let SentMessage {
            address,
            product,
            before,
            state,
            sender,
        } = sent;
        let outcome = match (self.locale, before, state) {
            (Locale::EnUs, _, "blocked") => format!(
                "Sent to {address} ({product}), which now waits for an answer in its own terminal: orchbee agent read {address}"
            ),
            (Locale::ZhCn, _, "blocked") => format!(
                "已发送给 {address}（{product}），它正在自己的终端里等待回答：orchbee agent read {address}"
            ),
            (Locale::EnUs, "working", _) => format!(
                "Sent to {address} ({product}), which was already working and reads it when it gets to it."
            ),
            (Locale::ZhCn, "working", _) => {
                format!("已发送给 {address}（{product}），它本来就在工作，处理到时会读到。")
            }
            (Locale::EnUs, _, "working") => {
                format!("Sent to {address} ({product}), which is working on it.")
            }
            (Locale::ZhCn, _, "working") => {
                format!("已发送给 {address}（{product}），它正在处理。")
            }
            (Locale::EnUs, ..) => format!("Sent to {address} ({product}), which has finished."),
            (Locale::ZhCn, ..) => format!("已发送给 {address}（{product}），它已经处理完。"),
        };
        let next = match (self.locale, sender) {
            (Locale::EnUs, MessageSender::Agent) => format!(
                "If it answers, the answer arrives here as a new message. To wait until it has finished instead: orchbee agent wait {address}"
            ),
            (Locale::ZhCn, MessageSender::Agent) => format!(
                "如果它回复，回复会作为新消息出现在这里。要改为等它完成：orchbee agent wait {address}"
            ),
            (Locale::EnUs, MessageSender::NoAgent) => {
                format!("Next: orchbee agent wait {address}")
            }
            (Locale::ZhCn, MessageSender::NoAgent) => {
                format!("下一步：orchbee agent wait {address}")
            }
            (Locale::EnUs, MessageSender::Unknown) => format!(
                "Orchbee cannot tell which Agent sent it, so the message names no sender: if you need an answer, say in the text who you are.\nNext: orchbee agent wait {address}"
            ),
            (Locale::ZhCn, MessageSender::Unknown) => format!(
                "Orchbee 无法判断是哪个 Agent 发送的，所以消息没有写明发送者；需要回复时，请在正文里说明你是谁。\n下一步：orchbee agent wait {address}"
            ),
        };
        format!("{outcome}\n{next}\n")
    }

    pub(super) fn cli_agent_send_failure(self, failure: &Failure) -> String {
        let reason = failure
            .details
            .as_ref()
            .and_then(|details| details.get("reason"))
            .and_then(|reason| reason.as_str())
            .unwrap_or("");
        let agent = failure.agent();
        let address = agent.map_or("<agent>", |agent| agent.address.as_str());
        match (self.locale, reason, agent) {
            (Locale::EnUs, "own-agent", _) => format!(
                "{address} is the Agent that runs this command, so nothing was sent. `orchbee agent list` shows the others.\n"
            ),
            (Locale::ZhCn, "own-agent", _) => format!(
                "{address} 就是运行本命令的 Agent，所以没有发送。用 `orchbee agent list` 查看其他 Agent。\n"
            ),
            (Locale::EnUs, "agent-blocked", Some(agent)) => format!(
                "{address} ({}) waits for an answer in its own terminal, so nothing was sent.{}\nAnswer it, for example with `orchbee agent send-keys {address} enter`, or leave that to whoever started it, then send the text again.\n",
                agent.product,
                self.cli_agent_screen(agent)
            ),
            (Locale::ZhCn, "agent-blocked", Some(agent)) => format!(
                "{address}（{}）正在自己的终端里等待回答，所以没有发送。{}\n请先回答它，例如 `orchbee agent send-keys {address} enter`，或留给启动它的一方来回答，然后重新发送。\n",
                agent.product,
                self.cli_agent_screen(agent)
            ),
            (Locale::EnUs, "no-activity", Some(agent)) => format!(
                "The text was typed into the terminal of {address} ({}) and submitted, but it was not seen to start working on it.{}\nLook at it with `orchbee agent read {address}` before you send the text again.\n",
                agent.product,
                self.cli_agent_screen(agent)
            ),
            (Locale::ZhCn, "no-activity", Some(agent)) => format!(
                "文字已输入到 {address}（{}）的终端并提交，但没有看到它开始处理。{}\n重新发送前，请先用 `orchbee agent read {address}` 查看。\n",
                agent.product,
                self.cli_agent_screen(agent)
            ),
            (Locale::EnUs, "cancelled", _) => "Interrupted before the text was sent.\n".to_owned(),
            (Locale::ZhCn, "cancelled", _) => "在发送之前被中断。\n".to_owned(),
            (Locale::EnUs, ..) => format!("The text could not be sent: {reason}.\n"),
            (Locale::ZhCn, ..) => format!("无法发送：{reason}。\n"),
        }
    }

    /// The end of what `agent`'s terminal shows, set apart from the words around it. Where it could
    /// not be read, that the Agent's machine does not answer, or nothing.
    pub(super) fn cli_agent_screen(self, agent: &AgentDisplay) -> String {
        if agent.screen.is_empty() {
            let unreachable = self.cli_agent_unreachable(agent);
            return unreachable.map_or_else(String::new, |sentence| format!("{sentence}\n"));
        }
        let rows = agent
            .screen
            .iter()
            .map(|row| format!("  {}\n", crate::cli_text::escape::unquoted(row)))
            .collect::<String>();
        match self.locale {
            Locale::EnUs => format!(" Its screen ends with:\n\n{rows}"),
            Locale::ZhCn => format!("它的屏幕末尾：\n\n{rows}"),
        }
    }

    /// The sentence that says that nothing reaches `agent`'s machine now, after another one.
    pub(super) fn cli_agent_unreachable(self, agent: &AgentDisplay) -> Option<String> {
        let machine = crate::cli_text::escape::unquoted(agent.unreachable.as_ref()?);
        Some(match self.locale {
            Locale::EnUs => format!(" Its machine {machine} does not answer right now."),
            Locale::ZhCn => format!("它所在的机器 {machine} 现在没有回应。"),
        })
    }
}
