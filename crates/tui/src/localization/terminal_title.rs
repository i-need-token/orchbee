//! Names that native chrome gives a launched program and its console default title.

use super::Locale;
use crate::terminal_title::{ChromeName, KnownShell, Program};
use std::borrow::Cow;

impl Locale {
    /// Program-set titles and Panel names stay as written. A launched program shows its name and
    /// keeps the command that cmd appends, in cmd's own `<title> - <command>` form.
    pub(crate) fn chrome_name<'a>(self, name: ChromeName<'a>) -> Cow<'a, str> {
        match name {
            ChromeName::Text(text) => Cow::Borrowed(text),
            ChromeName::Program {
                program,
                command: None,
            } => Cow::Borrowed(self.program_name(program)),
            ChromeName::Program {
                program,
                command: Some(command),
            } => Cow::Owned(format!("{} - {command}", self.program_name(program))),
            ChromeName::Conversation(agent) => Cow::Owned(self.agent_draft_heading(agent)),
            ChromeName::Processes => Cow::Borrowed(self.processes_page_name()),
            ChromeName::Usage => Cow::Borrowed(self.usage_page_name()),
        }
    }

    const fn program_name<'a>(self, program: Program<'a>) -> &'a str {
        match program {
            Program::Shell(shell) => self.shell_name(shell),
            Program::File(file) => file,
        }
    }

    /// Shell product names stay untranslated except Command Prompt, which Windows names in each
    /// display language.
    const fn shell_name(self, shell: KnownShell) -> &'static str {
        match (self, shell) {
            (Self::EnUs, KnownShell::PowerShell) => "PowerShell",
            (Self::ZhCn, KnownShell::PowerShell) => "PowerShell",
            (Self::EnUs, KnownShell::WindowsPowerShell) => "Windows PowerShell",
            (Self::ZhCn, KnownShell::WindowsPowerShell) => "Windows PowerShell",
            (Self::EnUs, KnownShell::CommandPrompt) => "Command Prompt",
            (Self::ZhCn, KnownShell::CommandPrompt) => "命令提示符",
            (Self::EnUs, KnownShell::Bash) => "Bash",
            (Self::ZhCn, KnownShell::Bash) => "Bash",
            (Self::EnUs, KnownShell::Zsh) => "Zsh",
            (Self::ZhCn, KnownShell::Zsh) => "Zsh",
        }
    }
}

/// The name a terminal title shows in human output, in the words native chrome uses. Pass the raw
/// Host frame title: a launched program is named by its program, and any other title stays as its
/// terminal set it.
pub fn display_name(title: &str, locale: crate::localization::Locale) -> Option<String> {
    ChromeName::of_title(title).map(|name| locale.chrome_name(name).into_owned())
}

/// The new conversation with `agent` that a draft of its start, or the Agent a draft's start runs,
/// names its Tab and Panel by, in human output as in native chrome.
pub fn conversation_name(
    agent: orchbee_workbench_protocol::AgentStartSelector,
    locale: crate::localization::Locale,
) -> String {
    locale
        .chrome_name(ChromeName::Conversation(
            crate::agent_provider::product_name(agent.agent().id()),
        ))
        .into_owned()
}

/// The same launch-program fallback used by automatic Tab and Panel names.
pub fn program_name(path: &str, locale: crate::localization::Locale) -> Option<String> {
    Program::from_path(path).map(|program| {
        locale
            .chrome_name(ChromeName::Program {
                program,
                command: None,
            })
            .into_owned()
    })
}
