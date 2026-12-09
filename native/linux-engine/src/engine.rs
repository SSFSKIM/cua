//! The request dispatcher: one request at a time, in arrival order (Design, Process model). Observation lives here;
//! input is in the child modules: keys (`keyboard`), the pointer (`pointer`, and `handle` for `drag_handle`), element
//! actions (`elements`), the window and application requests (`windows`) and the clipboard's (`clipboard`).

#[cfg(test)]
mod ask_faults;
mod clipboard;
mod elements;
mod handle;
#[cfg(test)]
mod identity_faults;
mod idle_watchdog;
mod keyboard;
#[cfg(test)]
mod menu_faults;
mod paste;
#[cfg(test)]
mod paste_faults;
mod pointer;
#[cfg(test)]
mod record_faults;
#[cfg(test)]
mod refusal_faults;
#[cfg(test)]
mod targets_faults;
#[cfg(test)]
mod vcl_faults;
mod way;
mod windows;
mod within;
#[cfg(test)]
mod within_faults;

pub use handle::HANDLE_IDLE;

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use serde_json::{Value, json};

use crate::apps;
use crate::atspi::{self, Association};
use crate::dbus::{Broken, Bus, BusStats};
use crate::families::{self, DragPacing, Family};
use crate::input::Pacing;
use crate::readiness::CaptureWait;
use crate::route::{Inputs, Sent};
use crate::tree;
use crate::wire::{self, GetWindowStateInput, NoInput, Request, Response, parse_input};
use crate::x11::{Retention, X11};

/// The device mode (Design, Device mode and the foreground route): whether a person may be using this desktop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DesktopMode {
    /// Input a family ignores on the background route is refused.
    Shared,
    /// The desktop is the agent's: such input activates the window and takes the desktop route.
    Dedicated,
}

#[derive(Debug, Clone)]
pub struct Config {
    pub window: tree::Window,
    pub retention: Retention,
    pub settle: Duration,
    pub capture_wait: CaptureWait,
    pub pacing: Pacing,
    pub stats: bool,
    pub mouse_size_px: u32,
    pub desktop: DesktopMode,
    /// Measurement only (`--dnd-cancel-after-release`): a drag and drop the engine would cancel is cancelled only
    /// after the release, too late, so the harness can check the answer then.
    pub dnd_cancel_late: bool,
    /// Measurement only (`--dnd-defer-take`): a drag and drop that begins during a watched drag is left unseen until
    /// after the release, so the after-release watch finds it and the next request reports it (Acceptance 8).
    pub dnd_defer_take: bool,
    /// B, how long after the press a drag whose source is a Chromium-family window keeps its button down for the
    /// source's take when none has come, on every route (`dnd::TAKE_HOLD_AFTER_PRESS`, ruling 888.1;
    /// `--drag-dnd-hold-ms`, measurement only, sets another, 0 none).
    pub dnd_hold: std::time::Duration,
    /// Whether a hold with no take pings its source (`hold_ping.rs`, ruling 888.2); `--drag-dnd-hold-ping off`,
    /// measurement only, turns it off (ruling 892: task 116's control that the sampler leaves the release unchanged).
    pub dnd_hold_ping: bool,
    /// How long after a Chromium drag source's take a drag the engine lets drop is released at the soonest
    /// (`dnd::RELEASE_AFTER_TAKE`; `--drag-dnd-after-take-ms`, measurement only, sets another, 0 none).
    pub dnd_after_take: std::time::Duration,
    /// Measurement only (`--targets-wait-ms`): how long every paste waits after taking CLIPBOARD for its target to ask
    /// for `TARGETS`, whatever its family (`engine/paste.rs` `targets_wait`).
    pub targets_wait: Option<std::time::Duration>,
    /// In shared mode, how long a background press to a family whose press activates a window it has not focused waits
    /// for the window's frame to report the session's synthetic focus taken (`focus_ack.rs`; `--focus-ack-ms`,
    /// measurement only, sets another, 0 none).
    pub focus_ack: std::time::Duration,
    /// Measurement only (T13 and T14, `--drag-dnd-release-at-accept`): a Chrome drop whose confirmation the engine reads
    /// (`dnd::LateWatch`), once its source took `XdndSelection`, sends the rest of its path at its own pacing and is
    /// released at Chrome's accept cursor (`accept.rs`), the floor after the take (`dnd_after_take`) its ceiling. Not
    /// shipped: task 69's press-inside control had one drop released at a stale accept that Chrome confirmed and the
    /// page never took (the design session's ruling, 2026-11-10: a single false release reverts it).
    pub dnd_release_at_accept: bool,
    /// Measurement only (T13, `--drag-ignore-cover`): `unless_path_unobscured` never refuses or reroutes a drag, so a
    /// drag goes out on the background route along a covered path.
    pub drag_ignore_cover: bool,
    /// Measurement only (T19, `--ignore-cover`): no cover condition (`unless_path_unobscured`) refuses or reroutes a
    /// request, so a covered window's listed kinds go out on the background route and the harness measures what the
    /// application does with them; a kind listed `always` is still refused.
    pub ignore_cover: bool,
    /// Measurement only (T19, `--ignore-pointer`): the pointer condition (`unless_pointer_within`) never refuses or
    /// reroutes a request, and no request is watched for the pointer leaving, so the harness can count what the
    /// application does with input sent while the pointer is elsewhere.
    pub ignore_pointer: bool,
    /// How long a held `drag_handle` may go with no request of its own before the engine releases it where it is
    /// (`handle::HANDLE_IDLE`; `--drag-handle-idle-ms` sets another, for the live tests).
    pub handle_idle: std::time::Duration,
    /// Whether an Electron source's drop is settled before its release (`drop_settle::settled`, M5's task 98): the
    /// application asked where it has got to before the release's last rest and after its last motion, and its accept
    /// counted only when it answered both. Off (`--drop-no-settle`, measurement only) the release goes out unasked and
    /// the accept is judged as `linux-engine-v0.4.0` judged it, which answered ok for releases outside the drop zone.
    pub drop_settle: bool,
    /// What a Chrome drop the engine lets drop does just before its release when the gate opens (`release_sync.rs`,
    /// #459's fix): the tail as it ships; `--drag-dnd-release-sync off` (measurement only) releases as 0.4.2 did.
    pub dnd_release_sync: crate::release_sync::Form,
    /// When that gate opens: on #459's shape as it ships; `--drag-dnd-release-sync-when always` (measurement only) on
    /// every such drop.
    pub dnd_release_sync_when: crate::release_sync::When,
    /// Whether a drop the gate opened on whose only confirmation is Chrome's activation request answers unconfirmed
    /// (option (c), `release_sync::UNCONFIRM_OUTLASTED`; `--drag-dnd-unconfirm-outlasted` sets it, measurement only).
    pub dnd_unconfirm_outlasted: bool,
}

pub struct Engine {
    cfg: Config,
    x: X11,
    bus: Option<Bus>,
    shot_dir: Option<PathBuf>,
    bus_stats: BusStats,
    extra: serde_json::Map<String, Value>,
    /// What the last request's `--stats` line reports, built and written after its response so the line costs the
    /// request nothing: its id, command, time and outcome.
    pending_stats: Option<(Value, String, Duration, bool)>,
    /// Held keys, their sessions and the desktop's keys, across requests.
    inputs: Inputs,
    /// `launch_app`'s programs, reaped as they exit.
    launched: apps::Launched,
    /// Each window's family, looked up once (`families.rs`).
    families: HashMap<x11rb::protocol::xproto::Window, Option<&'static Family>>,
    /// Whether each window of no listed family is a Qt application's, and by which mark (`families::qt_mark`), looked
    /// up once (`Engine::qt_without_toolkit`).
    qt_marks: HashMap<x11rb::protocol::xproto::Window, Option<families::QtMark>>,
    /// The `drag_handle` between its start and its end (`handle.rs`).
    handle: Option<handle::Handle>,
    /// A handle the idle bound released (its application, and where it was released, None on another screen): every
    /// later move or end is refused with that, until a start presses again or cua's `release_handle` forgets it.
    expired_handle: Option<(String, Option<(i16, i16)>)>,
    /// The drag handles' hold watch (`stray::HoldWatch`), its connection opened by the first handle with a target.
    hold_watch: Option<crate::stray::HoldWatch>,
    /// The clipboard's own connections, opened on first use.
    clipboard: Option<crate::clipboard::Clipboard>,
    /// `clipboard_read`'s snapshots, until released or the engine exits.
    handles: crate::clipboard::Handles,
    /// A watched drag's after-release watch (`dnd::LateWatch`), until it ends by itself or an acting request stops it.
    late_watch: Option<crate::dnd::LateWatch>,
    /// What an ended watch left to report (a late drag and drop, an unconfirmed drop, or the watch's own failure), with
    /// the application: every reply carries it as its `notice` until the first acting request, which answers it, not
    /// run.
    late_pending: Option<(String, crate::dnd::WatchEnd)>,
    /// The Chromium drags' press watch (`stray.rs`), its connection opened by the first such drag.
    stray_watch: Option<crate::stray::StrayWatch>,
    /// A held handle's idle bound while another request runs (`idle_watchdog.rs`), its thread started by the first.
    idle_watchdog: Option<idle_watchdog::IdleWatchdog>,
    /// The Electron drops' settles over the engine's life, on every `--stats` line (`drop_settles`).
    drop_settles: crate::drop_settle::SettleCounts,
    /// What the current request's drag answers beside its ok: an extended hold with no take's notice (ruling 897).
    hold_notice: Option<&'static str>,
    /// The applications asked to turn their accessibility on, and their toolkits, on this bus connection (`ask.rs`).
    asked: crate::ask::Asked,
    /// How far the current request's input went, for its failure's record (#604).
    posted: Posted,
}

/// How far a request's input went (#604): a failure answers with the record that none of it was posted
/// (`wire::Response::before_input`, `"meta":{"beforeInput":true}`) only while a text-input request is still at
/// `Nothing`, on which cua's secret wrapper says "nothing was entered" (ruling 1260). Each input stretch marks `Begun`
/// just before it starts: the paste's take of CLIPBOARD (`engine/paste.rs`; the one chord comes after it) and the first
/// key of `type_characters` (`engine/keyboard.rs`). What comes before is no input of the text: parsing, resolving the
/// target, reading AT-SPI, the settle, the window's activation or its input session's synthetic focus, a focusing click
/// and the caret's restore, the clipboard lock (cua's own selections, never CLIPBOARD or PRIMARY) and its snapshot (a
/// read). The restore of a selection the click moved is `Begun` too, since the toolkit may take PRIMARY with it. Every
/// other request is `Untracked`, so its failures never carry the record.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum Posted {
    #[default]
    Untracked,
    Nothing,
    Begun,
}

/// The requests whose input is text, which the record tracks (`Posted`): the paste route's two and the typed one.
const TEXT_INPUT: [&str; 3] = ["type_text", "clipboard_write", "type_characters"];

/// Whether a request sends input or changes state, and so is refused while a late drag and drop, an unconfirmed drop
/// or a failed watch is unreported (the design session's rulings, 2026-10-31 and 2026-11-02). Reads run, their replies
/// carrying the notice (`list_windows`, `list_apps`, `get_screenshot`,
/// `get_window_state`, `clipboard_read`, `capabilities`), and so do releases of what is held (`key_up`,
/// `clipboard_release`, `drag_handle`'s `end`, cua's `release_handle`), so a held key or button is never left down at
/// the server; unknown
/// commands answer their own error. `preflight` sends nothing, but stands for an action its caller takes by another
/// route (cua's wrapper launching an application through the supervisor), so it acts.
pub fn acts(command: &str, input: Option<&Value>) -> bool {
    match command {
        "preflight"
        | "press_key"
        | "key_down"
        | "click"
        | "move"
        | "move_relative"
        | "scroll"
        | "drag"
        | "perform_secondary_action"
        | "activate_window"
        | "launch_app"
        | "clipboard_write"
        | "type_text"
        | "type_characters" => true,
        "drag_handle" => !is_handle_end(command, input),
        _ => false,
    }
}

/// Whether a request is a `drag_handle`'s `end`.
fn is_handle_end(command: &str, input: Option<&Value>) -> bool {
    command == "drag_handle" && input.and_then(|i| i.get("action")).and_then(Value::as_str) == Some("end")
}

/// The window a request sends input to, when that input is refused while the window is minimized (Design, Minimized
/// windows; M4, the design session's rulings F8 and C21): every window-targeted input, element actions included (a
/// primary element click, `perform_secondary_action`, `clipboard_read`'s Copy), in either device mode. Releases are
/// exempt and always run (`key_up`, `clipboard_release`, `drag_handle`'s end; a drag's own release is inside its
/// request), so nothing is left held on the person's desktop; `activate_window` is the remedy the refusal names;
/// `get_window_state` reads the tree and answers no screenshot. None for a request with no window (the desktop route)
/// or one whose window is not a well-formed id, which the request itself refuses.
fn input_window(command: &str, input: Option<&Value>) -> Option<u32> {
    match command {
        "press_key"
        | "key_down"
        | "click"
        | "move"
        | "scroll"
        | "drag"
        | "perform_secondary_action"
        | "type_text"
        | "type_characters"
        | "clipboard_write"
        | "clipboard_read" => {
            let id = input?.get("window")?.get("id")?.as_u64()?;
            u32::try_from(id).ok()
        }
        _ => None,
    }
}

/// The answer to window-targeted input while its window is minimized: nothing was sent.
fn minimized_sentence(window: u32) -> String {
    format!("Window {window} is minimized; activate it first")
}

/// The answer, in shared mode, to input to a window a modal dialog of its own blocks, for a toolkit that hands the
/// input's synthetic focus to the dialog (`Engine::modal_refusal`): nothing was sent. The same set of requests as the
/// minimized refusal (`input_window`), each of which opens the window's input session and so its `FocusIn`, or (a
/// `clipboard_read` whose Copy left a menu open) may; releases always run.
fn modal_sentence(app: &str, window: u32, dialog: u32) -> String {
    format!(
        "{}; nothing was sent: send the input to the dialog, or use a dedicated desktop",
        crate::focus_ack::blocked_by(app, window, dialog)
    )
}

/// The `truncated` that `get_window_state` reports beside its tree (Design, The tree read; M4): the accessibility read's
/// cut points, and nothing when it cut nothing or when the tree is the X11 fallback, which no read made. An addition
/// to the vendor's output that its JavaScript ignores.
fn reported_truncation(source: &str, truncated: tree::Truncated) -> Option<tree::Truncated> {
    (source == "at_spi" && !truncated.is_empty()).then_some(truncated)
}

/// What a state read found on the accessibility bus.
#[derive(Debug)]
enum Observed {
    /// The tree, and how its frame was told.
    Tree(tree::AxNode, atspi::Told),
    /// One of cua's own association routes found no frame it can stand behind, or its frame's read or confirmation
    /// failed: the sentence or the error, never the X11 tree.
    Refused(atspi::Unassociated),
    /// One of the vendor's own failures: its X11 tree.
    Fallback(atspi::Fallback),
}

/// The read of a frame one of cua's own routes found (`atspi::Associated::fallback` gives no leave for it): its tree,
/// once the association is confirmed again after the read, else the refusal. No path here holds leave for the X11
/// fallback, so neither a failed read, a root that does not answer, nor a changed association can end in a tree that
/// looks like an empty window (F5).
fn own_route_read(
    window: u32,
    told: atspi::Told,
    read: Result<Option<tree::AxNode>>,
    confirm: impl FnOnce() -> Result<bool>,
) -> Observed {
    use atspi::Unassociated::{Changed, Failed};
    match read {
        Err(error) => Observed::Refused(Failed(error)),
        Ok(None) => Observed::Refused(Changed(window)),
        Ok(Some(tree)) => match confirm() {
            Ok(true) => Observed::Tree(tree, told),
            Ok(false) => Observed::Refused(Changed(window)),
            Err(error) => Observed::Refused(Failed(error)),
        },
    }
}

/// A read of the frame made in the wait (`wait::Frame::read_by`), as the wait may take it: only once the window's
/// association is confirmed again (`confirm`, by the deadline), as `own_route_read` takes the first read, so a frame
/// chosen on evidence that has since changed never answers. A read the deadline cut, or a confirmation it outran, is no
/// answer (None); a changed association ends the wait (an error), and the wait answers the read before it. A frame
/// whose own role failed is passed on as it is, for the wait to end on.
fn confirmed_by(
    window: u32,
    read: Option<(Option<tree::AxNode>, tree::ReadStats)>,
    deadline: Instant,
    now: impl Fn() -> Instant,
    confirm: impl FnOnce() -> Result<bool>,
) -> Result<Option<(Option<tree::AxNode>, tree::ReadStats)>> {
    let Some((Some(tree), stats)) = read else {
        return Ok(read);
    };
    let confirmed = confirm();
    if now() >= deadline {
        return Ok(None);
    }
    match confirmed? {
        true => Ok(Some((Some(tree), stats))),
        false => Err(anyhow!(
            "window identity changed during the wait for X11 window {window}'s accessibility tree"
        )),
    }
}

/// A `--stats` line no request wrote (an idle handle's release): `record`'s fields, with the engine's settles over its
/// life (`drop_settles`, every count), so a run's records tell whether a settle ran there too.
pub(crate) fn standalone_stats_line(
    mut record: serde_json::Map<String, Value>,
    settles: &crate::drop_settle::SettleCounts,
) -> Value {
    record.insert("id".into(), Value::Null);
    record.insert("drop_settles".into(), settles.record());
    json!({ "stats": record })
}

/// The exit's `--stats` line, written after every release the shutdown made (a held handle ended at EOF can settle; the
/// review of task 103): the exit settle's wait (only when one ran), what the shutdown's requests
/// recorded (`extra`), and the engine's settles over its life marked `settle_final`, which no other line carries, so a
/// reader tells the final snapshot from an idle release's.
pub(crate) fn exit_stats_line(
    waited_ms: Option<f64>,
    mut extra: serde_json::Map<String, Value>,
    settles: &crate::drop_settle::SettleCounts,
) -> Value {
    // the exit settle's wait only when one ran: a reader takes the field as proof that it ran (focus-timer's stop
    // judge; task 103's review)
    if let Some(waited) = waited_ms {
        extra.insert("exit_settle".into(), json!({ "waited_ms": waited }));
    }
    extra.insert("settle_final".into(), json!(true));
    standalone_stats_line(extra, settles)
}

/// The `--stats` line's record of a reported after-release watch.
fn late_stats(app: &str, end: &crate::dnd::WatchEnd) -> Value {
    match end {
        crate::dnd::WatchEnd::Late(late) => json!({
            "app": app,
            "after_release_ms": late.after_release.as_secs_f64() * 1000.0,
            "escape_after_release_ms": late.escape_after_release.as_secs_f64() * 1000.0,
            "escaped": late.escaped,
        }),
        crate::dnd::WatchEnd::Failed(why) => json!({ "app": app, "failed": why }),
        crate::dnd::WatchEnd::Unconfirmed => json!({ "app": app, "unconfirmed": true }),
        crate::dnd::WatchEnd::Unanswered => json!({ "app": app, "unconfirmed": true, "unanswered": true }),
        crate::dnd::WatchEnd::Outlasted => json!({ "app": app, "unconfirmed": true, "outlasted": true }),
        crate::dnd::WatchEnd::IdleHandle { idle, at } => {
            json!({ "app": app, "idle_handle": { "idle_ms": idle.as_secs_f64() * 1000.0, "at": at } })
        }
        crate::dnd::WatchEnd::Quiet => json!({ "app": app }),
    }
}

/// How long the association's confirmation right before the request may take, its bus calls included: the wait's own
/// bound, which the association's reads fit many times over.
const ASK_CONFIRM_BOUND: Duration = crate::wait::BOUND;

/// A frame's application as `ask::after_read` reaches it: on the bus connection whose read found it, never another
/// (`Engine::on_this_connection`), and the window's role from the X server; and the window's association, whose frame
/// the wait reads again on that connection and confirms again after each read.
struct FrameApp<'a> {
    engine: &'a mut Engine,
    associated: &'a atspi::Associated,
    window: u32,
}

impl crate::wait::Frame for FrameApp<'_> {
    fn now(&self) -> Instant {
        Instant::now()
    }

    fn pause(&mut self, length: Duration) {
        std::thread::sleep(length);
    }

    /// The frame read by `deadline`, kept only once its association is confirmed again by it (`confirmed_by`): on
    /// cua's own routes (same-title duplicates, the caption) the whole association runs again, its calls on the
    /// accessibility bus ending by the deadline (`Bus::by`); its X server replies are unbounded, as everywhere in the
    /// engine (`tech-debt-tracker.md`). The vendor's own match is confirmed by nothing, as for the first read.
    fn read_by(&mut self, deadline: Instant) -> Result<Option<(Option<tree::AxNode>, tree::ReadStats)>> {
        let (associated, calls) = (self.associated, self.engine.cfg.window);
        let read = self
            .engine
            .on_this_connection(|bus| atspi::read_by(bus, &associated.frame, calls, deadline))?;
        let engine = &mut *self.engine;
        confirmed_by(self.window, read, deadline, Instant::now, || {
            engine.on_this_connection_with_x(|bus, x| bus.by(deadline, |bus| associated.confirm(bus, x)))
        })
    }
}

impl crate::ask::Application for FrameApp<'_> {
    fn bus_name(&self) -> &str {
        &self.associated.app.bus
    }

    fn asked(&mut self) -> &mut crate::ask::Asked {
        &mut self.engine.asked
    }

    fn read_toolkit(&mut self) -> Result<Option<String>> {
        let app = &self.associated.app;
        self.engine.on_this_connection(|bus| atspi::toolkit_name(bus, app))
    }

    fn read_role(&mut self) -> Option<String> {
        self.engine.x.role_exactly(self.window)
    }

    /// The association again, right before the request (the whole-change review of #228, P1; task 185's fix wave 2):
    /// on every route, the vendor's title match included, the whole association runs again and must name the same
    /// frame of the same application, unambiguously (`Associated::confirm_for_ask`), its bus calls ending by
    /// [`ASK_CONFIRM_BOUND`].
    fn confirm(&mut self) -> Result<bool> {
        let deadline = Instant::now() + ASK_CONFIRM_BOUND;
        let associated = self.associated;
        let confirmed = self
            .engine
            .on_this_connection_with_x(|bus, x| bus.by(deadline, |bus| associated.confirm_for_ask(bus, x)));
        if Instant::now() >= deadline {
            return Ok(false);
        }
        confirmed
    }

    fn send(&mut self) -> Result<crate::ask::Delivery> {
        use crate::ask::Delivery;
        use crate::dbus::Answer;
        let app = &self.associated.app;
        Ok(
            match self.engine.on_this_connection(|bus| atspi::ask_attributes(bus, app))? {
                Answer::Replied(_) | Answer::Unreadable(_) => Delivery::Answered,
                Answer::Refused(error) => Delivery::Rejected(error),
                Answer::Unanswered(error) => Delivery::Unanswered(error),
            },
        )
    }
}

fn merge(into: &mut BusStats, from: BusStats) {
    into.calls += from.calls;
    into.waits += from.waits;
    into.waits_alone += from.waits_alone;
    into.max_in_flight = into.max_in_flight.max(from.max_in_flight);
    into.reply_bytes += from.reply_bytes;
    into.peak_staged = into.peak_staged.max(from.peak_staged);
    into.connections += from.connections;
    for (member, n) in from.by_member {
        *into.by_member.entry(member).or_default() += n;
    }
}

impl Engine {
    pub fn new(cfg: Config) -> Result<Engine> {
        let x = X11::connect(cfg.retention, cfg.settle, cfg.capture_wait)?;
        Ok(Engine {
            inputs: Inputs::new(cfg.pacing),
            cfg,
            x,
            bus: None,
            shot_dir: None,
            bus_stats: BusStats::default(),
            extra: Default::default(),
            pending_stats: None,
            families: HashMap::new(),
            qt_marks: HashMap::new(),
            handle: None,
            expired_handle: None,
            hold_watch: None,
            launched: apps::Launched::default(),
            clipboard: None,
            handles: crate::clipboard::Handles::new(),
            late_watch: None,
            late_pending: None,
            stray_watch: None,
            idle_watchdog: None,
            drop_settles: Default::default(),
            hold_notice: None,
            asked: Default::default(),
            posted: Posted::Untracked,
        })
    }

    pub fn handle(&mut self, request: Request) -> Response {
        // a text-input request has posted nothing until its input stretch begins: every refusal before then, the ones
        // below that come before the method runs included, carries the record (#604)
        self.posted = if TEXT_INPUT.contains(&request.command.as_str()) {
            Posted::Nothing
        } else {
            Posted::Untracked
        };
        self.x.drain_events();
        self.launched.reap();
        let started = Instant::now();
        // a held handle past its idle bound is released before anything else, so a request that came at its due time
        // finds it as the loop's own release would have left it
        self.release_idle_handle();
        // the last watched drag's after-release watch: an acting request stops it (a round trip first, so every take
        // before now counts); any other request only collects it once it has ended by itself
        let acting = acts(&request.command, request.input.as_ref());
        self.collect_late_watch(acting);
        // a held handle's idle bound, kept while this request runs, however long (`idle_watchdog.rs`): for every
        // request but the handle's own, which keep or end the hold themselves
        if !matches!(request.command.as_str(), "drag_handle" | "release_handle")
            && let Some(due) = self.handle_due()
        {
            let teller = self.handle_release_teller();
            self.idle_watchdog
                .get_or_insert_with(idle_watchdog::IdleWatchdog::start)
                .arm(due, teller);
        }
        self.inputs.request = request.id.clone();
        // a late drag and drop, an unconfirmed drop or a watch that failed is the first acting request's answer, the
        // request not run; reads and releases run meanwhile, and each of their replies carries the notice. The `end`
        // of a handle the engine released for its idle bound has nothing left to release: the timeout is its answer
        let ends_released_handle = self.handle.is_none()
            && is_handle_end(&request.command, request.input.as_ref())
            && matches!(self.late_pending, Some((_, crate::dnd::WatchEnd::IdleHandle { .. })));
        let refusal = if acting || ends_released_handle {
            self.late_pending.take()
        } else {
            None
        };
        if let Some((app, end)) = &refusal {
            self.extra.insert("late_dnd".into(), late_stats(app, end));
        }
        // input to a minimized window is refused before anything is sent and before any other check of the request
        // (the device refusal included), in either mode
        let minimized = match refusal {
            None => input_window(&request.command, request.input.as_ref()).filter(|&w| self.x.minimized(w)),
            Some(_) => None,
        };
        if minimized.is_some() {
            self.extra.insert("minimized".into(), json!(true));
        }
        // in shared mode, input to a window its modal dialog blocks, for a toolkit that would hand the session's
        // synthetic focus to the dialog, is refused before anything is sent, after the minimized refusal
        let blocked = match (&refusal, minimized) {
            (None, None) => input_window(&request.command, request.input.as_ref()).and_then(|w| self.modal_refusal(w)),
            _ => None,
        };
        let result = match request.command.as_str() {
            _ if refusal.is_some() => {
                let (app, end) = refusal.as_ref().expect("checked");
                Err(anyhow!(crate::dnd::pending_refusal(app, end, &request.command)))
            }
            _ if minimized.is_some() => Err(anyhow!(minimized_sentence(minimized.expect("checked")))),
            _ if blocked.is_some() => Err(anyhow!(blocked.expect("checked"))),
            "list_windows" => self.list_windows(request.input),
            "list_apps" => self.list_apps(request.input),
            "get_screenshot" => self.get_screenshot(request.input),
            "get_window_state" => self.get_window_state(request.input),
            "press_key" => self.press_key(request.input),
            "key_down" => self.key_down(request.input),
            "key_up" => self.key_up(request.input),
            "click" => self.click(request.input),
            "move" => self.move_pointer(request.input),
            "move_relative" => self.move_relative(request.input),
            "scroll" => self.scroll(request.input),
            "drag" => self.drag(request.input),
            "drag_handle" => self.drag_handle(request.input),
            "perform_secondary_action" => self.perform_secondary_action(request.input),
            "activate_window" => self.activate_window(request.input),
            "launch_app" => self.launch_app(request.input),
            "clipboard_read" => self.clipboard_read(request.input),
            "clipboard_release" => self.clipboard_release(request.input),
            "clipboard_write" => self.clipboard_write(request.input),
            "type_text" => self.type_text(request.input),
            "type_characters" => self.type_characters(request.input),
            "capabilities" => self.capabilities(request.input),
            // reached only with nothing to report: the refusal above answered otherwise
            "preflight" => parse_input::<NoInput>(request.input).map(|_| Value::Null),
            "release_handle" => parse_input::<NoInput>(request.input).map(|_| self.release_lost_handle()),
            "server" => Err(anyhow!("server command cannot be nested")),
            command if wire::COMMANDS.contains(&command) => Err(anyhow!(wire::not_available(command))),
            command => Err(anyhow!("unknown command `{command}`")),
        };
        if let Some(bus) = self.bus.as_mut() {
            merge(&mut self.bus_stats, bus.take_stats());
        }
        // a handle the watchdog released while the request ran: what that did is pending from now, this reply first
        if let Some(fired) = self
            .idle_watchdog
            .as_ref()
            .and_then(idle_watchdog::IdleWatchdog::disarm)
        {
            self.collect_watchdog_release(fired);
        }
        // a drag's session is kept past its request only while its late-take watch is armed: one that armed none (its
        // drag refused, cancelled in time, or failed) ends with its request
        if self.late_watch.is_none() {
            self.inputs.end_watched(&mut self.x);
        }
        // a reply that ran while something is pending carries its notice: a watch that ended during the request is
        // collected first, so a read that follows a late take reports it (the design session's rulings, 2026-11-02)
        let notice = match refusal {
            Some(_) => None,
            None => {
                self.collect_late_watch(false);
                self.late_pending
                    .as_ref()
                    .map(|(app, end)| crate::dnd::pending_notice(app, end))
            }
        };
        // a drag whose extended hold saw no take answers its ok with the hold's notice (ruling 897), in the `notice` the
        // pending one uses, so the service and the facade carry it; its failure carries none. A drag runs only with
        // nothing pending (an acting request is refused then), so the two never meet on one reply
        let held = self.hold_notice.take().filter(|_| result.is_ok());
        if held.is_some() {
            self.extra.insert("hold_notice".into(), json!(true));
        }
        let notice = notice.or(held.map(String::from));
        if notice.is_some() {
            self.extra.insert("notice".into(), json!(true));
        }
        let sent = self.inputs.take_sent();
        if !sent.is_empty() {
            self.extra
                .insert("focus_out".into(), sent.iter().map(Sent::record).collect());
        }
        if let Some(waited) = self.inputs.desktop.on_top_waited.take() {
            self.extra
                .insert("on_top_wait_ms".into(), json!(waited.as_secs_f64() * 1000.0));
        }
        if self.cfg.stats {
            self.pending_stats = Some((
                request.id.clone(),
                request.command.clone(),
                started.elapsed(),
                result.is_ok(),
            ));
        }
        let before_input = result.is_err() && self.posted == Posted::Nothing;
        if before_input {
            self.extra.insert("before_input".into(), json!(true));
        }
        let response = match result {
            Ok(output) => Response::success(request.id, output),
            Err(error) => Response::failure(request.id, format!("{error:#}")),
        }
        .with_notice(notice);
        if before_input {
            response.before_input()
        } else {
            response
        }
    }

    /// Collects the after-release watch when `acting` (stopping it) or once it has ended by itself: what it saw waits in
    /// `late_pending` for the first acting request. Its Escape, sent at once on the watch's own connection, is a key to
    /// the target window that the settles follow (`settle.rs`): the exit's unredirect could cut it. Then the drag's
    /// session, kept focused while the watch was armed, ends: its `FocusOut` comes after the Escape, which the watch's
    /// own round trip had the server process before the watch ended (the design session's ruling on task 60).
    fn collect_late_watch(&mut self, acting: bool) {
        if !self.late_watch.as_ref().is_some_and(|w| acting || w.finished()) {
            return;
        }
        let watch = self.late_watch.take().expect("checked");
        let (app, target, settle_failed) = (watch.app.clone(), watch.target, watch.settle_failed);
        match watch.stop() {
            // a drop handed over for Chrome's activation that came: when its Electron source's settle had failed, the
            // case ruling 837 records, counted and marked in its drag's own record here, whichever path collects the
            // watch. Under `--stats` that record is the one in `extra` now: the watch is collected before its drag's
            // line is written (the request's own collect, the line's wait in `request_stats_line`, or the idle
            // release's and the exit's, which write the release's record themselves)
            crate::dnd::WatchEnd::Quiet if settle_failed => {
                self.drop_settles.activation_confirmed_a_failed_settle();
                crate::drop_settle::mark_activation_confirmed(&mut self.extra);
            }
            crate::dnd::WatchEnd::Quiet => {}
            end => {
                // a synthetic Escape is a key to the window's redirected session; one through XTEST is the desktop's
                if let crate::dnd::WatchEnd::Late(late) = &end
                    && let Some(at) = late.escaped_at
                    && let Some(target) = target
                {
                    self.inputs.note_key(target, at);
                }
                self.late_pending = Some((app, end));
            }
        }
        self.inputs.end_watched(&mut self.x);
    }

    /// When the engine must act with no request (`serve.rs`): an armed late-take watch's end, `dnd::late_watch_end` after its
    /// drag's release, which its drag's `FocusOut` follows; and a held `drag_handle`'s idle bound (`handle.rs`).
    pub fn next_due(&self) -> Option<Instant> {
        let watch = self.late_watch.as_ref().and_then(crate::dnd::LateWatch::ends_at);
        match (watch, self.handle_due()) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }

    /// Once an armed late-take watch's time is up with no request come: the watch run out (it ends by itself a poll
    /// later at most) and collected, and its drag's session ended, its `FocusOut` reported on a `--stats` line of its
    /// own. What the watch saw still waits for the first acting request. A held handle past its idle bound is released.
    pub fn tick(&mut self) {
        self.release_idle_handle();
        let Some(watch) = &self.late_watch else {
            return;
        };
        if watch.ends_at().is_none_or(|at| at > Instant::now()) {
            return;
        }
        watch.run_out();
        self.collect_late_watch(true);
        self.report_sent();
    }

    /// The `FocusOut`s the exit sent, each on a `--stats` line of its own: `{"stats": {"id": null, "focus_out": …}}`.
    fn report_sent(&mut self) {
        let sent = self.inputs.take_sent();
        if self.cfg.stats {
            for record in sent.iter().map(Sent::record) {
                eprintln!(
                    "{}",
                    crate::wire::jsonl(&json!({ "stats": { "id": null, "focus_out": [record] } }))
                );
            }
        }
    }

    fn stats_line(&mut self, id: Value, command: String, elapsed: Duration, ok: bool) -> String {
        let bus = std::mem::take(&mut self.bus_stats);
        let mut line = json!({
            "id": id,
            "command": command,
            "ok": ok,
            "elapsed_ms": (elapsed.as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0,
            "variant": {
                "window_calls": self.cfg.window.calls,
                "window_bytes": self.cfg.window.bytes,
                "call_reservation": self.cfg.window.reservation,
                "slack_nodes": self.cfg.window.slack,
                "retention": format!("{:?}", self.cfg.retention),
                "settle_ms": self.cfg.settle.as_millis() as u64,
                "capture_wait": format!("{:?}", self.cfg.capture_wait).to_lowercase(),
                "teardown_ms": self.cfg.pacing.teardown.as_millis() as u64,
                "paste_settle_ms": self.cfg.pacing.paste_settle.as_millis() as u64,
                "key_pace_ms": self.cfg.pacing.key.as_millis() as u64,
            },
            // ruling 827's condition: whether this engine has run the settle's branch, and how it ended
            "drop_settles": self.drop_settles.record(),
            "bus": {
                "calls": bus.calls,
                "waits": bus.waits,
                "waits_alone": bus.waits_alone,
                "max_in_flight": bus.max_in_flight,
                "reply_bytes": bus.reply_bytes,
                "peak_staged_bytes": bus.peak_staged,
                "connections": bus.connections,
                "by_member": bus.by_member,
            },
        });
        for (key, value) in std::mem::take(&mut self.extra) {
            line[key] = value;
        }
        crate::wire::jsonl(&json!({ "stats": line }))
    }

    /// Once a response is out: the request's `--stats` line written, and work that can wait for the answer done
    /// (the desktop screenshot's MIT-SHM segment for the next one).
    pub fn after_response(&mut self) {
        if let Some(line) = self.request_stats_line() {
            eprintln!("{line}");
        }
        self.x.prepare_desktop();
    }

    /// The `--stats` line of the request just answered, None without `--stats`.
    fn request_stats_line(&mut self) -> Option<String> {
        // under `--stats`, a drop handed to Chrome's activation though its Electron source's settle failed: its watch
        // ends by itself within `dnd::DROP_CONFIRM` of the release, so the line waits for it and says whether the
        // activation came, in the drag's own record (ruling 837, placed by 838; off the request path, which has
        // answered). The watch is collected as `tick` would collect it once ended, which marks the record
        if self.cfg.stats
            && self.pending_stats.is_some()
            && let Some(watch) = self.late_watch.as_ref().filter(|watch| watch.settle_failed)
        {
            watch.run_out();
            self.collect_late_watch(false);
        }
        let (id, command, elapsed, ok) = self.pending_stats.take()?;
        Some(self.stats_line(id, command, elapsed, ok))
    }

    fn drop_bus(&mut self) {
        let bus = self.bus.take();
        self.forget_bus(bus);
    }

    /// A connection that ended: its stats kept, and what the engine remembered of its applications forgotten.
    fn forget_bus(&mut self, bus: Option<Bus>) {
        if let Some(mut bus) = bus {
            merge(&mut self.bus_stats, bus.take_stats());
        }
        self.asked.forget();
    }

    /// Runs `f` on the current connection and never on another (`dbus::on_this_connection`): for a call naming an
    /// object that connection found. A broken connection is dropped, not replaced; the next observation connects and
    /// associates again.
    fn on_this_connection<T>(&mut self, f: impl FnOnce(&mut Bus) -> Result<T>) -> Result<T> {
        self.on_this_connection_with_x(|bus, _| f(bus))
    }

    /// [`Engine::on_this_connection`], for a call that needs the X server too (an association confirmed again).
    fn on_this_connection_with_x<T>(&mut self, f: impl FnOnce(&mut Bus, &mut X11) -> Result<T>) -> Result<T> {
        let x = &mut self.x;
        let (result, broken) = crate::dbus::on_this_connection(&mut self.bus, |bus| f(bus, x));
        if broken.is_some() {
            self.forget_bus(broken);
        }
        result
    }

    /// The family of a window (`families.rs`): by its X11 class, and where no class entry matches and some entry is
    /// keyed by toolkit, by its application's `ToolkitName` and `Version` on the accessibility bus. Looked up
    /// once per window; None is an unlisted family.
    fn family_of(&mut self, window: x11rb::protocol::xproto::Window) -> Option<&'static Family> {
        if let Some(found) = self.families.get(&window) {
            return *found;
        }
        let class = self.x.wm_class(window);
        let mut found = families::family(families::FAMILIES, class.as_deref(), None);
        if found.is_none()
            && families::needs_toolkit()
            && let Some(pid) = self.x.pid(window)
        {
            let toolkit = self.with_bus(|bus, _| atspi::toolkit_of(bus, pid)).ok().flatten();
            self.extra.insert(
                "toolkit".into(),
                json!(toolkit.as_ref().map(|t| json!({"name": t.name, "version": t.version}))),
            );
            found = families::family(families::FAMILIES, class.as_deref(), toolkit.as_ref());
        }
        self.families.insert(window, found);
        found
    }

    /// Whether a drag's source `window` is a Chrome or Chromium browser's (`browser.rs`, the design session's ruling 899),
    /// asked before the press: what identified it, or why not. Not asked while the hold's pings are off, whose hold is
    /// fixed anyway. Read again at every drag, nothing kept (the re-review of wave 3, I3: a kept answer outlived a
    /// window whose role or application changed): the window's own marks first, and the accessibility bus only once
    /// they hold, the whole lookup (the bus's address, its connection when the engine has none yet, and its calls)
    /// within `adaptive_hold::IDENTIFY_BOUND` of the identification's start (ruling 912); the cost goes on the `--stats`
    /// line (`browser_identity`).
    pub(super) fn browser_source(&mut self, window: x11rb::protocol::xproto::Window) -> Result<String, String> {
        if !self.cfg.dnd_hold_ping {
            return Err("not asked: the hold's pings are off".into());
        }
        let started = std::time::Instant::now();
        let deadline = started + crate::adaptive_hold::IDENTIFY_BOUND;
        let class = self.x.wm_class(window);
        let pid = self.x.pid(window);
        let (role, machine) = match class
            .as_deref()
            .is_some_and(|c| crate::browser::BROWSER_CLASSES.contains(&c))
        {
            true => self.x.role_and_machine(window),
            false => (None, None),
        };
        let marks = crate::browser::Marks {
            class,
            role,
            machine,
            pid,
        };
        let host = crate::browser::host_name();
        let mut asked = false;
        let identified = crate::browser::identify(
            &marks,
            host.as_deref(),
            |pid| {
                asked = true;
                self.with_bus_by(deadline, |bus| atspi::application_name_of(bus, pid, deadline))
                    .map_err(|error| format!("{error:#}"))
            },
            crate::browser::executable,
        );
        let took = started.elapsed();
        self.extra.insert(
            "browser_identity".into(),
            json!({ "ms": took.as_secs_f64() * 1000.0, "bus": asked }),
        );
        crate::browser::within_bound(identified, took, crate::adaptive_hold::IDENTIFY_BOUND)
    }

    /// Whether `window` is a Qt application's that no listed family names, so one with no accessibility tree on the bus
    /// (no `ToolkitName` to read), and by which mark (`families::qt_mark`), looked up once (task 61's fixes, the design
    /// session's rulings): Qt's `_XEMBED_INFO` on the window, which cua's worker sandbox can read, else its process's
    /// map, which the sandbox cannot (its own PID namespace and `/proc`). A window with neither (no mark, and no map to
    /// read: no `_NET_WM_PID`, a process of another user or of a PID namespace the engine does not see, a remote
    /// client) is not: its toolkit is unknown. The mark found goes on the `--stats` line as `qt_without_tree`.
    fn qt_without_toolkit(&mut self, window: x11rb::protocol::xproto::Window) -> Option<families::QtMark> {
        if self.family_of(window).is_some() {
            return None;
        }
        let mark = match self.qt_marks.get(&window) {
            Some(&mark) => mark,
            None => {
                let x = &self.x;
                let mark = families::qt_mark(x.xembed_marked(window), || {
                    x.pid(window).and_then(families::process_is_qt)
                });
                self.qt_marks.insert(window, mark);
                mark
            }
        };
        if let Some(mark) = mark {
            self.extra.insert("qt_without_tree".into(), json!(mark.name()));
        }
        mark
    }

    /// In shared mode, the refusal of input to `window` while a modal dialog of its own is shown, for a toolkit that
    /// hands the synthetic `FocusIn` of that input's session to the dialog, asking for the dialog's activation (Qt,
    /// `families.rs` `relays_focus_to_modal`; the design session's ruling A). A dialog that cannot be looked for is a
    /// refusal too: the window or its client may be gone.
    fn modal_refusal(&mut self, window: u32) -> Option<String> {
        if self.cfg.desktop != DesktopMode::Shared {
            return None;
        }
        let relays = self.family_of(window).is_some_and(|f| f.relays_focus_to_modal)
            || self.qt_without_toolkit(window).is_some();
        if !relays {
            return None;
        }
        let dialog = match self.x.modal_transient_of(window) {
            Ok(dialog) => dialog?,
            Err(error) => return Some(format!("{error:#}")),
        };
        self.extra.insert("modal_dialog".into(), json!(dialog));
        let app = self
            .x
            .get_window(window)
            .map(|i| i.app)
            .unwrap_or_else(|_| format!("x11:{window}"));
        Some(modal_sentence(&app, window, dialog))
    }

    /// A drag's pacing: the flags' where they fix it, else the family of the window it goes to; no window, or an
    /// unlisted family, is no wait.
    fn drag_pacing_for(&mut self, window: Option<x11rb::protocol::xproto::Window>) -> DragPacing {
        if let Some(fixed) = self.cfg.pacing.drag {
            return fixed;
        }
        let Some(window) = window else {
            return DragPacing::NONE;
        };
        let found = self.family_of(window);
        let pacing = found.map_or(DragPacing::NONE, |f| f.drag);
        self.extra.insert(
            "drag_pacing".into(),
            json!({
                "family": found.map(|f| f.name),
                "evidence": found.map(|f| f.evidence),
                "step_us": pacing.step.as_micros() as u64,
                "elapsed": pacing.elapsed,
                "rest_ms": pacing.rest.as_millis() as u64,
                "held_step_us": pacing.held_step.as_micros() as u64,
                "held_rest_ms": pacing.held_rest.as_millis() as u64,
                "held_lead_pause": pacing.held_lead_pause,
                "press_ms": pacing.press.as_millis() as u64,
                "release_ms": pacing.release.as_millis() as u64,
            }),
        );
        pacing
    }

    /// Runs `f` on the accessibility bus, connecting first if needed; a broken connection is reopened once.
    /// [`Engine::with_bus`] done by `deadline`: the bus's address and the engine's connection to it, when it has none
    /// yet, are had by then too (`Bus::connect`), so a bus that accepts and stays silent costs no more than the
    /// deadline; a connection found broken is made again only while time is left.
    fn with_bus_by<T>(&mut self, deadline: std::time::Instant, mut f: impl FnMut(&mut Bus) -> Result<T>) -> Result<T> {
        loop {
            if self.bus.is_none() {
                let address = atspi::bus_address_by(&self.x, Some(deadline))?;
                self.bus = Some(Bus::connect(&address, Some(deadline))?);
            }
            let bus = self.bus.as_mut().expect("connected above");
            match f(bus) {
                Err(error) if error.downcast_ref::<Broken>().is_some() => {
                    self.drop_bus();
                    if std::time::Instant::now() >= deadline {
                        return Err(error);
                    }
                }
                other => return other,
            }
        }
    }

    fn with_bus<T>(&mut self, mut f: impl FnMut(&mut Bus, &mut X11) -> Result<T>) -> Result<T> {
        for attempt in 0..2 {
            if self.bus.is_none() {
                let address = atspi::bus_address(&self.x)?;
                self.bus = Some(Bus::connect(&address, None)?);
            }
            let bus = self.bus.as_mut().expect("connected above");
            match f(bus, &mut self.x) {
                Err(error) if error.downcast_ref::<Broken>().is_some() && attempt == 0 => self.drop_bus(),
                Err(error) if error.downcast_ref::<Broken>().is_some() => {
                    self.drop_bus();
                    return Err(error);
                }
                other => return other,
            }
        }
        unreachable!("the second attempt returns")
    }

    fn list_windows(&mut self, input: Option<Value>) -> Result<Value> {
        let _: NoInput = parse_input(input)?;
        Ok(serde_json::to_value(self.x.list_windows()?)?)
    }

    fn get_window_state(&mut self, input: Option<Value>) -> Result<Value> {
        let input: GetWindowStateInput = parse_input(input)?;
        let id = input.window.id;
        let info = self.x.get_window(id)?;
        let window = self.cfg.window;
        let mut read_stats = tree::ReadStats::default();
        let mut frame_app = None;
        let at_spi = self.with_bus(|bus, x| {
            let associated = match atspi::associate(bus, x, &info)? {
                Association::Frame(associated) => associated,
                Association::Identity(unassociated) => return Ok(Observed::Refused(unassociated)),
                Association::NoMatch(leave) | Association::Refused(_, leave) => return Ok(Observed::Fallback(leave)),
            };
            frame_app = Some(associated.clone());
            let read = tree::read(bus, &associated.frame, window).map(|(tree, stats)| {
                read_stats = stats;
                tree
            });
            match associated.fallback() {
                // the vendor's own match: an error is its fallback, and so is a root that fails to read (behaviour §4)
                Some(leave) => {
                    Ok(read?.map_or(Observed::Fallback(leave), |tree| Observed::Tree(tree, associated.told)))
                }
                // one of cua's own routes: the association is confirmed again once its tree is read, since a toolkit
                // may correct the `active` state a moment after an activation, and a read that began on the previous
                // active window's frame is refused, not answered with that window's tree
                None => Ok(own_route_read(id, associated.told, read, || associated.confirm(bus, x))),
            }
        });
        let mut no_provider = false;
        let (tree, source, told) = match at_spi {
            Ok(Observed::Tree(tree, told)) => (tree, "at_spi", Some(told)),
            // never the X11 fallback, which would look like an empty window (Design, Window association)
            Ok(Observed::Refused(unassociated)) => {
                self.extra
                    .insert("tree".into(), json!({ "identity": unassociated.name() }));
                return Err(unassociated.into_error());
            }
            Ok(Observed::Fallback(leave)) => {
                no_provider = leave.no_provider();
                (self.x.fallback_tree(id, leave)?, "x11", None)
            }
            // cua's own routes answer no error here (`atspi::associate`, `own_route_read`): this is the vendor's
            Err(_) => (
                self.x.fallback_tree(id, atspi::Fallback::after_vendor_error())?,
                "x11",
                None,
            ),
        };
        // a bare frame of an Electron application is asked to turn its accessibility on (#228), and the frame read
        // again until its content comes or the wait's bound passes (`wait.rs`)
        let (tree, waited) = if source == "at_spi"
            && let Some(associated) = frame_app.as_ref()
        {
            let mut on = FrameApp {
                engine: self,
                associated,
                window: id,
            };
            let (tree, stats, outcome) = crate::ask::after_read(input.tree_wanted(), tree, read_stats, &mut on);
            read_stats = stats;
            if let Some(record) = outcome.record() {
                self.extra.insert("ask".into(), record);
            }
            (tree, outcome.waited)
        } else {
            (tree, None)
        };
        // an Electron window's tree that is not there says why (#228, `unavailable.rs`): its process is not on the bus,
        // or its application was asked and its frame was still alone at the wait's bound; the role is read only for a
        // window whose process is not on the bus
        let report = crate::unavailable::Report {
            tree_wanted: input.tree_wanted(),
            no_provider,
            waited: waited.as_ref(),
        };
        let unavailable = crate::unavailable::reason(&report, || self.x.role_exactly(id));
        self.extra.insert(
            "tree".into(),
            json!({
                "source": source,
                "identity": told.map(atspi::Told::name),
                "admitted": read_stats.admitted,
                "discovered": read_stats.discovered,
                "wasted_calls": read_stats.wasted_calls,
                "tables_sampled": read_stats.tables_sampled,
                "tables_listed": read_stats.tables_listed,
                "hit_tests": read_stats.hit_tests,
                "truncated": read_stats.truncated,
            }),
        );
        let tree = match input.query.as_deref() {
            Some(query) => tree::filter(tree, query),
            None => tree,
        };
        let mut screenshots = Vec::new();
        // a minimized window has no contents to capture: no screenshot, which the facade answers as unavailable
        if input.include_screenshot.unwrap_or(true) && info.minimized != Some(true) {
            let (rgb, width, height) = self.x.capture_window(id)?;
            if let Some(w) = self.x.last_capture_wait.take() {
                let ms = |d: std::time::Duration| d.as_secs_f64() * 1000.0;
                self.extra.insert(
                    "capture".into(),
                    json!({
                        "wait_ms": ms(w.waited),
                        "reason": w.reason.name(),
                        "unobscured": w.unobscured,
                        "offscreen": w.offscreen,
                        "damage_ignored": w.ignored,
                        "damage_counted": w.counted,
                        "first_damage_ms": w.first.map(ms),
                    }),
                );
            }
            screenshots.push(json!({ "filepath": self.save_screenshot(&rgb, width, height)? }));
        }
        let mut state =
            json!({ "ax_tree": tree, "ax_tree_source": source, "screenshots": screenshots, "window": info });
        if let Some(truncated) = reported_truncation(source, read_stats.truncated) {
            state["truncated"] = json!(truncated);
        }
        if let Some(reason) = unavailable {
            state["tree_unavailable"] = reason.field();
        }
        Ok(state)
    }

    /// `capabilities` (Design, The capability report): the backend's capabilities and the device mode.
    fn capabilities(&mut self, input: Option<Value>) -> Result<Value> {
        let _: NoInput = parse_input(input)?;
        Ok(crate::caps::report(
            self.cfg.desktop,
            env!("CARGO_PKG_VERSION"),
            env!("CUA_ENGINE_GIT_SHA"),
        ))
    }

    /// `get_screenshot`: the desktop, one entry (behaviour §16).
    fn get_screenshot(&mut self, input: Option<Value>) -> Result<Value> {
        let _: NoInput = parse_input(input)?;
        let (rgb, width, height) = self.x.capture_desktop(self.cfg.mouse_size_px)?;
        if let Some(read) = self.x.last_desktop_read {
            self.extra.insert("desktop_read".into(), json!(read));
        }
        Ok(json!([{ "filepath": self.save_screenshot(&rgb, width, height)? }]))
    }

    /// `list_apps`: the desktop entries with their windows (behaviour §15).
    fn list_apps(&mut self, input: Option<Value>) -> Result<Value> {
        let _: NoInput = parse_input(input)?;
        let roots = apps::roots(|name| std::env::var_os(name));
        let path = std::env::var("PATH").ok();
        let entries = apps::discover(&roots, path.as_deref());
        let windows = self.x.list_windows()?;
        Ok(serde_json::to_value(apps::list_apps(&entries, &windows))?)
    }

    /// Encodes and writes a screenshot, returning its path.
    fn save_screenshot(&mut self, rgb: &[u8], width: u16, height: u16) -> Result<String> {
        let jpeg = crate::capture::encode_jpeg(rgb, width, height)?;
        let path = crate::capture::write_screenshot(&self.screenshot_dir()?, &jpeg)?;
        Ok(path
            .to_str()
            .ok_or_else(|| anyhow!("failed to convert screenshot filepath"))?
            .to_string())
    }

    /// The engine's private directory for screenshot files: created fresh on first use, owner-only, with an
    /// unpredictable name.
    fn screenshot_dir(&mut self) -> Result<PathBuf> {
        if let Some(dir) = &self.shot_dir {
            return Ok(dir.clone());
        }
        let dir = crate::capture::make_private_dir(&std::env::temp_dir())?;
        self.shot_dir = Some(dir.clone());
        Ok(dir)
    }

    /// The orderly exit: a `drag_handle` still held ended, every key still held released, an armed after-release watch
    /// run out, its drag's session and the sessions a hold kept open ended, the exit's settle waited out (`settle::EXIT_SETTLE`), the
    /// clipboard's owner stopped (CLIPBOARD goes with it, as the vendor's does), then the screenshot directory removed.
    /// With `exit_by` (a stop signal's: `serve::exit_by`), the watch's run-out and the settle end by then at the latest,
    /// so the exit's last steps come before the signal's backstop ends the process.
    pub fn shutdown(&mut self, exit_by: Option<Instant>) {
        // first, every key and button still held released, so no wait below keeps one down (the design session's
        // rulings, M4 T7b): a drag_handle between its start and its end ends as its own end would, its drop where the
        // pointer is, a Chromium handle's after-release watch armed and run out below; then the holds; then whatever
        // the ledger still has down (pressed.rs; normally nothing)
        if self.handle.is_some() {
            let _ = self.end_drag_handle(false);
        }
        self.inputs.release_held(&mut self.x);
        crate::pressed::release_rest(&self.x.conn, self.x.root);
        // an armed after-release watch then runs out its whole lifetime (`dnd::late_watch_end`), but after a stop signal
        // it ends by the exit's deadline less the exit's settle, 650 ms after the signal, so a take it reads by then
        // keeps its whole settle (300 ms, settle.rs) inside the backstop (the design session's ruling 893; the review
        // of task 115, P4: 0.4.2's first exit cut it 300 ms after the release); a late take inside it is still
        // cancelled, its Escape sent before the connections close and before the FocusOut of its drag's session and of
        // a session the exit released; collected then, the Escape is a key the settle below follows
        if let Some(watch) = &self.late_watch {
            watch.run_out_by(exit_by.map(|by| watch_end_at_exit(by, self.cfg.pacing.exit_settle)));
        }
        self.collect_late_watch(true);
        self.inputs.end_watched(&mut self.x);
        self.inputs.end_released(&mut self.x);
        self.report_sent();
        let _ = self.x.sync();
        // the exit drops every redirect it holds: input still queued in a covered Chromium window would be cut, so the
        // last input to such a window is given the exit's settle first (`settle::EXIT_SETTLE`)
        // a settle that would run past the exit's deadline (an Escape in the watch's last moments) ends there
        let until = self
            .inputs
            .exit_settle_until(&self.x)
            .map(|until| exit_by.map_or(until, |by| until.min(by)));
        let started = Instant::now();
        crate::settle::wait(until);
        if self.cfg.stats {
            let waited = until.map(|_| (started.elapsed().as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0);
            eprintln!(
                "{}",
                crate::wire::jsonl(&exit_stats_line(
                    waited,
                    std::mem::take(&mut self.extra),
                    &self.drop_settles
                ))
            );
        }
        self.clipboard = None;
        if let Some(dir) = self.shot_dir.take() {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
}

/// When the late-take watch ends at an orderly exit after a stop signal (the design session's ruling 893): the exit's
/// deadline (`serve::exit_by`) less the exit's settle, so a take the watch reads by then keeps its whole settle.
fn watch_end_at_exit(exit_by: Instant, exit_settle: std::time::Duration) -> Instant {
    exit_by.checked_sub(exit_settle).unwrap_or(exit_by)
}

#[cfg(test)]
mod exit_watch_tests {
    use super::watch_end_at_exit;
    use std::time::{Duration, Instant};

    #[test]
    fn at_an_orderly_exit_the_watch_ends_650_ms_after_the_stop_so_its_take_s_settle_is_whole() {
        // ruling 893: the watch ends at stop + 650 ms; a take read then gets its 300 ms settle, done at stop + 950,
        // the exit's last steps after it, all before the 1 s backstop
        let stop = Instant::now();
        let exit_by = crate::serve::exit_by_after(stop);
        let settle = crate::settle::EXIT_SETTLE;
        let end = watch_end_at_exit(exit_by, settle);
        assert_eq!(end, stop + Duration::from_millis(650));
        assert_eq!(
            end + settle,
            exit_by,
            "a take read at the watch's end settles whole by the exit's deadline"
        );
        assert!(exit_by < stop + crate::serve::EXIT_BACKSTOP);
    }
}

#[cfg(test)]
mod stats_line_tests {
    use super::{exit_stats_line, standalone_stats_line};
    use crate::drop_settle::{SecondRest, Settle, SettleCounts, Sync};
    use serde_json::json;

    fn counts() -> SettleCounts {
        let mut counts = SettleCounts::default();
        counts.count(
            &Settle::interrupted(Sync::Unasked, SecondRest::Needless, std::time::Duration::ZERO),
            false,
        );
        counts.activation_confirmed_a_failed_settle();
        counts
    }

    const SNAPSHOT: &str =
        r#"{"entered":1,"second_rest":0,"settle_failed_activation_confirmed":1,"skipped":0,"unsettled":1}"#;

    #[test]
    fn the_exit_line_carries_the_settles_snapshot_after_any_shutdown_release() {
        // the review of task 103: a held handle ended at the exit can settle, so the exit's own line says what the
        // engine's settles came to, all of the counts, with the exit settle's wait when there was one and whatever the
        // shutdown's release recorded
        let mut extra = serde_json::Map::new();
        extra.insert("handle".into(), json!({ "pressed": true }));
        let line = exit_stats_line(Some(2.5), extra, &counts());
        assert_eq!(line["stats"]["id"], json!(null));
        assert_eq!(line["stats"]["drop_settles"].to_string(), SNAPSHOT);
        // the line that is the snapshot's last: only the exit's carries `settle_final` (task 103's review)
        assert_eq!(line["stats"]["settle_final"], json!(true));
        assert_eq!(line["stats"]["exit_settle"], json!({ "waited_ms": 2.5 }));
        assert_eq!(line["stats"]["handle"], json!({ "pressed": true }));
        // no exit settle ran: no `exit_settle`, which a reader takes as proof that one did; the final snapshot still
        let quiet = exit_stats_line(None, serde_json::Map::new(), &SettleCounts::default());
        assert_eq!(quiet["stats"].get("exit_settle"), None, "no settle waited");
        assert_eq!(quiet["stats"]["settle_final"], json!(true));
        assert_eq!(
            quiet["stats"]["drop_settles"],
            json!({ "entered": 0, "second_rest": 0, "skipped": 0, "unsettled": 0, "settle_failed_activation_confirmed": 0 }),
            "a run whose engine never settled says so at its exit too"
        );
    }

    #[test]
    fn the_idle_release_line_carries_the_settles_snapshot() {
        let mut record = serde_json::Map::new();
        record.insert("idle_handle".into(), json!({ "app": "Electron" }));
        let line = standalone_stats_line(record, &counts());
        assert_eq!(line["stats"]["id"], json!(null));
        assert_eq!(line["stats"]["idle_handle"], json!({ "app": "Electron" }));
        assert_eq!(line["stats"]["drop_settles"].to_string(), SNAPSHOT);
        assert_eq!(
            line["stats"].get("settle_final"),
            None,
            "a line mid-run is no final snapshot"
        );
    }
}

#[cfg(test)]
mod settle_mark_tests {
    //! Ruling 837's per-drag marker (`settle_failed_activation_confirmed`), bound to the drag whose watch saw Chrome's
    //! activation confirm its failed settle, whichever path collects that watch (task 101's review, after d5c4a737).
    //! The drag itself needs an Electron source and a Chrome destination, which the live suite cannot make; each test
    //! leaves the engine as such a drag leaves it, its record built and its watch handed over with the activation
    //! already seen, and then runs the path that collects it.
    use super::Engine;
    use crate::dnd::{LateWatch, WatchEnd};
    use crate::wire::Request;
    use serde_json::{Value, json};

    const FIELD: &str = "settle_failed_activation_confirmed";

    /// An engine under `--stats` as a failed settle's drag leaves it: `record` its own, and its watch handed over and
    /// already ended, the activation come (`Quiet`).
    fn after_the_drag(record: (&str, Value)) -> Engine {
        let mut engine = Engine::new(super::Config {
            stats: true,
            ..crate::default_config()
        })
        .unwrap();
        engine.extra.insert(record.0.into(), record.1);
        let mut watch = LateWatch::around(std::thread::spawn(|| WatchEnd::Quiet));
        watch.settle_failed = true;
        while !watch.finished() {
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        engine.late_watch = Some(watch);
        engine
    }

    fn drag_record() -> (&'static str, Value) {
        ("drop_cursor", json!({ "settle": { "settled": false, FIELD: false } }))
    }

    fn handle_record() -> (&'static str, Value) {
        (
            "handle",
            json!({ FIELD: false, "drop_cursor": { "settle": { "settled": false, FIELD: false } } }),
        )
    }

    /// #572: a request's `--stats` line is one JSONL line whatever its records hold: U+2028 and U+2029 in a record's
    /// string are written as their escapes, the value unchanged.
    #[test]
    #[cfg_attr(not(feature = "live"), ignore = "needs an X display (--features live)")]
    fn a_stats_line_escapes_ls_and_ps() {
        let mut engine = after_the_drag(drag_record());
        let title = format!("a{}b{}c", '\u{2028}', '\u{2029}');
        engine.extra.insert("window".into(), json!({ "title": title }));
        let line = engine.stats_line(json!(1), "list_windows".into(), std::time::Duration::ZERO, true);
        assert!(!line.contains('\u{2028}') && !line.contains('\u{2029}'), "{line:?}");
        let read: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(read["stats"]["window"]["title"], json!(title));
    }

    #[test]
    #[cfg_attr(not(feature = "live"), ignore = "needs an X display (--features live)")]
    fn an_activation_seen_before_the_reply_is_assembled_marks_the_drag_s_own_line() {
        // the watch ended before the reply was composed, so the request collects it, not the line's wait
        let mut engine = after_the_drag(drag_record());
        let response = engine.handle(Request {
            id: json!(1),
            command: "capabilities".into(),
            input: None,
        });
        assert!(response.ok, "{:?}", response.error);
        let line: Value = serde_json::from_str(&engine.request_stats_line().expect("--stats")).unwrap();
        assert_eq!(line["stats"]["drop_settles"][FIELD], json!(1), "counted: {line}");
        assert_eq!(
            line["stats"]["drop_cursor"]["settle"][FIELD],
            json!(true),
            "marked: {line}"
        );
    }

    #[test]
    #[cfg_attr(not(feature = "live"), ignore = "needs an X display (--features live)")]
    fn a_watch_stopped_by_an_idle_release_or_the_exit_marks_the_release_s_own_record() {
        // the idle release and the exit stop the watch of the release they made, and write that record themselves
        let mut engine = after_the_drag(handle_record());
        engine.collect_late_watch(true);
        assert_eq!(engine.drop_settles.record()[FIELD], json!(1));
        assert_eq!(engine.extra["handle"][FIELD], json!(true));
        assert_eq!(engine.extra["handle"]["drop_cursor"]["settle"][FIELD], json!(true));
    }
}

#[cfg(test)]
mod tests {
    use super::{
        Observed, acts, confirmed_by, input_window, minimized_sentence, modal_sentence, own_route_read,
        reported_truncation,
    };
    use crate::atspi::{Told, Unassociated};
    use crate::tree::{self, AxNode, Truncated};
    use serde_json::json;
    use std::time::{Duration, Instant};

    fn node() -> AxNode {
        AxNode {
            actions: None,
            children: Vec::new(),
            description: None,
            id: ":1.2:/frame".into(),
            name: None,
            role: "frame".into(),
            states: None,
            value: None,
        }
    }

    #[test]
    fn a_frame_found_by_cuas_own_routes_answers_its_tree_only_once_confirmed() {
        let refused = |observed: Observed| match observed {
            Observed::Refused(Unassociated::Changed(7)) => "changed",
            Observed::Refused(Unassociated::Failed(_)) => "failed",
            other => panic!("refused, not {other:?}"),
        };
        let confirmed = || Ok(true);
        assert!(matches!(
            own_route_read(7, Told::Active, Ok(Some(node())), confirmed),
            Observed::Tree(_, Told::Active)
        ));
        // whatever the read or the confirmation does, a sentence or an error, never the X11 tree
        assert_eq!(
            refused(own_route_read(7, Told::Position, Ok(Some(node())), || Ok(false))),
            "changed"
        );
        assert_eq!(
            refused(own_route_read(7, Told::Active, Ok(Some(node())), || anyhow::bail!(
                "bus timeout"
            ))),
            "failed"
        );
        assert_eq!(
            refused(own_route_read(7, Told::Caption, Ok(None), confirmed)),
            "changed",
            "a root that fails"
        );
        assert_eq!(
            refused(own_route_read(
                7,
                Told::Position,
                Err(anyhow::anyhow!("bus timeout")),
                confirmed
            )),
            "failed"
        );
        let mut asked = false;
        own_route_read(7, Told::Position, Ok(None), || {
            asked = true;
            Ok(true)
        });
        assert!(!asked, "no tree, nothing to confirm");
    }

    /// Fix wave 1 of #228 T2: a read the wait makes is the answer only once the association is confirmed again, by the
    /// wait's deadline.
    #[test]
    fn a_read_in_the_wait_is_kept_only_once_its_frame_is_confirmed_again_by_the_deadline() {
        let start = Instant::now();
        let deadline = start + Duration::from_millis(100);
        let read = || Some((Some(node()), tree::ReadStats::default()));
        let before = || start + Duration::from_millis(50);
        let after = || deadline + Duration::from_millis(1);
        let kept = confirmed_by(7, read(), deadline, before, || Ok(true)).unwrap();
        assert_eq!(kept.map(|(tree, _)| tree), Some(Some(node())));
        let changed = confirmed_by(7, read(), deadline, before, || Ok(false)).unwrap_err();
        assert!(
            changed.to_string().contains("identity changed") && changed.to_string().contains("7"),
            "{changed}"
        );
        assert!(confirmed_by(7, read(), deadline, before, || anyhow::bail!("bus timeout")).is_err());
        // a confirmation that outran the deadline, whatever it said, is no answer: the wait ends at its bound
        for said in [true, false] {
            assert!(confirmed_by(7, read(), deadline, after, || Ok(said)).unwrap().is_none());
        }
        assert!(
            confirmed_by(7, read(), deadline, after, || anyhow::bail!("past"))
                .unwrap()
                .is_none()
        );
        // a read cut by the deadline, or a frame whose role failed, has nothing to confirm
        for nothing in [None, Some((None, tree::ReadStats::default()))] {
            let mut asked = false;
            let passed = confirmed_by(7, nothing.clone(), deadline, before, || {
                asked = true;
                Ok(true)
            })
            .unwrap();
            assert_eq!(passed.map(|(tree, _)| tree.is_none()), nothing.map(|_| true));
            assert!(!asked);
        }
    }

    #[test]
    fn truncation_is_reported_only_for_an_accessibility_read_that_cut_something() {
        let cut = Truncated {
            nodes: 12,
            depth: 2,
            failed: 1,
        };
        assert_eq!(reported_truncation("at_spi", cut), Some(cut));
        assert_eq!(
            json!(reported_truncation("at_spi", cut)),
            json!({"nodes": 12, "depth": 2, "failed": 1})
        );
        assert_eq!(
            reported_truncation("at_spi", Truncated::default()),
            None,
            "omitted when every count is 0"
        );
        assert_eq!(reported_truncation("x11", cut), None, "the X11 fallback is no read");
    }

    #[test]
    fn a_minimized_window_refuses_every_window_targeted_input_but_releases_reads_and_activation() {
        let window = json!({"window": {"id": 77, "app": "gedit", "minimized": true}});
        for command in [
            "press_key",
            "key_down",
            "click",
            "move",
            "scroll",
            "drag",
            "perform_secondary_action",
            "type_text",
            "type_characters",
            "clipboard_write",
            // its Copy is an element action, or a context menu and an Escape
            "clipboard_read",
        ] {
            assert_eq!(input_window(command, Some(&window)), Some(77), "{command} is refused");
        }
        for command in [
            // releases always run
            "key_up",
            "clipboard_release",
            "drag_handle",
            // the remedy the sentence names
            "activate_window",
            // reads: the tree is read and the screenshot is answered as unavailable
            "get_window_state",
            "list_windows",
            "capabilities",
            "launch_app",
            "preflight",
            "no_such_command",
        ] {
            assert_eq!(input_window(command, Some(&window)), None, "{command} is not refused");
        }
        assert_eq!(
            input_window("press_key", Some(&json!({"key": "a"}))),
            None,
            "the desktop route"
        );
        assert_eq!(
            input_window("press_key", Some(&json!({"window": null, "key": "a"}))),
            None
        );
        assert_eq!(input_window("press_key", None), None);
        assert_eq!(
            input_window("press_key", Some(&json!({"window": {"id": "77"}}))),
            None,
            "a malformed window is the request's own error"
        );
        assert_eq!(minimized_sentence(77), "Window 77 is minimized; activate it first");
    }

    #[test]
    fn a_window_its_modal_dialog_blocks_is_refused_naming_the_dialog_to_send_the_input_to() {
        // the same requests as the minimized refusal (input_window, above): each opens the window's input session,
        // whose synthetic FocusIn Qt hands to the dialog; releases, reads and activation are not refused
        assert_eq!(
            modal_sentence("org.kde.kate", 6291462, 6291476),
            "org.kde.kate window 6291462 is blocked by its modal dialog, window 6291476, which takes the desktop's \
             focus on background input to the window; nothing was sent: send the input to the dialog, or use a \
             dedicated desktop"
        );
    }

    #[test]
    fn a_late_drag_and_drop_refuses_only_requests_that_send_input_or_change_state() {
        for command in [
            "press_key",
            "key_down",
            "click",
            "move",
            "move_relative",
            "scroll",
            "drag",
            "perform_secondary_action",
            "activate_window",
            "launch_app",
            "clipboard_write",
            "type_text",
            "type_characters",
            // sends nothing itself: it stands for an action taken by another route (the wrapper's supervisor launch)
            "preflight",
        ] {
            assert!(acts(command, None), "{command} acts");
        }
        for command in [
            "list_windows",
            "list_apps",
            "get_screenshot",
            "get_window_state",
            "clipboard_read",
            "capabilities",
            "key_up",
            "clipboard_release",
            // the service's release of a handle whose REPL state is gone: a release, which always runs
            "release_handle",
            "no_such_command",
        ] {
            assert!(!acts(command, None), "{command} runs");
        }
        assert!(acts("drag_handle", Some(&json!({"action": "start", "x": 1, "y": 1}))));
        assert!(acts("drag_handle", Some(&json!({"action": "move_to", "x": 1, "y": 1}))));
        assert!(
            !acts("drag_handle", Some(&json!({"action": "end"}))),
            "a held button's release runs"
        );
    }
}
