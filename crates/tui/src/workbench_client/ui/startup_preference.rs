//! Painted position proofs feed only the owning Client's startup preference.
use super::{DisplayPhase, PaneRef, WorkbenchClientNotice, WorkbenchClientUi, WorkbenchClientView};
use crate::startup_preference::{Draw, Position};

impl WorkbenchClientView<'_> {
    pub(crate) fn position_draw<'a>(
        &self,
        panes: impl Iterator<Item = &'a PaneRef>,
    ) -> Option<Draw> {
        if self.retirement.is_some()
            || self.close_confirmation().is_some()
            || self.workspace_close_confirmation().is_some()
            || self.panel_close_confirmation().is_some()
            || self.rename_draft().is_some()
            || self.setup_draft().is_some()
            || self.worktree().is_some()
            || self.agent_board().is_some()
            || self.popup().is_some()
            // A restart shows the Workspace's first Area, so a floating Area saves no position.
            || self.shows_floating_area()
        {
            return None;
        }
        // Navigation marks a Workspace at its first Area; the position names the Area of Tabs the
        // layout shows the focus in.
        let marked = self
            .context_at(self.active_context_position()?.checked_sub(1)?)?
            .location();
        let location = match self.state.as_ref() {
            Some(state) if marked == state.docked_location() => state.location().clone(),
            _ => marked.clone(),
        };
        if self.phase() == DisplayPhase::Empty {
            return Some(Draw {
                position: Position {
                    location,
                    member: None,
                },
                focus: None,
            });
        }
        if self.phase() != DisplayPhase::Ready {
            return None;
        }
        let member = self.focused_member()?;
        if self.pane_projection_status(&member.panel)
            != super::ClientProjectionStatus::FrameAvailable
            || self.pane_projection(&member.panel)?.frame().is_none()
        {
            return None;
        }
        let focus = self.pane_ref_for_panel(&member.panel)?;
        if !panes.into_iter().any(|pane| pane == &focus) {
            return None;
        }
        Some(Draw {
            position: Position {
                location,
                member: Some(member),
            },
            focus: Some(focus),
        })
    }
    pub fn accepts_position_draw(&self, draw: &Draw) -> bool {
        self.position_draw(draw.focus.iter()).as_ref() == Some(draw)
    }
}

impl WorkbenchClientUi {
    pub fn report_position_fallback(&mut self, saved: Option<&Position>) {
        if let Some(state) = self.state.as_mut() {
            let moved = saved.is_none_or(|saved| &saved.location != state.cache().location());
            state.set_notice(match (moved, state.cache().tabs().is_empty()) {
                (false, false) => WorkbenchClientNotice::PositionChanged,
                (false, true) => WorkbenchClientNotice::PositionChangedEmpty,
                (true, false) => WorkbenchClientNotice::PositionLocationChanged,
                (true, true) => WorkbenchClientNotice::PositionLocationChangedEmpty,
            });
        }
    }

    /// Shows the message of a record this Session's stores cannot use, after any position notice.
    pub fn report_record_notice(
        &mut self,
        record: crate::versioned_records::VersionedRecord,
        problem: crate::versioned_records::RecordProblem,
    ) {
        if let Some(state) = self.state.as_mut() {
            state.set_notice(WorkbenchClientNotice::RecordUnusable(record, problem));
        }
    }

    pub fn report_position_notice(&mut self, changed: bool) {
        if let Some(state) = self.state.as_mut() {
            state.set_notice(if changed && state.cache().tabs().is_empty() {
                WorkbenchClientNotice::PositionChangedEmpty
            } else if changed {
                WorkbenchClientNotice::PositionChanged
            } else {
                WorkbenchClientNotice::PositionUnavailable
            });
        }
    }
}

#[cfg(test)]
mod tests;
