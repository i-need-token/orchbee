//! Default prefix bindings. The owned resolved registry applies Client overrides
//! and supplies both dispatch and discovery. Localized descriptions stay in
//! `localization`; this table only names them.

use super::{
    ClientAction, KeyCode, Modifiers, ShellCommand,
    keys::{Binding, KeyEvent},
};
mod configured;
pub use configured::Bindings;

pub(crate) use crate::client_actions::PrefixAction;

/// The chord the ordinary layer intercepts unconditionally: `Ctrl+B`.
pub(crate) const PREFIX_CHORD: Binding = Binding::new(KeyCode::Char('b'), Modifiers::CTRL);

/// One matchable key set inside a group. `CharRange` exists so the ordered-Tab
/// selection is one member displayed as `1..9`, never nine rows.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum KeySet {
    One(Binding),
    CharRange(char, char),
}

impl KeySet {
    pub(crate) fn matches(&self, event: KeyEvent) -> bool {
        match self {
            Self::One(binding) => binding.matches(event),
            Self::CharRange(first, last) => {
                let (KeyCode::Char(c), mods) = event.normalized() else {
                    return false;
                };
                mods == Modifiers::NONE && c >= *first && c <= *last
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PrefixMember {
    pub(crate) keys: KeySet,
    pub(crate) action: PrefixAction,
    pub(crate) shell: ShellCommand,
}

pub(crate) use crate::localization::PrefixDesc;

#[derive(Clone, Copy, Debug)]
pub(crate) struct PrefixGroup {
    pub(crate) members: &'static [PrefixMember],
    pub(crate) desc: PrefixDesc,
}

const fn member(keys: KeySet, action: ClientAction) -> PrefixMember {
    PrefixMember {
        keys,
        action: PrefixAction::Client(action),
        shell: ShellCommand::None,
    }
}

const fn key(code: KeyCode) -> KeySet {
    KeySet::One(Binding::new(code, Modifiers::NONE))
}

const fn alt_key(code: KeyCode) -> KeySet {
    KeySet::One(Binding::new(code, Modifiers::NONE.with_alt()))
}

const fn shift_key(c: char) -> KeySet {
    KeySet::One(Binding::new(KeyCode::Char(c), Modifiers::NONE.with_shift()))
}

use super::PanelDirection;

/// Every prefix-layer binding group, in discovery order.
pub(crate) static PREFIX_GROUPS: &[PrefixGroup] = &[
    PrefixGroup {
        members: &[member(key(KeyCode::Char(',')), ClientAction::OpenSettings)],
        desc: PrefixDesc::Settings,
    },
    PrefixGroup {
        // `?` opens the same searchable menu; it holds every shortcut a help list would.
        members: &[
            member(key(KeyCode::Space), ClientAction::OpenActionMenu),
            member(key(KeyCode::Char('?')), ClientAction::OpenActionMenu),
        ],
        desc: PrefixDesc::ActionMenu,
    },
    // The Desktop opens Search with `Mod+Shift+K`, but `Shift+K` after the prefix already moves
    // the Panel up, so Search takes `/`, the key that opens it from the sidebar.
    PrefixGroup {
        members: &[member(key(KeyCode::Char('/')), ClientAction::OpenSearch)],
        desc: PrefixDesc::Search,
    },
    PrefixGroup {
        members: &[member(shift_key('w'), ClientAction::RequestWorktreeCreate)],
        desc: PrefixDesc::WorktreeCreate,
    },
    PrefixGroup {
        members: &[member(shift_key('o'), ClientAction::RequestWorktreeOpen)],
        desc: PrefixDesc::WorktreeOpen,
    },
    PrefixGroup {
        members: &[member(shift_key('u'), ClientAction::EnterCopyMode)],
        desc: PrefixDesc::CopyMode,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('f')),
            ClientAction::FindInTerminal,
        )],
        desc: PrefixDesc::FindInTerminal,
    },
    PrefixGroup {
        members: &[member(shift_key('n'), ClientAction::RequestQuickWorkspace)],
        desc: PrefixDesc::QuickWorkspaceCreate,
    },
    PrefixGroup {
        members: &[member(shift_key('d'), ClientAction::RequestWorkspaceClose)],
        desc: PrefixDesc::WorkspaceClose,
    },
    PrefixGroup {
        members: &[member(key(KeyCode::Char('M')), ClientAction::OpenMachines)],
        desc: PrefixDesc::Machines,
    },
    PrefixGroup {
        members: &[
            member(key(KeyCode::Char('{')), ClientAction::PreviousAgent),
            member(key(KeyCode::Char('}')), ClientAction::NextAgent),
        ],
        desc: PrefixDesc::AgentCycle,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('o')),
            ClientAction::OpenNotificationTarget,
        )],
        desc: PrefixDesc::OpenNotificationTarget,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('a')),
            ClientAction::RequestWorkspaceCreate,
        )],
        desc: PrefixDesc::WorkspaceCreate,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('r')),
            ClientAction::RequestWorkspaceRename,
        )],
        desc: PrefixDesc::WorkspaceRename,
    },
    PrefixGroup {
        members: &[member(key(KeyCode::F(2)), ClientAction::RequestRenameTab)],
        desc: PrefixDesc::RenameTab,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('x')),
            ClientAction::RequestCloseTab,
        )],
        desc: PrefixDesc::CloseTab,
    },
    PrefixGroup {
        members: &[member(key(KeyCode::Char('c')), ClientAction::CreateTab)],
        desc: PrefixDesc::CreateTab,
    },
    PrefixGroup {
        members: &[
            member(key(KeyCode::Char('<')), ClientAction::MovePreviousTab),
            member(key(KeyCode::Char('>')), ClientAction::MoveNextTab),
        ],
        desc: PrefixDesc::MoveTab,
    },
    PrefixGroup {
        members: &[
            member(key(KeyCode::Char('n')), ClientAction::SelectNextTab),
            member(key(KeyCode::Char('p')), ClientAction::SelectPreviousTab),
        ],
        desc: PrefixDesc::SelectTabWrap,
    },
    PrefixGroup {
        members: &[
            member(key(KeyCode::Char('[')), ClientAction::SelectPreviousContext),
            member(key(KeyCode::Char(']')), ClientAction::SelectNextContext),
        ],
        desc: PrefixDesc::SelectContext,
    },
    PrefixGroup {
        members: &[PrefixMember {
            keys: KeySet::CharRange('1', '9'),
            action: PrefixAction::SelectTabDigit,
            shell: ShellCommand::None,
        }],
        desc: PrefixDesc::SelectTabDigit,
    },
    // Arrows come first so menus show them; h/j/k/l stay as the second set.
    PrefixGroup {
        members: &[
            member(
                key(KeyCode::Left),
                ClientAction::MovePanelFocus(PanelDirection::Left),
            ),
            member(
                key(KeyCode::Down),
                ClientAction::MovePanelFocus(PanelDirection::Down),
            ),
            member(
                key(KeyCode::Up),
                ClientAction::MovePanelFocus(PanelDirection::Up),
            ),
            member(
                key(KeyCode::Right),
                ClientAction::MovePanelFocus(PanelDirection::Right),
            ),
            member(
                key(KeyCode::Char('h')),
                ClientAction::MovePanelFocus(PanelDirection::Left),
            ),
            member(
                key(KeyCode::Char('j')),
                ClientAction::MovePanelFocus(PanelDirection::Down),
            ),
            member(
                key(KeyCode::Char('k')),
                ClientAction::MovePanelFocus(PanelDirection::Up),
            ),
            member(
                key(KeyCode::Char('l')),
                ClientAction::MovePanelFocus(PanelDirection::Right),
            ),
        ],
        desc: PrefixDesc::PanelFocus,
    },
    PrefixGroup {
        members: &[member(
            alt_key(KeyCode::Left),
            ClientAction::ResizePane {
                direction: PanelDirection::Left,
            },
        )],
        desc: PrefixDesc::ResizeLeft,
    },
    PrefixGroup {
        members: &[member(
            alt_key(KeyCode::Right),
            ClientAction::ResizePane {
                direction: PanelDirection::Right,
            },
        )],
        desc: PrefixDesc::ResizeRight,
    },
    PrefixGroup {
        members: &[member(
            alt_key(KeyCode::Up),
            ClientAction::ResizePane {
                direction: PanelDirection::Up,
            },
        )],
        desc: PrefixDesc::ResizeUp,
    },
    PrefixGroup {
        members: &[member(
            alt_key(KeyCode::Down),
            ClientAction::ResizePane {
                direction: PanelDirection::Down,
            },
        )],
        desc: PrefixDesc::ResizeDown,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char(';')),
            ClientAction::FocusLastPanel,
        )],
        desc: PrefixDesc::LastPanel,
    },
    // The focused Panel's main terminal, then its child terminals, as `[`/`]` and `{`/`}` walk
    // Workspaces and Agents.
    PrefixGroup {
        members: &[
            member(key(KeyCode::Char('(')), ClientAction::PreviousPresentation),
            member(key(KeyCode::Char(')')), ClientAction::NextPresentation),
        ],
        desc: PrefixDesc::ChildTerminalCycle,
    },
    // The focused Panel's contents, as its tabs list them.
    PrefixGroup {
        members: &[
            member(shift_key('t'), ClientAction::PreviousContent),
            member(key(KeyCode::Char('t')), ClientAction::NextContent),
        ],
        desc: PrefixDesc::ContentCycle,
    },
    // The current Workspace's next Area of Tabs, floating Areas included.
    PrefixGroup {
        members: &[member(shift_key('f'), ClientAction::NextArea)],
        desc: PrefixDesc::NextArea,
    },
    // Move to…, as tmux moves a window with `.`.
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('.')),
            ClientAction::OpenContentMoves,
        )],
        desc: PrefixDesc::ContentMoves,
    },
    PrefixGroup {
        members: &[member(key(KeyCode::Char('z')), ClientAction::ToggleZoom)],
        desc: PrefixDesc::PanelZoom,
    },
    // The focused Area over the layout's others, as `z` does for the focused Panel.
    PrefixGroup {
        members: &[member(shift_key('z'), ClientAction::ToggleAreaZoom)],
        desc: PrefixDesc::AreaZoom,
    },
    PrefixGroup {
        members: &[
            member(
                key(KeyCode::Char('-')),
                ClientAction::SplitPanel(PanelDirection::Down),
            ),
            member(
                key(KeyCode::Char('_')),
                ClientAction::SplitPanel(PanelDirection::Up),
            ),
            member(
                key(KeyCode::Char('\\')),
                ClientAction::SplitPanel(PanelDirection::Left),
            ),
            member(
                key(KeyCode::Char('|')),
                ClientAction::SplitPanel(PanelDirection::Right),
            ),
        ],
        desc: PrefixDesc::SplitPanel,
    },
    PrefixGroup {
        members: &[member(shift_key('x'), ClientAction::ClosePanel)],
        desc: PrefixDesc::ClosePanel,
    },
    PrefixGroup {
        members: &[
            member(
                shift_key('h'),
                ClientAction::MovePanel(PanelDirection::Left),
            ),
            member(
                shift_key('j'),
                ClientAction::MovePanel(PanelDirection::Down),
            ),
            member(shift_key('k'), ClientAction::MovePanel(PanelDirection::Up)),
            member(
                shift_key('l'),
                ClientAction::MovePanel(PanelDirection::Right),
            ),
        ],
        desc: PrefixDesc::MovePanel,
    },
    PrefixGroup {
        members: &[PrefixMember {
            keys: key(KeyCode::Char('b')),
            action: PrefixAction::SidebarToggle,
            shell: ShellCommand::None,
        }],
        desc: PrefixDesc::SidebarToggle,
    },
    PrefixGroup {
        members: &[
            member(key(KeyCode::Tab), ClientAction::FocusBusinessSidebar),
            member(shift_key('b'), ClientAction::FocusBusinessSidebar),
        ],
        desc: PrefixDesc::SidebarFocus,
    },
    PrefixGroup {
        members: &[PrefixMember {
            keys: key(KeyCode::Char('w')),
            action: PrefixAction::NavigatorToggle,
            shell: ShellCommand::None,
        }],
        desc: PrefixDesc::NavigatorToggle,
    },
    PrefixGroup {
        members: &[member(shift_key('g'), ClientAction::StartAgent)],
        desc: PrefixDesc::StartAgent,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('y')),
            ClientAction::AgentConfirmations,
        )],
        desc: PrefixDesc::AgentConfirmations,
    },
    PrefixGroup {
        members: &[member(
            key(KeyCode::Char('m')),
            ClientAction::TogglePointerCapture,
        )],
        desc: PrefixDesc::PointerCapture,
    },
    // Enters the focused Panel's history a page up, as the wheel does.
    PrefixGroup {
        members: &[member(key(KeyCode::PageUp), ClientAction::EnterHistory)],
        desc: PrefixDesc::History,
    },
    PrefixGroup {
        members: &[PrefixMember {
            keys: KeySet::One(PREFIX_CHORD),
            action: PrefixAction::Client(ClientAction::ForwardLiteralPrefix),
            shell: ShellCommand::ForwardTerminal,
        }],
        desc: PrefixDesc::LiteralPrefix,
    },
    PrefixGroup {
        members: &[member(key(KeyCode::Esc), ClientAction::DismissPrefix)],
        desc: PrefixDesc::DismissPrefix,
    },
    // The exit binding stays last, per the keyboard-input standard.
    PrefixGroup {
        members: &[
            PrefixMember {
                keys: key(KeyCode::Char('q')),
                action: PrefixAction::Client(ClientAction::Exit),
                shell: ShellCommand::Exit,
            },
            PrefixMember {
                keys: key(KeyCode::Char('d')),
                action: PrefixAction::Client(ClientAction::Exit),
                shell: ShellCommand::Exit,
            },
        ],
        desc: PrefixDesc::Exit,
    },
];

/// Resolves a decoded event against the armed-prefix vocabulary.
#[cfg(test)]
pub(crate) fn match_prefix(event: KeyEvent) -> Option<&'static PrefixMember> {
    PREFIX_GROUPS
        .iter()
        .flat_map(|group| group.members)
        .find(|member| member.keys.matches(event))
}

impl Bindings {
    /// Select the same resolved labels as dispatch, with `style`'s modifiers, before localized
    /// chrome substitutes text.
    pub(crate) fn shell_bindings(
        &self,
        unbound: &str,
        style: super::LabelStyle,
    ) -> crate::localization::ShellBindings {
        let label = |description| {
            self.labels(description, style)
                .into_iter()
                .next()
                .unwrap_or_else(|| unbound.to_owned())
        };
        // The Session switcher has no configurable binding: `s` after the prefix opens it unless a
        // configured binding takes `s`.
        let switcher = Binding::new(KeyCode::Char('s'), Modifiers::NONE);
        let sessions = if self
            .find(KeyEvent::press(KeyCode::Char('s'), Modifiers::NONE), true)
            .is_none()
        {
            let glyphs = super::KeyLabels {
                style,
                glyphs: super::KeyLabelGlyphs::Unicode,
            };
            format!("{} {}", glyphs.label(&self.prefix), glyphs.label(&switcher))
        } else {
            unbound.to_owned()
        };
        crate::localization::ShellBindings {
            prefix: crate::terminal_events::keys::format_binding(&self.prefix, style),
            exit: label(PrefixDesc::Exit),
            sidebar: label(PrefixDesc::SidebarToggle),
            pointer: label(PrefixDesc::PointerCapture),
            start_agent: label(PrefixDesc::StartAgent),
            confirmations: label(PrefixDesc::AgentConfirmations),
            machines: label(PrefixDesc::Machines),
            sessions,
        }
    }

    /// The startup wait's exit line. The wait runs before any configuration loads, so the key is
    /// the default exit binding, formatted as every other key label is.
    pub fn startup_wait_hint(locale: crate::localization::Locale) -> String {
        let exit = Self::default()
            .labels(PrefixDesc::Exit, super::LabelStyle::for_host())
            .into_iter()
            .next()
            .unwrap_or_default();
        locale.startup_wait_hint(&exit)
    }
}

#[cfg(test)]
mod tests;
