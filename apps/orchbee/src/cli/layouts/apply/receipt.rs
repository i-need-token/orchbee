//! Application receipts retain canonical and Client acknowledgements without launch secrets.
use crate::cli_text::CliText;
use crate::{
    cli::{Failure, FailureKind, Output, failure_output, output},
    invocation::OutputFormat,
    localization::Locale,
};
use orchbee_workbench_protocol::{WorkbenchTabId, WorkbenchWorkspaceId};
use serde_json::{Value, json};

/// What the command changes, which its destination settles before any input is read, and the
/// identities known so far.
pub(super) enum Change {
    Tab {
        old: Option<WorkbenchTabId>,
        new: Option<WorkbenchTabId>,
    },
    Workspace {
        id: Option<WorkbenchWorkspaceId>,
        /// The Tabs of its new layout, in the layout's order.
        tabs: Vec<WorkbenchTabId>,
    },
}

pub(super) struct Receipt {
    pub(super) stage: &'static str,
    pub(super) source: Option<Value>,
    pub(super) change: Change,
    pub(super) effects: Vec<Value>,
    pub(super) recovery: Value,
    /// The final layout as an export of the Tab or the Workspace writes it.
    pub(super) layout: Option<Value>,
}
impl Receipt {
    pub(super) fn new(change: Change) -> Self {
        Self {
            stage: "input",
            source: None,
            change,
            effects: vec![],
            recovery: json!({"outcome":"not-needed"}),
            layout: None,
        }
    }
    pub(super) fn record(&mut self, phase: &str, document: Value) {
        let entry = json!({"phase":phase,"document":document});
        if phase == "replace-status"
            && self
                .effects
                .last()
                .is_some_and(|last| last["phase"] == phase)
        {
            *self.effects.last_mut().expect("last status") = entry;
        } else {
            self.effects.push(entry);
        }
    }
    pub(super) fn emit(
        &self,
        failure: Option<Failure>,
        format: OutputFormat,
        locale: Locale,
    ) -> Output {
        let status = failure.as_ref().map_or(0, |value| value.kind.exit_code());
        let mut result = json!({"outcome":if failure.is_some(){"incomplete"}else{"completed"},"stage":self.stage,
            "effects":self.effects,"recovery":self.recovery,"failure":failure.as_ref().map(Failure::observation)});
        match &self.change {
            Change::Tab { old, new } => {
                result["oldTabId"] = json!(old);
                result["newTabId"] = json!(new);
                result["layout"] = json!(self.layout);
            }
            Change::Workspace { id, tabs } => {
                result["workspaceId"] = json!(id);
                result["newTabIds"] = json!(tabs);
                result["workspace"] = json!(self.layout);
            }
        }
        let document = json!({"schema":"orchbee.layout.apply","version":1,"source":self.source,"result":result});
        let encoded = match format {
            OutputFormat::Json => output::encode_document(&document),
            OutputFormat::Text => {
                let mut text = CliText::new(locale).cli_layout_apply(&document);
                if let Some(failure) = &failure {
                    // Preserve source-specific diagnostics, including escaped file errors.
                    text.push_str(&CliText::new(locale).cli_failure(failure));
                }
                output::encode_text(&text)
            }
        };
        match encoded {
            Ok(bytes) => {
                if status != 0 && format == OutputFormat::Text {
                    Output {
                        status,
                        stdout: vec![],
                        stderr: String::from_utf8(bytes).expect("UTF-8 text"),
                        finalization: None,
                    }
                } else {
                    Output {
                        status,
                        stdout: bytes,
                        stderr: String::new(),
                        finalization: None,
                    }
                }
            }
            _ => failure_output(
                Failure::new(FailureKind::OutputTooLarge),
                Some(format),
                locale,
            ),
        }
    }
}

#[cfg(test)]
mod tests;
