//! `browser list` and `browser get`: the Session's pages, where the layout holds them, or a window
//! of an earlier release shows them over it as its Peek, with the state the page registry reports
//! while the Session keeps one. A list names each address without its query and fragment, which may
//! carry a one-time login code or a signature; `get` names it whole, as an Agent needs it.

use super::{answer, machine_label, own_machine, profile_json, refusal, registry};
use crate::{
    cli::{
        Failure, FailureKind, Output, command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch, execution, query, results,
    },
    invocation::{OutputFormat, Resource, Target},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    PageRegistry, PanelContent, RegisteredPage, Snapshot, WebContentProfile, WebContentTitle,
    WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

pub(super) fn list(format: OutputFormat, locale: Locale) -> Output {
    answer(
        execution::Capability::WorkbenchInspection,
        Duration::from_secs(5),
        (format, locale),
        |deadline, signals| read(None, deadline, signals),
        |text, document| text.cli_browser_list(document),
    )
}

pub(super) fn get(page: &Target, format: OutputFormat, locale: Locale) -> Output {
    answer(
        execution::Capability::WorkbenchInspection,
        Duration::from_secs(5),
        (format, locale),
        |deadline, signals| read(Some(page), deadline, signals),
        |text, document| text.cli_browser_get(document),
    )
}

/// One page the Session holds.
pub(super) struct Page<'a> {
    pub(super) content_id: &'a str,
    place: Value,
    /// The address it shows, whole and without its query and fragment.
    address: Option<(&'a str, &'a str)>,
    title: &'a WebContentTitle,
    machine: &'a WorkbenchPlacement,
    profile: &'a WebContentProfile,
    registered: Option<&'a RegisteredPage>,
}

fn read(
    page: Option<&Target>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    signals.check_before(deadline)?;
    let connected = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = connected?;
    let registry = registry(&mut client, &snapshot, deadline, signals)?;
    drop(client);
    let source = results::snapshot_source(&snapshot);
    let pages = pages(&snapshot, registry.as_ref());
    let own = own_machine(&snapshot);
    let desktop = registry
        .as_ref()
        .map_or(Value::Null, |registry| json!(registry.desktop));
    match page {
        None => Ok(json!({
            "schema": "orchbee.browser.list",
            "version": 1,
            "source": source,
            "result": {
                "desktop": desktop,
                "pages": pages
                    .iter()
                    .map(|page| row(&snapshot, page, &own, false))
                    .collect::<Vec<_>>(),
            },
        })),
        Some(target) => {
            let found = resolve(&snapshot, &pages, target)
                .map_err(|failure| failure.source(source.clone()))?;
            Ok(json!({
                "schema": "orchbee.browser.get",
                "version": 1,
                "source": source,
                "result": {
                    "desktop": desktop,
                    "page": row(&snapshot, found, &own, true),
                },
            }))
        }
    }
}

/// The page `target` names among `pages`.
///
/// # Errors
/// `not-a-page` for content of the layout that is no web page, else the target's failure.
pub(super) fn resolve<'a, 'b>(
    snapshot: &Snapshot,
    pages: &'b [Page<'a>],
    target: &Target,
) -> Result<&'b Page<'a>, Failure> {
    results::resolve_or_fail(
        pages.iter().map(|page| (page.content_id, "", page)),
        target,
        Resource::Content,
    )
    .map_err(|failure| {
        if failure.kind == FailureKind::NotFound
            && results::locate_content(snapshot, target).is_ok()
        {
            refusal(FailureKind::Rejected, "not-a-page")
        } else {
            failure
        }
    })
}

/// Every page of every Workspace in layout order, then the pages the registry names that windows of
/// earlier releases show as their Peek.
pub(super) fn pages<'a>(
    snapshot: &'a Snapshot,
    registry: Option<&'a PageRegistry>,
) -> Vec<Page<'a>> {
    let registered = |content_id: &str| {
        registry.and_then(|registry| {
            registry
                .pages
                .iter()
                .find(|page| page.content_id.as_str() == content_id)
        })
    };
    let mut pages = Vec::new();
    for context in &snapshot.terminal_contexts {
        let workspace = snapshot
            .navigation
            .context_workspace(&context.terminal_context_id);
        for tab in &context.tabs {
            for panel in tab.root.panels() {
                let PanelContent::Web(web) = &panel.content else {
                    continue;
                };
                pages.push(Page {
                    content_id: web.content_id.as_str(),
                    place: json!({
                        "kind": "layout",
                        "workspaceId": workspace.map(|workspace| workspace.workspace_id.as_str()),
                        "terminalContextId": context.terminal_context_id.as_str(),
                        "tabId": tab.tab_id.as_str(),
                        "panelId": panel.panel_id.as_str(),
                    }),
                    address: web
                        .address
                        .as_ref()
                        .map(|address| (address.as_str(), address.without_query())),
                    title: &web.title,
                    machine: &web.machine,
                    profile: &web.profile,
                    registered: registered(web.content_id.as_str()),
                });
            }
        }
    }
    for page in registry.into_iter().flat_map(|registry| &registry.pages) {
        let Some(peek) = &page.peek else {
            continue;
        };
        pages.push(Page {
            content_id: page.content_id.as_str(),
            place: json!({"kind": "peek", "clientId": peek.client_id.as_str()}),
            address: peek
                .url
                .as_ref()
                .map(|url| (url.as_str(), url.without_query())),
            title: &peek.title,
            machine: &peek.machine,
            profile: &peek.profile,
            registered: Some(page),
        });
    }
    pages
}

/// One page as the documents name it to a command that runs on `own`; `whole` keeps its address's
/// query and fragment.
fn row(snapshot: &Snapshot, page: &Page<'_>, own: &WorkbenchPlacement, whole: bool) -> Value {
    json!({
        "contentId": page.content_id,
        "handle": crate::invocation::handles::content(page.content_id),
        "url": page.address.map(|(address, shown)| if whole { address } else { shown }),
        "title": page.title.as_str(),
        "machine": page.machine.as_str(),
        "machineLabel": machine_label(page.machine),
        "onThisComputer": page.machine == own,
        "profile": profile_json(snapshot, page.profile),
        "place": page.place,
        "state": page.registered.map(|page| json!(page.state)),
        "operator": page.registered.and_then(|page| page.operator.as_ref()).map(|operator| json!(operator)),
        "debugConnection": page.registered.map(|page| page.debug_connection),
        "confirmsLeaving": page.registered.map(|page| page.confirms_leaving),
    })
}
