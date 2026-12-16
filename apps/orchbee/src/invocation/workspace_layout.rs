//! The `workspace layout` grammar. Which Workspace an omitted operand names, and whether the caller
//! stands in it, are read at run time.
use super::{
    FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource, Target, UsageContext,
    check_scope, client_control, target,
};
use orchbee_workbench_protocol::WorkbenchClientId;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorkspaceLayoutCommand {
    /// None names the caller's Workspace, else the one the window `client` shows.
    pub(crate) workspace: Option<Target>,
    /// The window whose view the read adds; none reads the shared layout alone.
    pub(crate) client: Option<WorkbenchClientId>,
}

pub(super) fn parse(
    workspace: Option<&str>,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path("workspace layout");
    check_scope(options, context, envelope)?;
    Ok(Request::WorkspaceLayout {
        command: WorkspaceLayoutCommand {
            workspace: workspace
                .map(|value| target(value.to_owned(), Resource::Workspace, envelope))
                .transpose()?,
            client: client_control::client_id(options, context, envelope)?,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}
