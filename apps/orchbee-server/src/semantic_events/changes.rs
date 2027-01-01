//! Commit, output, published-title, Agent catalog, terminal-runtime, process-reading, Agent
//! confirmation, quota-resume, terminal-directory, page-registry and icon-choice invalidation fanout. A listener
//! owns its wait; publishers never wait for delivery.
use std::sync::{Arc, Condvar, Mutex, Weak};
use std::time::Duration;

#[derive(Debug, Default)]
pub struct SessionChangeSource(Mutex<Vec<Weak<SessionChangeSignal>>>);
impl SessionChangeSource {
    pub fn watch(&self, signal: &Arc<SessionChangeSignal>) {
        let mut listeners = self
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        listeners.retain(|listener| listener.strong_count() != 0);
        listeners.push(Arc::downgrade(signal));
    }
    pub fn notify(&self) {
        self.each(|listener| listener.notify());
    }
    pub fn notify_output(&self) {
        self.each(|listener| listener.notify_output());
    }
    pub fn notify_titles(&self) {
        self.each(|listener| listener.notify_titles());
    }
    pub fn notify_agent_catalog(&self) {
        self.each(|listener| listener.notify_agent_catalog());
    }
    pub fn notify_terminal_runtime(&self) {
        self.each(|listener| listener.notify_terminal_runtime());
    }
    pub fn notify_processes(&self) {
        self.each(|listener| listener.notify_processes());
    }
    pub fn notify_agent_confirmations(&self) {
        self.each(|listener| listener.notify_agent_confirmations());
    }
    pub fn notify_quota_resumes(&self) {
        self.each(|listener| listener.notify_quota_resumes());
    }
    pub fn notify_terminal_directories(&self) {
        self.each(|listener| listener.notify_terminal_directories());
    }
    pub fn notify_pages(&self) {
        self.each(|listener| listener.notify_pages());
    }
    pub fn notify_navigation_icons(&self) {
        self.each(|listener| listener.notify_navigation_icons());
    }
    fn each(&self, mut signal: impl FnMut(&SessionChangeSignal)) {
        let listeners = self
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        for listener in listeners.iter().filter_map(Weak::upgrade) {
            signal(&listener);
        }
    }
}

#[derive(Debug, Default)]
pub struct SessionChangeSignal {
    state: Mutex<SignalState>,
    changed: Condvar,
}
#[derive(Debug, Default)]
struct SignalState {
    revision: u64,
    commits: u64,
    titles: u64,
    catalog: u64,
    terminal_runtime: u64,
    processes: u64,
    agent_confirmations: u64,
    quota_resumes: u64,
    directories: u64,
    pages: u64,
    navigation_icons: u64,
    wake: u64,
}
impl SessionChangeSignal {
    pub fn notify(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.revision = state.revision.wrapping_add(1);
        state.commits = state.commits.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// A terminal output frame reaches event and state evaluators but is no commit, so commit
    /// hints stay quiet however much a terminal prints.
    pub fn notify_output(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.revision = state.revision.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// A published terminal title changed. It is no commit and no output, so only the streams that
    /// follow titles reevaluate; the Workbench revision and every other stream stay quiet.
    pub fn notify_titles(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.titles = state.titles.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// The Agent catalog published a revision or became readable or unreadable. Like a title, it
    /// is neither commit nor output, so only the catalog's own streams reevaluate.
    pub fn notify_agent_catalog(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.catalog = state.catalog.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// The terminal-runtime state changed. It is neither commit nor output, so only the streams
    /// that follow it reevaluate.
    pub fn notify_terminal_runtime(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.terminal_runtime = state.terminal_runtime.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// A reading of what runs in the Session's terminals changed. It is neither commit nor output,
    /// so only the streams that follow it reevaluate.
    pub fn notify_processes(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.processes = state.processes.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// What the Server shows about answering an Agent's confirmations changed. It is neither commit
    /// nor output, so only the streams that follow it reevaluate.
    pub fn notify_agent_confirmations(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.agent_confirmations = state.agent_confirmations.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// What the Server shows about an Agent that goes on after its usage limit changed. It is neither
    /// commit nor output, so only the streams that follow it reevaluate.
    pub fn notify_quota_resumes(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.quota_resumes = state.quota_resumes.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// A terminal's sampled working directory changed. It is neither commit nor output, so only
    /// what follows terminals' directories, as the File Bar's terminal scopes do, reevaluates.
    pub fn notify_terminal_directories(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.directories = state.directories.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// The page registry or the page host's inbox changed. It is neither commit nor output, so only
    /// the streams that follow pages reevaluate.
    pub fn notify_pages(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.pages = state.pages.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// The icons chosen for Projects and Workspaces changed. It is neither commit nor output, so
    /// only the streams that follow the choices reevaluate.
    pub fn notify_navigation_icons(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.navigation_icons = state.navigation_icons.wrapping_add(1);
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    /// Carrier mailbox activity is a wakeup, never a semantic publication.
    pub fn wake(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.wake = state.wake.wrapping_add(1);
        self.changed.notify_all();
    }
    pub fn revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .revision
    }
    pub fn commit_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .commits
    }
    pub fn titles_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .titles
    }
    pub fn agent_catalog_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .catalog
    }
    pub fn terminal_runtime_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .terminal_runtime
    }
    pub fn processes_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .processes
    }
    pub fn agent_confirmations_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .agent_confirmations
    }
    pub fn quota_resumes_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .quota_resumes
    }
    pub fn terminal_directories_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .directories
    }
    pub fn pages_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .pages
    }
    pub fn navigation_icons_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .navigation_icons
    }
    pub fn wake_revision(&self) -> u64 {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .wake
    }
    pub fn wait(&self, observed: u64, sampling: Option<Duration>) {
        let state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(duration) = sampling {
            drop(
                self.changed
                    .wait_timeout_while(state, duration, |current| current.wake == observed),
            );
        } else {
            drop(
                self.changed
                    .wait_while(state, |current| current.wake == observed),
            );
        }
    }
}
