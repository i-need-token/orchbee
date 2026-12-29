//! Canonical contents and members of one Panel; child terminals never become layout leaves.
use super::{ClientProjectionError, ClientTerminalBinding};
use crate::terminal_title::ChromeName;
use orchbee_workbench_protocol::{
    AgentDraft, AgentStartSelector, MAXIMUM_LABEL_LENGTH, Panel, PanelContent, PanelCustomLabel,
    Presentation, PresentationConversationTitle, PresentationLaunchFailure,
    PresentationLaunchProgram, ProcessesContent, ProcessesView, TerminalPresentationId, WebContent,
    WebContentAddress, WebContentProfile, WebContentTitle, WorkbenchContentId,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchPanelId, WorkbenchPlacement,
};
use std::borrow::Cow;

/// Why a placeholder stands where a member's terminal would: a restore held the terminal, or the
/// member holds an Agent's start until a person starts it, which only Desktop's conversation view
/// does.
#[derive(Clone, Copy)]
pub(crate) enum PanelHold<'a> {
    Restore(orchbee_workbench_protocol::PresentationHold<'a>),
    Draft(&'a AgentDraft),
}

/// The address a page shows before it has one of its own.
const BLANK_PAGE_ADDRESS: &str = "about:blank";

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientPresentation {
    pub(super) presentation_id: TerminalPresentationId,
    pub(super) presentation_label: WorkbenchLabel,
    pub(super) custom_label: Option<PanelCustomLabel>,
    pub(super) binding: Option<ClientTerminalBinding>,
    pub(super) launch_failure: Option<PresentationLaunchFailure>,
    pub(super) launch_program: Option<PresentationLaunchProgram>,
    pub(super) agent_draft: Option<Box<AgentDraft>>,
    pub(super) new_conversation: Option<AgentStartSelector>,
    pub(super) conversation_title: Option<PresentationConversationTitle>,
}

impl ClientPresentation {
    pub(super) fn project(value: &Presentation) -> Result<Self, ClientProjectionError> {
        Ok(Self {
            presentation_id: value.presentation_id.clone(),
            presentation_label: WorkbenchLabel::parse(&value.label)
                .map_err(|_| ClientProjectionError)?,
            custom_label: value.custom_label.clone(),
            binding: value.binding.as_ref().map(ClientTerminalBinding::from),
            launch_failure: value.launch_failure.as_deref().cloned(),
            launch_program: value.launch_program.clone(),
            agent_draft: value.agent_draft.clone(),
            new_conversation: value
                .new_conversation
                .map(|conversation| conversation.provider_id),
            conversation_title: value.conversation_title.clone(),
        })
    }

    pub(crate) fn presentation_id(&self) -> &TerminalPresentationId {
        &self.presentation_id
    }
    pub(crate) fn presentation_label(&self) -> &WorkbenchLabel {
        &self.presentation_label
    }
    pub(crate) fn custom_label(&self) -> Option<&str> {
        self.custom_label.as_ref().map(|value| value.as_str())
    }
    pub(crate) fn display_label(&self) -> &str {
        self.custom_label()
            .unwrap_or(self.presentation_label.as_str())
    }
    pub(crate) fn binding(&self) -> Option<&ClientTerminalBinding> {
        self.binding.as_ref()
    }
    /// The Server's committed failure for the current binding, or the held restore of an unbound
    /// member, visible to every Client.
    pub(crate) fn launch_failure(&self) -> Option<&PresentationLaunchFailure> {
        self.launch_failure.as_ref()
    }
    /// The Server's committed failure for the current binding alone.
    pub(crate) fn creation_failure(&self) -> Option<&PresentationLaunchFailure> {
        self.launch_failure.as_ref().filter(|failure| {
            failure.reason
                == orchbee_workbench_protocol::PresentationLaunchFailureReason::TerminalCreateFailed
        })
    }
    /// Why a restore holds this unbound member, and whether a retained Agent conversation resumes
    /// where it starts again.
    pub(crate) fn hold(&self) -> Option<(orchbee_workbench_protocol::PresentationHold<'_>, bool)> {
        let failure = self.launch_failure.as_ref()?;
        Some((failure.hold()?, failure.agent_resume))
    }
    /// The Agent's start this unbound member holds until a person starts it.
    pub(crate) fn agent_draft(&self) -> Option<&AgentDraft> {
        self.agent_draft.as_deref()
    }
    /// The Agent whose new conversation names this member: the one the draft it holds starts, or
    /// the one a draft's start runs in its terminal until the Agent exits or the start fails.
    pub(crate) fn new_conversation(&self) -> Option<AgentStartSelector> {
        self.agent_draft
            .as_ref()
            .map(|draft| draft.provider_id)
            .or(self.new_conversation)
    }
    /// The title of the conversation the Agent in this member's terminal holds, as the Server
    /// reads it from the Agent's own record.
    pub(crate) fn conversation_title(&self) -> Option<&str> {
        self.conversation_title
            .as_ref()
            .map(PresentationConversationTitle::as_str)
    }
    /// The file name of the program the Server committed with the current binding.
    pub(crate) fn launch_program(&self) -> Option<&str> {
        self.launch_program
            .as_ref()
            .map(PresentationLaunchProgram::as_str)
    }
}

/// A Panel: the contents it stacks in tab order, of which each window shows one. Its members are
/// the terminals' Presentations, each main terminal before its children, across its terminals in
/// tab order; a Panel holding only files and pages has none.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientPanel {
    pub(super) panel_id: WorkbenchPanelId,
    pub(super) contents: Box<[ClientContent]>,
}

impl ClientPanel {
    pub(super) fn project(value: &Panel) -> Result<Self, ClientProjectionError> {
        Ok(Self {
            panel_id: value.panel_id.clone(),
            contents: Box::new([ClientContent::project(&value.content)?]),
        })
    }

    pub(crate) fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panel_id
    }
    /// Its contents in tab order.
    pub(crate) fn contents(&self) -> &[ClientContent] {
        &self.contents
    }
    /// Where the content `identity` names stands among its contents.
    pub(crate) fn content_position(&self, identity: &str) -> Option<usize> {
        self.contents
            .iter()
            .position(|content| content.identity() == identity)
    }
    /// Its terminals in tab order.
    pub(crate) fn terminals(&self) -> impl Iterator<Item = &ClientTerminal> {
        self.contents.iter().filter_map(ClientContent::terminal)
    }
    /// Its first terminal in tab order, whose main terminal names the Panel where a name needs
    /// one; `None` while it holds only files and pages.
    pub(crate) fn first_terminal(&self) -> Option<&ClientTerminal> {
        self.terminals().next()
    }
    /// Whether its only content is one terminal, the shape every earlier Client reads.
    pub(crate) fn is_sole_terminal(&self) -> bool {
        matches!(self.contents.as_ref(), [ClientContent::Terminal(_)])
    }
    /// The terminal whose main terminal `id` names.
    pub(crate) fn terminal(&self, id: &TerminalPresentationId) -> Option<&ClientTerminal> {
        self.terminals()
            .find(|terminal| terminal.presentation_id() == id)
    }
    /// What it shows before a Client chooses: its first content, a terminal showing its main
    /// terminal.
    pub(crate) fn first_shown(&self) -> Option<ShownContent<'_>> {
        self.contents.first().map(ClientContent::shown)
    }
    /// The main terminal of its first terminal, the one a Panel created with a terminal holds.
    pub(crate) fn first_primary(&self) -> Option<&ClientPresentation> {
        self.first_terminal().map(ClientTerminal::primary)
    }
    /// The main terminal of a Panel whose only content is one terminal, the one `panel.rename`
    /// names.
    pub(crate) fn sole_primary(&self) -> Option<&ClientPresentation> {
        match self.contents.as_ref() {
            [ClientContent::Terminal(terminal)] => Some(terminal.primary()),
            _ => None,
        }
    }
    /// The main terminal of the first terminal of a test Panel, which holds one.
    #[cfg(test)]
    pub(crate) fn primary(&self) -> &ClientPresentation {
        self.first_primary().expect("a test Panel holds a terminal")
    }
    #[cfg(test)]
    pub(super) fn primary_mut(&mut self) -> &mut ClientPresentation {
        self.terminals_mut()
            .next()
            .map(|terminal| &mut terminal.primary)
            .expect("a test Panel holds a terminal")
    }
    #[cfg(test)]
    pub(crate) fn presentation_id(&self) -> &TerminalPresentationId {
        self.primary().presentation_id()
    }
    #[cfg(test)]
    pub(crate) fn binding(&self) -> Option<&ClientTerminalBinding> {
        self.primary().binding()
    }
    pub(super) fn sole_primary_mut(&mut self) -> Option<&mut ClientPresentation> {
        match self.contents.as_mut() {
            [ClientContent::Terminal(terminal)] => Some(&mut terminal.primary),
            _ => None,
        }
    }
    pub(super) fn terminals_mut(&mut self) -> impl Iterator<Item = &mut ClientTerminal> {
        self.contents
            .iter_mut()
            .filter_map(|content| match content {
                ClientContent::Terminal(terminal) => Some(terminal),
                ClientContent::File(_)
                | ClientContent::Web(_)
                | ClientContent::Processes(_)
                | ClientContent::Usage(_) => None,
            })
    }
    /// The terminal whose main terminal or one of whose children `id` names.
    pub(crate) fn terminal_holding(&self, id: &TerminalPresentationId) -> Option<&ClientTerminal> {
        self.terminals().find(|terminal| {
            terminal
                .presentations()
                .any(|member| member.presentation_id() == id)
        })
    }
    /// The main terminal of the terminal `id` names a member of.
    pub(crate) fn main_of(&self, id: &TerminalPresentationId) -> Option<&ClientPresentation> {
        self.terminal_holding(id).map(ClientTerminal::primary)
    }
    /// Whether `id` names the main terminal of one of its terminals.
    pub(crate) fn is_main(&self, id: &TerminalPresentationId) -> bool {
        self.terminals()
            .any(|terminal| terminal.presentation_id() == id)
    }
    pub(crate) fn presentation_count(&self) -> usize {
        self.terminals()
            .map(|terminal| 1 + terminal.children.len())
            .sum()
    }
    pub(crate) fn presentation(&self, index: usize) -> Option<&ClientPresentation> {
        self.presentations().nth(index)
    }
    pub(crate) fn presentations(&self) -> impl Iterator<Item = &ClientPresentation> {
        self.terminals().flat_map(ClientTerminal::presentations)
    }
    pub(crate) fn presentation_index(&self, id: &TerminalPresentationId) -> Option<usize> {
        self.presentations()
            .position(|member| member.presentation_id() == id)
    }
    pub(crate) fn bound_presentation(
        &self,
        binding: &ClientTerminalBinding,
    ) -> Option<&ClientPresentation> {
        self.presentations()
            .find(|member| member.binding() == Some(binding))
    }
}

/// What a Panel shows in one Client: one member of one of its terminals, one of its files, one of
/// its web pages, the page of ports and processes, or the usage page.
#[derive(Clone, Copy, Debug)]
pub enum ShownContent<'a> {
    Terminal {
        terminal: &'a ClientTerminal,
        member: &'a ClientPresentation,
    },
    File(&'a ClientFile),
    Web(&'a ClientWebPage),
    Processes(&'a ClientProcesses),
    Usage(&'a WorkbenchContentId),
}

impl<'a> ShownContent<'a> {
    /// The member `id` names in `panel`, with the terminal holding it.
    pub(crate) fn member_of(panel: &'a ClientPanel, id: &TerminalPresentationId) -> Option<Self> {
        let terminal = panel.terminal_holding(id)?;
        let member = terminal
            .presentations()
            .find(|member| member.presentation_id() == id)?;
        Some(Self::Terminal { terminal, member })
    }

    /// The terminal member it shows; `None` for any other content.
    pub(crate) const fn member(self) -> Option<&'a ClientPresentation> {
        match self {
            Self::Terminal { member, .. } => Some(member),
            Self::File(_) | Self::Web(_) | Self::Processes(_) | Self::Usage(_) => None,
        }
    }

    /// The content it shows that attaches no terminal; `None` for a terminal.
    pub(crate) const fn card(self) -> Option<&'a WorkbenchContentId> {
        match self {
            Self::File(file) => Some(&file.content_id),
            Self::Web(page) => Some(&page.content_id),
            Self::Processes(processes) => Some(&processes.content_id),
            Self::Usage(content_id) => Some(content_id),
            Self::Terminal { .. } => None,
        }
    }

    /// The identity of the content it shows, as [`ClientContent::identity`] names it.
    pub(crate) fn identity(self) -> &'a str {
        match self {
            Self::Terminal { terminal, .. } => terminal.presentation_id().as_str(),
            Self::File(file) => file.content_id.as_str(),
            Self::Web(page) => page.content_id.as_str(),
            Self::Processes(processes) => processes.content_id.as_str(),
            Self::Usage(content_id) => content_id.as_str(),
        }
    }

    /// The name it shows under: the member's own label, or the file's or web page's; `None` for a
    /// page that each Client names in its language.
    pub(crate) fn label(self) -> Option<&'a str> {
        match self {
            Self::Terminal { member, .. } => Some(member.display_label()),
            Self::File(file) => Some(file.label()),
            Self::Web(page) => Some(page.label()),
            Self::Processes(_) | Self::Usage(_) => None,
        }
    }

    /// The name chrome shows it by; `None` for a terminal, whose reports and titles name it.
    pub(crate) fn chrome_name(self) -> Option<ChromeName<'a>> {
        match self {
            Self::Terminal { .. } => None,
            Self::File(file) => Some(ChromeName::Text(file.label())),
            Self::Web(page) => Some(ChromeName::Text(page.label())),
            Self::Processes(_) => Some(ChromeName::Processes),
            Self::Usage(_) => Some(ChromeName::Usage),
        }
    }
}

/// One content of a Panel.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ClientContent {
    Terminal(ClientTerminal),
    File(ClientFile),
    Web(ClientWebPage),
    Processes(ClientProcesses),
    /// The usage page, by its identity.
    Usage(WorkbenchContentId),
}

impl ClientContent {
    fn project(value: &PanelContent) -> Result<Self, ClientProjectionError> {
        Ok(match value {
            PanelContent::Terminal(terminal) => Self::Terminal(ClientTerminal {
                primary: ClientPresentation::project(&terminal.primary_presentation)?,
                children: terminal
                    .child_presentations
                    .iter()
                    .map(ClientPresentation::project)
                    .collect::<Result<Vec<_>, _>>()?
                    .into_boxed_slice(),
            }),
            PanelContent::File(file) => Self::File(ClientFile {
                content_id: file.content_id.clone(),
                label: WorkbenchLabel::parse(&file.label).map_err(|_| ClientProjectionError)?,
                machine: file.machine.clone(),
                path: file.path.clone(),
            }),
            PanelContent::Web(web) => Self::Web(ClientWebPage::project(web)?),
            PanelContent::Processes(ProcessesContent { content_id, view }) => {
                Self::Processes(ClientProcesses {
                    content_id: content_id.clone(),
                    view: *view,
                })
            }
            PanelContent::Usage(usage) => Self::Usage(usage.content_id.clone()),
        })
    }

    /// What a Panel shows of it before a Client chooses: a terminal shows its main terminal.
    pub(crate) const fn shown(&self) -> ShownContent<'_> {
        match self {
            Self::Terminal(terminal) => ShownContent::Terminal {
                terminal,
                member: terminal.primary(),
            },
            Self::File(file) => ShownContent::File(file),
            Self::Web(page) => ShownContent::Web(page),
            Self::Processes(processes) => ShownContent::Processes(processes),
            Self::Usage(content_id) => ShownContent::Usage(content_id),
        }
    }

    /// The identity that names it: a terminal's main Presentation's, or any other content's own.
    pub(crate) fn identity(&self) -> &str {
        self.shown().identity()
    }

    pub(crate) const fn terminal(&self) -> Option<&ClientTerminal> {
        match self {
            Self::Terminal(terminal) => Some(terminal),
            Self::File(_) | Self::Web(_) | Self::Processes(_) | Self::Usage(_) => None,
        }
    }

    pub(crate) const fn file(&self) -> Option<&ClientFile> {
        match self {
            Self::File(file) => Some(file),
            Self::Terminal(_) | Self::Web(_) | Self::Processes(_) | Self::Usage(_) => None,
        }
    }
}

/// A main terminal with its ordered child terminals, which never leave it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientTerminal {
    pub(super) primary: ClientPresentation,
    pub(super) children: Box<[ClientPresentation]>,
}

impl ClientTerminal {
    pub(crate) const fn primary(&self) -> &ClientPresentation {
        &self.primary
    }
    pub(crate) fn presentation_id(&self) -> &TerminalPresentationId {
        self.primary.presentation_id()
    }
    /// Its main terminal, then its children in order.
    pub(crate) fn presentations(&self) -> impl Iterator<Item = &ClientPresentation> {
        std::iter::once(&self.primary).chain(self.children.iter())
    }
}

/// A file a Panel shows, which only the GUI's editors open; this Client shows its card.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientFile {
    pub(super) content_id: WorkbenchContentId,
    pub(super) label: WorkbenchLabel,
    pub(super) machine: WorkbenchPlacement,
    pub(super) path: Option<WorkbenchDirectoryPath>,
}

impl ClientFile {
    pub(crate) fn content_id(&self) -> &WorkbenchContentId {
        &self.content_id
    }
    pub(crate) fn label(&self) -> &str {
        self.label.as_str()
    }
    /// The machine whose files it reads.
    pub(crate) fn machine(&self) -> &WorkbenchPlacement {
        &self.machine
    }
    /// The file it shows, when it shows one file.
    pub(crate) fn path(&self) -> Option<&WorkbenchDirectoryPath> {
        self.path.as_ref()
    }
}

/// The page of ports and processes a Panel shows. What it lists is live and read apart.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientProcesses {
    content_id: WorkbenchContentId,
    view: ProcessesView,
}

impl ClientProcesses {
    pub(crate) fn content_id(&self) -> &WorkbenchContentId {
        &self.content_id
    }
    /// The category it shows, in every window.
    pub(crate) const fn view(&self) -> ProcessesView {
        self.view
    }
}

/// A web page a Panel shows, which only Desktop runs; this Client shows its card.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientWebPage {
    pub(super) address: Option<WebContentAddress>,
    pub(super) content_id: WorkbenchContentId,
    /// What it goes by, as [`web_page_label`] tells.
    pub(super) label: WorkbenchLabel,
    pub(super) machine: WorkbenchPlacement,
    pub(super) profile: WebContentProfile,
    /// The address as a card says it.
    pub(super) shown: String,
    pub(super) title: WebContentTitle,
}

/// What the web page `value` goes by: its title, else its address as a card says it, each cut to a
/// label's length.
pub(crate) fn web_page_label(value: &WebContent) -> Option<WorkbenchLabel> {
    let cut = |text: &str| {
        WorkbenchLabel::parse(&text.chars().take(MAXIMUM_LABEL_LENGTH).collect::<String>()).ok()
    };
    cut(value.title.as_str()).or_else(|| cut(&page_address(value)))
}

/// The address of the web page `value` as a card says it.
fn page_address(value: &WebContent) -> Cow<'_, str> {
    value
        .address
        .as_ref()
        .map_or(BLANK_PAGE_ADDRESS.into(), WebContentAddress::shown)
}

impl ClientWebPage {
    fn project(value: &WebContent) -> Result<Self, ClientProjectionError> {
        let shown = page_address(value);
        Ok(Self {
            address: value.address.clone(),
            content_id: value.content_id.clone(),
            label: web_page_label(value).ok_or(ClientProjectionError)?,
            machine: value.machine.clone(),
            profile: value.profile.clone(),
            shown: shown.into_owned(),
            title: value.title.clone(),
        })
    }

    pub(crate) fn content_id(&self) -> &WorkbenchContentId {
        &self.content_id
    }
    pub(crate) fn label(&self) -> &str {
        self.label.as_str()
    }
    /// The machine `localhost` names resolve on and its requests leave from.
    pub(crate) fn machine(&self) -> &WorkbenchPlacement {
        &self.machine
    }
    /// Whose logins it uses.
    pub(crate) fn profile(&self) -> &WebContentProfile {
        &self.profile
    }
    /// The title the page last named, empty while it names none.
    pub(crate) fn title(&self) -> &str {
        self.title.as_str()
    }
    /// The whole address it shows, absent for a new blank page.
    pub(crate) fn url(&self) -> Option<&str> {
        self.address.as_ref().map(WebContentAddress::as_str)
    }
    /// The address it shows as a card says it: without query and fragment, or the path of the file
    /// it shows.
    pub(crate) fn address(&self) -> &str {
        &self.shown
    }
}
