//! The device mode and the capability report, live (Design, Device mode and the foreground route; The capability
//! report; Acceptance 8): the engine binary over its wire, against bare X windows of the test's own whose `WM_CLASS`
//! names a listed family (`families.rs`: xterm ignores synthetic keys always, Gecko ignores synthetic clicks unless
//! its window is fully unobscured). Each window records the input events it receives and whether each was synthetic
//! (`SendEvent`, the background route) or real (XTEST, the desktop and foreground routes), so "nothing was sent" and
//! "the foreground route" are read from the window itself, on a display with no window manager (the CI gate's Xvfb).
//!
//!   xvfb-run -a dbus-run-session --dbus-daemon="$PWD/tests/dbus-daemon-quiet" -- cargo test --features live -- --test-threads 1

#![cfg(feature = "live")]

mod support;

use serde_json::{Value, json};
use std::sync::mpsc;
use std::thread::sleep;
use std::time::{Duration, Instant};
use support::Engine;
use x11rb::connection::Connection;
use x11rb::protocol::Event;
use x11rb::protocol::xproto::{
    AtomEnum, ConfigureWindowAux, ConnectionExt as _, CreateWindowAux, EventMask, PropMode, StackMode, Window,
    WindowClass,
};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

/// How long a window may take to show an event the engine sent, and how long one shows that nothing arrives.
const SETTLE: Duration = Duration::from_millis(400);
const SENTENCE: &str = " does not accept background input; use a dedicated desktop or activate the window first";

/// One input event a probe window received: its kind and whether it came through `SendEvent`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Input {
    KeyPress { sent: bool },
    KeyRelease { sent: bool },
    ButtonPress { button: u8, sent: bool },
    ButtonRelease { button: u8, sent: bool },
}

/// A bare top-level window of the test's own, on its own X connection, with this `WM_CLASS`; destroyed on drop.
struct Probe {
    conn: RustConnection,
    root: Window,
    id: Window,
}

impl Probe {
    fn open(class: &str, (x, y, width, height): (i16, i16, u16, u16)) -> Probe {
        let (conn, screen) = x11rb::connect(None).expect("an X connection");
        let screen = &conn.setup().roots[screen];
        let root = screen.root;
        let id = conn.generate_id().unwrap();
        let mask = EventMask::KEY_PRESS
            | EventMask::KEY_RELEASE
            | EventMask::BUTTON_PRESS
            | EventMask::BUTTON_RELEASE
            | EventMask::STRUCTURE_NOTIFY;
        let aux = CreateWindowAux::new()
            .background_pixel(screen.white_pixel)
            .event_mask(mask);
        conn.create_window(0, id, root, x, y, width, height, 0, WindowClass::INPUT_OUTPUT, 0, &aux)
            .unwrap();
        let wm_class = format!("probe\0{class}\0");
        conn.change_property8(
            PropMode::REPLACE,
            id,
            AtomEnum::WM_CLASS,
            AtomEnum::STRING,
            wm_class.as_bytes(),
        )
        .unwrap();
        let title = format!("cua-engine-live-device-{class}-{}", std::process::id());
        conn.change_property8(
            PropMode::REPLACE,
            id,
            AtomEnum::WM_NAME,
            AtomEnum::STRING,
            title.as_bytes(),
        )
        .unwrap();
        conn.map_window(id).unwrap();
        conn.flush().unwrap();
        let probe = Probe { conn, root, id };
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if let Some(Event::MapNotify(_)) = probe.conn.poll_for_event().unwrap() {
                break;
            }
            assert!(Instant::now() < deadline, "the probe window maps");
            sleep(Duration::from_millis(10));
        }
        probe
    }

    /// The input events received since the last call, waiting `SETTLE` for any still on their way.
    fn inputs(&self) -> Vec<Input> {
        sleep(SETTLE);
        // A round trip on the window's own connection, so every event the server queued to it before is read. A
        // background drag sends the window some 1,800 synthetic events, one socket write each, and the socket holds
        // 278 of them: the rest wait in the server until the window reads, and a drain alone stopped short of the
        // release whenever it found the socket empty before the server refilled it (task 75, evidence
        // `m4/drag-control-race/`).
        self.conn.sync().unwrap();
        let mut seen = Vec::new();
        while let Some(event) = self.conn.poll_for_event().unwrap() {
            let sent = event.sent_event();
            seen.push(match event {
                Event::KeyPress(_) => Input::KeyPress { sent },
                Event::KeyRelease(_) => Input::KeyRelease { sent },
                Event::ButtonPress(e) => Input::ButtonPress { button: e.detail, sent },
                Event::ButtonRelease(e) => Input::ButtonRelease { button: e.detail, sent },
                _ => continue,
            });
        }
        seen
    }

    /// Whether the X input focus is this window.
    fn has_focus(&self) -> bool {
        self.conn.get_input_focus().unwrap().reply().unwrap().focus == self.id
    }

    /// Whether this window is stacked above `other` among the root's children.
    fn above(&self, other: &Probe) -> bool {
        let children = self.conn.query_tree(self.root).unwrap().reply().unwrap().children;
        let at = |w| children.iter().position(|&c| c == w).unwrap();
        at(self.id) > at(other.id)
    }

    /// The input focus put on the root, as no window manager leaves it, so an activation shows.
    fn unfocus(&self) {
        self.conn
            .set_input_focus(
                x11rb::protocol::xproto::InputFocus::POINTER_ROOT,
                x11rb::NONE,
                x11rb::CURRENT_TIME,
            )
            .unwrap();
        self.conn.sync().unwrap();
    }

    /// Raised above every other window.
    fn raise(&self) {
        self.conn
            .configure_window(self.id, &ConfigureWindowAux::new().stack_mode(StackMode::ABOVE))
            .unwrap();
        self.conn.sync().unwrap();
    }

    fn target(&self) -> Value {
        json!({"id": self.id})
    }
}

impl Drop for Probe {
    fn drop(&mut self) {
        let _ = self.conn.destroy_window(self.id);
        let _ = self.conn.flush();
    }
}

/// The application name the engine's sentence uses for a window: `list_windows`' `app`.
fn app_of(engine: &mut Engine, window: Window) -> String {
    let windows = engine.request("list_windows", json!({})).unwrap();
    windows
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == json!(window))
        .and_then(|w| w["app"].as_str())
        .map(str::to_string)
        .expect("the probe window is listed")
}

/// What a late drag and drop leaves pending (`dnd::pending_notice`), as every reply carries it, and as the first acting
/// request, `command`, is refused with it (`dnd::pending_refusal`).
fn late_cause(app: &str) -> String {
    format!(
        "Pending from your last drag, a late drag and drop: {app} started a drag and drop after your drag into it ended, \
         so the drag did not end as it answered; it may have dropped and changed the desktop"
    )
}
fn late_notice(app: &str) -> String {
    format!(
        "{}. Read the window before sending input again: your next input request will not be run",
        late_cause(app)
    )
}
fn late_refusal(app: &str, command: &str) -> String {
    format!(
        "{}; this {command} request was not run, so read the window before sending it again",
        late_cause(app)
    )
}
/// The same for a drop its target did not confirm.
fn unconfirmed_cause(app: &str) -> String {
    format!(
        "Pending from your last drag, an unconfirmed drop: your drag into {app} began a drag and drop, and {app} did not \
         confirm a drop after the release, so the drop may not have landed as the drag answered"
    )
}
fn unconfirmed_notice(app: &str) -> String {
    format!(
        "{}. Read the window before sending input again: your next input request will not be run",
        unconfirmed_cause(app)
    )
}
fn unconfirmed_refusal(app: &str, command: &str) -> String {
    format!(
        "{}; this {command} request was not run, so read the window before sending it again",
        unconfirmed_cause(app)
    )
}
/// Whether `sentence` is the refusal of `command` after the watch of a drag into `app` failed (its cause in between).
fn is_watch_failed_refusal(sentence: &str, app: &str, command: &str) -> bool {
    sentence.starts_with(&format!(
        "Pending from your last drag, a failed watch: the drag-and-drop watch after your drag into {app} failed ("
    )) && sentence.ends_with(&format!(
        "), so a drop may have happened unseen and changed the desktop; this {command} request was not run, so read the \
         window before sending it again"
    ))
}

fn sent(inputs: &[Input]) -> bool {
    inputs.iter().all(|i| match i {
        Input::KeyPress { sent } | Input::KeyRelease { sent } => *sent,
        Input::ButtonPress { sent, .. } | Input::ButtonRelease { sent, .. } => *sent,
    })
}

#[test]
fn capabilities_reports_the_x11_backend_and_the_device_mode_it_was_started_with() {
    support::fresh_display();
    let version = std::process::Command::new(support::engine_bin())
        .arg("--version")
        .output()
        .unwrap();
    let version = String::from_utf8(version.stdout).unwrap();
    let (semver, build) = version
        .trim()
        .strip_prefix("cua-engine ")
        .and_then(|rest| rest.split_once(' '))
        .expect("cua-engine <version> (<build>)");
    let build = build.trim_matches(|c| c == '(' || c == ')');
    for (options, mode) in [(&[][..], "shared"), (&["--desktop", "dedicated"][..], "dedicated")] {
        let mut engine = Engine::start_with(options);
        assert_eq!(
            engine.request("capabilities", json!({})),
            Ok(json!({
                "backend": "x11",
                "tree": "at_spi",
                "input": {"background": true, "desktop": true},
                "capture": {"window": "retained", "desktop": true},
                "text": {"paste": "verified", "literal": true},
                "desktop": mode,
                "version": semver,
                "build": build,
            }))
        );
    }
    let mut engine = Engine::start();
    assert!(
        engine
            .request("capabilities", json!({"extra": 1}))
            .unwrap_err()
            .contains("unknown field"),
        "capabilities takes no input"
    );
}

/// xterm (class `XTerm`) ignores synthetic keys always: in shared mode `press_key`, `key_down` and `key_up` are refused
/// with nothing sent; in dedicated mode the window is activated and the keys arrive through XTEST, a hold released on
/// the route it was made on. Its clicks are not listed and stay on the background route in either mode.
#[test]
fn keys_to_a_family_that_ignores_them_are_refused_when_shared_and_sent_to_the_activated_window_when_dedicated() {
    support::fresh_display();
    let xterm = Probe::open("XTerm", (0, 0, 320, 200));
    let mut shared = Engine::start();
    let refusal = format!("{}{SENTENCE}", app_of(&mut shared, xterm.id));
    for (command, input) in [
        ("press_key", json!({"window": xterm.target(), "key": "a"})),
        ("key_down", json!({"window": xterm.target(), "key": "shift"})),
        ("key_up", json!({"window": xterm.target(), "key": "shift"})),
        ("type_characters", json!({"window": xterm.target(), "text": "a"})),
    ] {
        assert_eq!(shared.request(command, input), Err(refusal.clone()), "{command}");
    }
    assert_eq!(xterm.inputs(), vec![], "nothing was sent");
    // a click is not a listed kind for xterm: the background route, synthetic events
    shared
        .request("click", json!({"window": xterm.target(), "x": 20, "y": 20}))
        .unwrap();
    let clicked = xterm.inputs();
    assert_eq!(clicked.len(), 2, "{clicked:?}");
    assert!(
        sent(&clicked),
        "the background route's events are synthetic: {clicked:?}"
    );
    drop(shared);

    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    xterm.unfocus();
    dedicated
        .request("press_key", json!({"window": xterm.target(), "key": "a"}))
        .unwrap();
    assert!(xterm.has_focus(), "the foreground route activated the window");
    let typed = xterm.inputs();
    assert_eq!(
        typed,
        vec![Input::KeyPress { sent: false }, Input::KeyRelease { sent: false }],
        "real key events, through XTEST"
    );
    // a bad key is refused before the window is activated
    xterm.unfocus();
    assert!(
        dedicated
            .request("press_key", json!({"window": xterm.target(), "key": "nosuchkey"}))
            .is_err()
    );
    assert!(!xterm.has_focus(), "a refused key activates nothing");
    // a hold made on the foreground route is released on it, the window activated again
    dedicated
        .request("key_down", json!({"window": xterm.target(), "key": "shift"}))
        .unwrap();
    assert_eq!(xterm.inputs(), vec![Input::KeyPress { sent: false }]);
    xterm.unfocus();
    dedicated
        .request("key_up", json!({"window": xterm.target(), "key": "shift"}))
        .unwrap();
    assert!(xterm.has_focus(), "activated again for the release");
    assert_eq!(xterm.inputs(), vec![Input::KeyRelease { sent: false }]);
    // no hold left: a second key_up is a no-op
    dedicated
        .request("key_up", json!({"window": xterm.target(), "key": "shift"}))
        .unwrap();
    assert_eq!(xterm.inputs(), vec![]);
}

/// Gecko (class `firefox`) takes background pointer input only while the real pointer is in its window (T19, evidence
/// `m4/pointer-route/`): the deepest window the server finds under the pointer is the window or below it. With the
/// pointer in its visible part, a click, a scroll, a move and a drag take the background route in shared mode, a window
/// over part of it or not; with the pointer under that window or outside, they are refused in shared mode with nothing
/// sent, its keys still go, and in dedicated mode the window is activated, raised and clicked through XTEST. With
/// `--ignore-pointer` (measurement only) the pointer is not judged.
#[test]
fn gecko_pointer_input_takes_the_background_route_only_while_the_real_pointer_is_in_its_window() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    pointer_to(100, 60);
    let mut shared = Engine::start();
    let refusal = format!("{}{SENTENCE}", app_of(&mut shared, firefox.id));
    let pressing = || {
        vec![
            ("click", json!({"window": firefox.target(), "x": 40, "y": 40})),
            (
                "scroll",
                json!({"window": firefox.target(), "x": 40, "y": 40, "direction": "down", "pixels": 100}),
            ),
            (
                "drag",
                json!({"window": firefox.target(), "path": [{"x": 20, "y": 20}, {"x": 180, "y": 100}]}),
            ),
        ]
    };
    let moving = || ("move", json!({"window": firefox.target(), "x": 60, "y": 60}));
    let sent_each = |engine: &mut Engine, what: &str| {
        for (command, input) in pressing() {
            engine.request(command, input).unwrap();
            let received = firefox.inputs();
            assert_eq!(
                received.len(),
                2,
                "{what}: {command}: a press and a release: {received:?}"
            );
            assert!(sent(&received), "{what}: {command}: the background route: {received:?}");
        }
        let (command, input) = moving();
        engine.request(command, input).unwrap();
    };
    sent_each(&mut shared, "the pointer in it, nothing over it");
    let cover = Probe::open("Cover", (200, 120, 200, 200));
    sent_each(&mut shared, "the pointer in its visible part, a window over part of it");
    for (place, (x, y)) in [("under the cover", (300, 180)), ("outside the window", (600, 500))] {
        pointer_to(x, y);
        let right = (
            "click",
            json!({"window": firefox.target(), "x": 40, "y": 40, "mouse_button": "right", "click_count": 2}),
        );
        for (command, input) in pressing().into_iter().chain([moving(), right]) {
            assert_eq!(
                shared.request(command, input),
                Err(refusal.clone()),
                "{place}: {command}"
            );
        }
        assert_eq!(firefox.inputs(), vec![], "{place}: nothing was sent");
        shared
            .request("press_key", json!({"window": firefox.target(), "key": "a"}))
            .unwrap();
        let keyed = firefox.inputs();
        assert_eq!(keyed.len(), 2, "{place}: keys are not listed for Gecko: {keyed:?}");
        assert!(sent(&keyed));
    }
    drop(shared);
    // measurement only: the pointer not judged, so the harness can count what Gecko does with such input
    let mut measuring = Engine::start_with(&["--ignore-pointer"]);
    sent_each(&mut measuring, "--ignore-pointer, the pointer outside");
    drop(measuring);

    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    firefox.unfocus();
    cover.raise();
    assert!(cover.above(&firefox));
    // the pointer outside: the foreground route raises the window first, so the click lands in it
    dedicated
        .request("click", json!({"window": firefox.target(), "x": 40, "y": 40}))
        .unwrap();
    assert!(firefox.has_focus() && firefox.above(&cover), "activated and raised");
    assert_eq!(
        firefox.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false }
        ],
        "real button events, through XTEST"
    );
    assert_eq!(cover.inputs(), vec![], "nothing reached the window that covered it");
    // under the cover again: a scroll through the foreground route, one wheel step as real button 5 events
    firefox.unfocus();
    cover.raise();
    pointer_to(300, 180);
    dedicated
        .request(
            "scroll",
            json!({"window": firefox.target(), "x": 300, "y": 180, "direction": "down", "pixels": 100}),
        )
        .unwrap();
    assert!(firefox.has_focus() && firefox.above(&cover));
    assert_eq!(
        firefox.inputs(),
        vec![
            Input::ButtonPress { button: 5, sent: false },
            Input::ButtonRelease { button: 5, sent: false }
        ]
    );
}

/// A Gecko drag whose real pointer leaves the window while it runs never answers success (T19): Gecko stops taking the
/// drag's events once the pointer is out, so the engine reports it, whether the pointer stays out or comes back before
/// the release. A drag the pointer stays in for answers success.
#[test]
fn a_gecko_drag_the_real_pointer_leaves_while_it_runs_is_reported() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 400, 300));
    let mut shared = Engine::start();
    let app = app_of(&mut shared, firefox.id);
    // a zigzag, every corner a rest of the browsers' pacing: a drag of a few hundred milliseconds
    let path: Vec<Value> = (0..12)
        .map(|i| json!({"x": 20 + 30 * i, "y": if i % 2 == 0 { 40 } else { 200 }}))
        .collect();
    let drag = json!({"window": firefox.target(), "path": path});
    pointer_to(350, 280);
    shared.request("drag", drag.clone()).unwrap();
    assert_eq!(firefox.inputs().len(), 2, "the pointer stayed in: a plain drag");
    for (what, back) in [("left and stayed out", false), ("left and came back", true)] {
        pointer_to(350, 280);
        let mover = std::thread::spawn(move || {
            sleep(Duration::from_millis(60));
            pointer_to(600, 500);
            if back {
                sleep(Duration::from_millis(40));
                pointer_to(350, 280);
            }
        });
        let answer = shared.request("drag", drag.clone());
        mover.join().unwrap();
        let error = answer.expect_err(what);
        assert!(
            error.starts_with(&format!("{app} may not have taken the drag")),
            "{what}: {error}"
        );
        assert_eq!(
            firefox.inputs().len(),
            2,
            "{what}: the drag was sent, a press and a release"
        );
    }
}

/// What a [`gecko_dragging_window`] did with one drag: the input events it received, and whether its drag and drop
/// began (its pointer grab succeeded and it took `XdndSelection`).
struct GeckoDrag {
    inputs: Vec<Input>,
    began: bool,
}

/// A window of the test's own, classed `firefox`, whose client begins an HTML5 drag and drop as GTK's drag source does
/// under Gecko (the trace of ffdnd-fix, Firefox's dnd cell): at the first motion with the button held, `start_after` or
/// more after the press, it grabs the pointer on an input-only window of its own off the screen (GTK's ipc window) and,
/// the grab taken, makes that window `XdndSelection`'s owner; the release ends the grab and the selection. A grab that
/// another client holds already fails, and then no drag and drop begins, as GTK's `gtk_drag_begin` gives up. The real
/// pointer, parked in the window, crosses out of it in mode `Grab` and back in mode `Ungrab` without moving. `pressed`
/// is told when the press arrives. One drag; the window stays until it is told to stop and has read the release, then
/// answers what it saw.
fn gecko_dragging_window(
    start_after: Duration,
    pressed: Option<mpsc::Sender<()>>,
) -> (Window, mpsc::Sender<()>, std::thread::JoinHandle<GeckoDrag>) {
    use x11rb::protocol::xproto::{ChangeWindowAttributesAux, GrabMode, GrabStatus};
    let (ready, window) = mpsc::channel();
    let (stop, stopped) = mpsc::channel();
    let handle = std::thread::spawn(move || {
        let probe = Probe::open("firefox", (0, 0, 400, 300));
        let conn = &probe.conn;
        let events = EventMask::BUTTON_PRESS | EventMask::BUTTON_RELEASE | EventMask::BUTTON_MOTION;
        conn.change_window_attributes(probe.id, &ChangeWindowAttributesAux::new().event_mask(events))
            .unwrap();
        let ipc = conn.generate_id().unwrap();
        let aux = CreateWindowAux::new().override_redirect(1);
        conn.create_window(
            0,
            ipc,
            probe.root,
            -100,
            -100,
            10,
            10,
            0,
            WindowClass::INPUT_ONLY,
            0,
            &aux,
        )
        .unwrap();
        conn.map_window(ipc).unwrap();
        let selection = conn.intern_atom(false, b"XdndSelection").unwrap().reply().unwrap().atom;
        conn.sync().unwrap();
        ready.send(probe.id).unwrap();
        let (mut inputs, mut began, mut press, mut released) = (Vec::new(), false, None, false);
        // told to stop, it still reads on to the drag's release (a background drag sends some 1,800 events, which the
        // server holds until the window reads them: task 75), within a bound
        let mut stop_by = None;
        loop {
            if stop_by.is_none() && stopped.try_recv().is_ok() {
                stop_by = Some(Instant::now() + Duration::from_secs(10));
            }
            if stop_by.is_some_and(|by| released || Instant::now() > by) {
                break;
            }
            let Some(event) = conn.poll_for_event().unwrap() else {
                sleep(Duration::from_millis(1));
                continue;
            };
            let sent = event.sent_event();
            match event {
                Event::ButtonPress(e) => {
                    inputs.push(Input::ButtonPress { button: e.detail, sent });
                    press = Some(Instant::now());
                    if let Some(cue) = &pressed {
                        let _ = cue.send(());
                    }
                }
                Event::MotionNotify(_) if !began && press.is_some_and(|at| at.elapsed() >= start_after) => {
                    let mask = EventMask::BUTTON_RELEASE | EventMask::POINTER_MOTION;
                    let (none, now, mode) = (x11rb::NONE, x11rb::CURRENT_TIME, GrabMode::ASYNC);
                    let status = conn
                        .grab_pointer(false, ipc, mask, mode, mode, none, none, now)
                        .unwrap()
                        .reply()
                        .unwrap()
                        .status;
                    if status == GrabStatus::SUCCESS {
                        conn.set_selection_owner(ipc, selection, now).unwrap();
                        conn.sync().unwrap();
                        began = true;
                    } else {
                        // GTK gives the drag up: nothing more is tried for this press
                        press = None;
                    }
                }
                Event::ButtonRelease(e) => {
                    inputs.push(Input::ButtonRelease { button: e.detail, sent });
                    if began {
                        conn.ungrab_pointer(x11rb::CURRENT_TIME).unwrap();
                        conn.set_selection_owner(x11rb::NONE, selection, x11rb::CURRENT_TIME)
                            .unwrap();
                        conn.sync().unwrap();
                    }
                    press = None;
                    released = true;
                }
                _ => {}
            }
        }
        let _ = conn.destroy_window(ipc);
        GeckoDrag { inputs, began }
    });
    (window.recv().unwrap(), stop, handle)
}

/// A Gecko drag that begins Gecko's own drag and drop answers success with the real pointer in the window all along
/// (ffdnd-fix; the design session's ruling on T19, 2026-11-12): GTK's drag source grabs the pointer, which crosses out of
/// the window in mode `Grab` though it never moved, and the target's own client takes `XdndSelection` while that grab
/// holds, so the crossing is its own drag and drop's, not a leave. Another client's grab during the same drag is still
/// a leave, and so is a pointer that leaves and stays out.
#[test]
fn a_gecko_drag_that_begins_its_own_drag_and_drop_with_the_pointer_in_its_window_answers_success() {
    support::fresh_display();
    use x11rb::protocol::xproto::GrabMode;
    // a zigzag, every corner a rest of the browsers' pacing: a drag of a few hundred milliseconds
    let path: Vec<Value> = (0..12)
        .map(|i| json!({"x": 20 + 30 * i, "y": if i % 2 == 0 { 40 } else { 200 }}))
        .collect();
    let pressed_and_released = [
        Input::ButtonPress { button: 1, sent: true },
        Input::ButtonRelease { button: 1, sent: true },
    ];

    let (window, stop, dragged) = gecko_dragging_window(Duration::ZERO, None);
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    pointer_to(350, 280);
    let answer = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    stop.send(()).unwrap();
    let seen = dragged.join().unwrap();
    assert!(seen.began, "the window's drag and drop began");
    assert_eq!(seen.inputs, pressed_and_released, "the background route");
    assert_eq!(answer, Ok(Value::Null), "the pointer in the window all along");

    // control: another client grabs the pointer during the drag, before the window's drag and drop begins, and lets
    // it go; the window's own grab and take come after, in the same request
    let (cue, pressed) = mpsc::channel();
    let (window, stop, dragged) = gecko_dragging_window(Duration::from_millis(150), Some(cue));
    let foreign = std::thread::spawn(move || {
        let (conn, screen) = x11rb::connect(None).expect("an X connection");
        let root = conn.setup().roots[screen].root;
        pressed.recv_timeout(Duration::from_secs(10)).expect("the press");
        sleep(Duration::from_millis(20));
        let (none, now, mode) = (x11rb::NONE, x11rb::CURRENT_TIME, GrabMode::ASYNC);
        let status = conn
            .grab_pointer(false, root, EventMask::BUTTON_PRESS, mode, mode, none, none, now)
            .unwrap()
            .reply()
            .unwrap()
            .status;
        sleep(Duration::from_millis(40));
        conn.ungrab_pointer(x11rb::CURRENT_TIME).unwrap();
        conn.sync().unwrap();
        status
    });
    pointer_to(350, 280);
    let answer = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    assert_eq!(
        foreign.join().unwrap(),
        x11rb::protocol::xproto::GrabStatus::SUCCESS,
        "the foreign grab was taken"
    );
    stop.send(()).unwrap();
    let seen = dragged.join().unwrap();
    assert!(
        seen.began,
        "the window's drag and drop began after the foreign grab ended"
    );
    assert_eq!(seen.inputs, pressed_and_released);
    let error = answer.expect_err("another client's grab is a leave");
    assert!(
        error.starts_with(&format!("{app} may not have taken the drag")),
        "{error}"
    );

    // the window's drag and drop began, and the real pointer left during it and stayed out
    let (cue, pressed) = mpsc::channel();
    let (window, stop, dragged) = gecko_dragging_window(Duration::ZERO, Some(cue));
    pointer_to(350, 280);
    let mover = std::thread::spawn(move || {
        pressed.recv_timeout(Duration::from_secs(10)).expect("the press");
        sleep(Duration::from_millis(60));
        pointer_to(600, 500);
    });
    let answer = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    mover.join().unwrap();
    stop.send(()).unwrap();
    let seen = dragged.join().unwrap();
    assert!(seen.began);
    let error = answer.expect_err("a pointer that left and stayed out");
    assert!(
        error.starts_with(&format!("{app} may not have taken the drag")),
        "{error}"
    );
}

/// `--ignore-cover`, a measurement flag (T19's sitting): no cover condition refuses or reroutes, so a Chromium drag
/// along a covered path (`unless_path_unobscured`) goes out on the background route in shared mode, and the harness
/// measures what the application does with it.
#[test]
fn the_ignore_cover_flag_sends_a_drag_along_a_covered_path_on_the_background_route() {
    support::fresh_display();
    let chrome = Probe::open("Google-chrome", (0, 0, 320, 200));
    let _cover = Probe::open("Cover", (0, 100, 400, 400));
    let mut measuring = Engine::start_with(&["--ignore-cover"]);
    measuring
        .request(
            "drag",
            json!({"window": chrome.target(), "path": [{"x": 20, "y": 20}, {"x": 200, "y": 150}]}),
        )
        .unwrap();
    let dragged = chrome.inputs();
    assert_eq!(dragged.len(), 2, "a press and a release: {dragged:?}");
    assert!(sent(&dragged), "the background route: {dragged:?}");
}

/// Chromium (class `Google-chrome`) takes a background drag only along a path that is visible in its window: with
/// its bottom half covered, a drag across its top half takes the background route; one whose path runs under the
/// cover is refused in shared mode with nothing sent.
#[test]
fn a_chromium_drag_takes_the_background_route_only_along_a_visible_path() {
    support::fresh_display();
    let chrome = Probe::open("Google-chrome", (0, 0, 400, 300));
    let _cover = Probe::open("Cover", (0, 150, 400, 150));
    let mut shared = Engine::start();
    let refusal = format!("{}{SENTENCE}", app_of(&mut shared, chrome.id));
    shared
        .request(
            "drag",
            json!({"window": chrome.target(), "path": [{"x": 20, "y": 20}, {"x": 200, "y": 120}]}),
        )
        .unwrap();
    let dragged = chrome.inputs();
    assert_eq!(dragged.len(), 2, "a press and a release: {dragged:?}");
    assert!(sent(&dragged), "the background route: {dragged:?}");
    for path in [
        json!([{"x": 20, "y": 20}, {"x": 200, "y": 200}]),
        json!([{"x": 20, "y": 140}, {"x": 380, "y": 140}, {"x": 380, "y": 160}]),
    ] {
        assert_eq!(
            shared.request("drag", json!({"window": chrome.target(), "path": path})),
            Err(refusal.clone()),
            "a path ending under the cover"
        );
    }
    assert_eq!(chrome.inputs(), vec![], "nothing was sent");
}

/// A window of the test's own, classed `Google-chrome`, whose client takes `XdndSelection` once a drag's held motion
/// reaches it, as an XDND source does when its drag and drop begins, and, with `OnRelease::Focuses`, takes the X input
/// focus on the button's release unless an Escape came first, as Chrome's drop activates its window. With
/// `OnRelease::TakesLate` it takes nothing during the drag: shortly after the button's release it takes `XdndSelection`
/// and the input focus, a drag and drop that began after the drag's last motion. With `OnRelease::TakesAfter` it takes
/// `XdndSelection` that long after the press, while the button is still down, whatever motion came: a renderer that
/// starts the drag and drop after a short path has ended (task 22). It records the input events it receives until told
/// to stop, and the motions that came after its take (`AFTER_TAKE_MOTIONS`).
fn drag_source(on_release: OnRelease) -> (Window, mpsc::Sender<()>, std::thread::JoinHandle<Vec<Input>>) {
    drag_source_answering(on_release, None)
}

/// [`drag_source`] whose window lists `_NET_WM_PING` when `pings` is Some, and answers each ping that long after it reads
/// it, as Chromium answers on its browser's thread: the message sent on to the root (the hold's pings, `hold_ping.rs`).
/// Its loop does nothing else meanwhile, as a busy browser would not.
fn drag_source_answering(
    on_release: OnRelease,
    pings: Option<Duration>,
) -> (Window, mpsc::Sender<()>, std::thread::JoinHandle<Vec<Input>>) {
    let (ready, window) = mpsc::channel();
    let (stop, stopped) = mpsc::channel();
    let identity = *SOURCE_IDENTITY.lock().unwrap();
    let handle = std::thread::spawn(move || {
        let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
        let atom = |name: &[u8]| probe.conn.intern_atom(false, name).unwrap().reply().unwrap().atom;
        let (protocols, ping) = (atom(b"WM_PROTOCOLS"), atom(b"_NET_WM_PING"));
        if let Some(Identity { role, pid }) = identity {
            let host = std::fs::read_to_string("/proc/sys/kernel/hostname").unwrap();
            let string = |property: u32, value: &str| {
                probe
                    .conn
                    .change_property8(
                        PropMode::REPLACE,
                        probe.id,
                        property,
                        AtomEnum::STRING,
                        value.as_bytes(),
                    )
                    .unwrap();
            };
            string(atom(b"WM_WINDOW_ROLE"), role);
            string(AtomEnum::WM_CLIENT_MACHINE.into(), host.trim());
            probe
                .conn
                .change_property32(
                    PropMode::REPLACE,
                    probe.id,
                    atom(b"_NET_WM_PID"),
                    AtomEnum::CARDINAL,
                    &[pid],
                )
                .unwrap();
        }
        if pings.is_some() {
            probe
                .conn
                .change_property32(PropMode::REPLACE, probe.id, protocols, AtomEnum::ATOM, &[ping])
                .unwrap();
        }
        let mask = EventMask::KEY_PRESS
            | EventMask::KEY_RELEASE
            | EventMask::BUTTON_PRESS
            | EventMask::BUTTON_RELEASE
            | EventMask::BUTTON1_MOTION
            | EventMask::FOCUS_CHANGE;
        probe
            .conn
            .change_window_attributes(
                probe.id,
                &x11rb::protocol::xproto::ChangeWindowAttributesAux::new().event_mask(mask),
            )
            .unwrap();
        let selection = probe
            .conn
            .intern_atom(false, b"XdndSelection")
            .unwrap()
            .reply()
            .unwrap()
            .atom;
        // a `Drops` source's cursors: each a cursor of its own, as Chrome makes them, the no-drop pattern for its drag
        // loop's and its no-drop status's, another for its accept
        let cursor_of = |probe: &Probe, pattern: u8| -> u32 {
            let pixmap = probe.conn.generate_id().unwrap();
            probe.conn.create_pixmap(1, pixmap, probe.id, 16, 16).unwrap();
            let gc = probe.conn.generate_id().unwrap();
            probe
                .conn
                .create_gc(gc, pixmap, &x11rb::protocol::xproto::CreateGCAux::new().foreground(1))
                .unwrap();
            let bits: Vec<x11rb::protocol::xproto::Rectangle> = (0..16)
                .filter(|row| row % pattern as i16 == 0)
                .map(|row| x11rb::protocol::xproto::Rectangle {
                    x: 0,
                    y: row,
                    width: 16,
                    height: 1,
                })
                .collect();
            probe.conn.poly_fill_rectangle(pixmap, gc, &bits).unwrap();
            let cursor = probe.conn.generate_id().unwrap();
            probe
                .conn
                .create_cursor(cursor, pixmap, pixmap, 0, 0, 0, 0xffff, 0xffff, 0xffff, 0, 0)
                .unwrap();
            cursor
        };
        let show = |probe: &Probe, cursor: u32| {
            probe
                .conn
                .change_window_attributes(
                    probe.id,
                    &x11rb::protocol::xproto::ChangeWindowAttributesAux::new().cursor(cursor),
                )
                .unwrap();
            probe.conn.flush().unwrap();
        };
        let mut pending_cursors: Vec<(Duration, u32)> = match on_release {
            OnRelease::Drops { cursors, .. } => cursors
                .iter()
                .map(|&(ms, shape)| {
                    let cursor = cursor_of(&probe, if shape == Shape::NoDrop { 2 } else { 3 });
                    (Duration::from_millis(ms), cursor)
                })
                .collect(),
            _ => Vec::new(),
        };
        let loop_cursor = matches!(on_release, OnRelease::Drops { .. }).then(|| cursor_of(&probe, 2));
        let active_window = probe
            .conn
            .intern_atom(false, b"_NET_ACTIVE_WINDOW")
            .unwrap()
            .reply()
            .unwrap()
            .atom;
        probe.conn.sync().unwrap();
        ready.send(probe.id).unwrap();
        let take = |probe: &Probe| {
            if let Some(cursor) = loop_cursor {
                show(probe, cursor);
            }
            probe
                .conn
                .set_selection_owner(probe.id, selection, x11rb::CURRENT_TIME)
                .unwrap();
            probe.conn.flush().unwrap();
        };
        let activate = |probe: &Probe| {
            let window = DROP_ACTIVATES.lock().unwrap().unwrap_or(probe.id);
            let request = x11rb::protocol::xproto::ClientMessageEvent::new(32, window, active_window, [1, 0, 0, 0, 0]);
            probe
                .conn
                .send_event(
                    false,
                    probe.root,
                    EventMask::SUBSTRUCTURE_NOTIFY | EventMask::SUBSTRUCTURE_REDIRECT,
                    request,
                )
                .unwrap();
            probe.conn.flush().unwrap();
        };
        let focus = |probe: &Probe| {
            probe
                .conn
                .set_input_focus(
                    x11rb::protocol::xproto::InputFocus::PARENT,
                    probe.id,
                    x11rb::CURRENT_TIME,
                )
                .unwrap();
            probe.conn.flush().unwrap();
        };
        let mut seen = Vec::new();
        let mut taken = matches!(
            on_release,
            OnRelease::TakesLate | OnRelease::TakesLateAfter(_) | OnRelease::NeverTakes | OnRelease::TakesAfter(_)
        );
        let mut late_take: Option<Instant> = None;
        let mut took_at: Option<Instant> = None;
        let mut pressed_at: Option<Instant> = None;
        *TAKE_TO_RELEASE.lock().unwrap() = None;
        *PRESS_TO_RELEASE.lock().unwrap() = None;
        AFTER_TAKE_MOTIONS.lock().unwrap().clear();
        AFTER_TAKE_EVENTS.lock().unwrap().clear();
        AFTER_TAKE_STAMPS.lock().unwrap().clear();
        ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clear();
        PINGS_READ.lock().unwrap().clear();
        while stopped.try_recv() == Err(mpsc::TryRecvError::Empty) {
            if let Some(took) = took_at {
                pending_cursors.retain(|&(after, cursor)| {
                    let due = took.elapsed() >= after;
                    if due {
                        show(&probe, cursor);
                    }
                    !due
                });
            }
            if let (OnRelease::TakesAfter(after), Some(pressed), None) = (on_release, pressed_at, took_at)
                && pressed.elapsed() >= after
                && !seen.iter().any(|i| matches!(i, Input::ButtonRelease { .. }))
            {
                take(&probe);
                took_at = Some(Instant::now());
            }
            while let Some(event) = probe.conn.poll_for_event().unwrap() {
                let sent = event.sent_event();
                match event {
                    Event::MotionNotify(_) if !taken => {
                        take(&probe);
                        took_at = Some(Instant::now());
                        taken = true;
                    }
                    Event::MotionNotify(e) if took_at.is_some() => {
                        AFTER_TAKE_MOTIONS.lock().unwrap().push((e.event_x, e.event_y));
                        AFTER_TAKE_EVENTS
                            .lock()
                            .unwrap()
                            .push(("motion", Instant::now(), (e.event_x, e.event_y)));
                        AFTER_TAKE_STAMPS
                            .lock()
                            .unwrap()
                            .push(("motion", e.time, (e.event_x, e.event_y)));
                    }
                    Event::FocusOut(_) if sent => {
                        ESCAPES_AND_FOCUS_OUTS
                            .lock()
                            .unwrap()
                            .push(("focus-out", Instant::now()));
                    }
                    Event::KeyPress(_) => {
                        if sent {
                            ESCAPES_AND_FOCUS_OUTS.lock().unwrap().push(("escape", Instant::now()));
                        }
                        if let Some(took) = late_take.take() {
                            *TAKE_TO_ESCAPE.lock().unwrap() = Some(took.elapsed());
                        }
                        seen.push(Input::KeyPress { sent })
                    }
                    Event::KeyRelease(_) => seen.push(Input::KeyRelease { sent }),
                    Event::ClientMessage(e) if e.type_ == protocols && e.data.as_data32()[0] == ping => {
                        let after_release = seen.iter().any(|i| matches!(i, Input::ButtonRelease { .. }));
                        PINGS_READ.lock().unwrap().push(after_release);
                        if let Some(delay) = pings {
                            sleep(delay);
                            let answer = x11rb::protocol::xproto::ClientMessageEvent::new(
                                32,
                                probe.root,
                                protocols,
                                e.data.as_data32(),
                            );
                            let mask = EventMask::SUBSTRUCTURE_NOTIFY | EventMask::SUBSTRUCTURE_REDIRECT;
                            probe.conn.send_event(false, probe.root, mask, answer).unwrap();
                            probe.conn.flush().unwrap();
                        }
                    }
                    Event::ButtonPress(e) => {
                        pressed_at = Some(Instant::now());
                        seen.push(Input::ButtonPress { button: e.detail, sent })
                    }
                    Event::ButtonRelease(e) => {
                        AFTER_TAKE_EVENTS
                            .lock()
                            .unwrap()
                            .push(("release", Instant::now(), (e.event_x, e.event_y)));
                        AFTER_TAKE_STAMPS
                            .lock()
                            .unwrap()
                            .push(("release", e.time, (e.event_x, e.event_y)));
                        seen.push(Input::ButtonRelease { button: e.detail, sent });
                        *TAKE_TO_RELEASE.lock().unwrap() = took_at.map(|t| t.elapsed());
                        *PRESS_TO_RELEASE.lock().unwrap() = pressed_at.map(|t| t.elapsed());
                        let escaped = seen.contains(&Input::KeyPress { sent: true });
                        match on_release {
                            OnRelease::Focuses if !escaped => focus(&probe),
                            OnRelease::TakesLate => {
                                sleep(LATE_TAKE);
                                take(&probe);
                                late_take = Some(Instant::now());
                                focus(&probe);
                            }
                            OnRelease::TakesLateAfter(after) => {
                                sleep(after);
                                take(&probe);
                                late_take = Some(Instant::now());
                            }
                            // an Escape on either route ends Chrome's drag and drop before its drop
                            OnRelease::Drops { activates: true, .. }
                                if !seen.iter().any(|i| matches!(i, Input::KeyPress { .. })) =>
                            {
                                activate(&probe)
                            }
                            _ => {}
                        }
                    }
                    _ => {}
                }
            }
            sleep(Duration::from_millis(1));
        }
        seen
    });
    (window.recv().unwrap(), stop, handle)
}

/// How long after the release a late drag and drop begins (`OnRelease::TakesLate`): well inside the engine's settle.
const LATE_TAKE: Duration = Duration::from_millis(30);

/// What the drag source does on the button's release.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OnRelease {
    Nothing,
    Focuses,
    TakesLate,
    /// `XdndSelection` taken this long after the release, the focus left alone: a drag and drop that begins after the
    /// drag, late enough that an exit straight after the drag's answer would have drained its FocusOut by then.
    TakesLateAfter(Duration),
    /// No take at all, during the drag or after it: an ordinary drag.
    NeverTakes,
    /// A take this long after the press, the button still down, whatever motion came.
    TakesAfter(Duration),
    /// A Chrome drop: the take at the first motion, its drag loop's cursor shown on the window just before it, then
    /// each of `cursors` that many milliseconds after the take; at the release, unless an Escape came, an activation
    /// request for its window when `activates`, as Chrome's drop asks the window manager (`WebContents::Focus`).
    Drops {
        activates: bool,
        cursors: &'static [(u64, Shape)],
    },
}

/// A cursor a `Drops` source shows: Chrome's no-drop status, whose image is its drag loop's, or its accept.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Shape {
    NoDrop,
    Accept,
}

/// The window a `Drops` source's activation request names in place of its own: the drop's destination, another Chrome
/// window, whose renderer asks for its own window's activation when the drop lands in it. None: the source's own.
static DROP_ACTIVATES: std::sync::Mutex<Option<Window>> = std::sync::Mutex::new(None);

/// The window-relative places of the motions the last drag's source saw after its take.
static AFTER_TAKE_MOTIONS: std::sync::Mutex<Vec<(i16, i16)>> = std::sync::Mutex::new(Vec::new());

/// What the last drag's source read after its take, in order, each with when it read it and where: `motion` and
/// `release` (`release_sync.rs`: what comes just before the release).
#[allow(clippy::type_complexity)]
static AFTER_TAKE_EVENTS: std::sync::Mutex<Vec<(&'static str, Instant, (i16, i16))>> =
    std::sync::Mutex::new(Vec::new());

/// The same events with their own times: on the background route the time the engine stamped each with as it sent it
/// (`input.rs`, `Session::now`), on an XTEST route the server's. A loaded machine holding up the source's reads does not
/// move them.
#[allow(clippy::type_complexity)]
static AFTER_TAKE_STAMPS: std::sync::Mutex<Vec<(&'static str, u32, (i16, i16))>> = std::sync::Mutex::new(Vec::new());

/// How long the last late take (`OnRelease::TakesLate`) waited for the engine's Escape, as its source saw it.
static TAKE_TO_ESCAPE: std::sync::Mutex<Option<Duration>> = std::sync::Mutex::new(None);

/// The synthetic Escape presses and synthetic `FocusOut`s the last drag's source received, in order, each with when it
/// arrived.
static ESCAPES_AND_FOCUS_OUTS: std::sync::Mutex<Vec<(&'static str, Instant)>> = std::sync::Mutex::new(Vec::new());

/// How long after its take of `XdndSelection` the last drag's source saw the button's release (None: no take), and how
/// long after the press: what the release schedule after a take is measured by.
static TAKE_TO_RELEASE: std::sync::Mutex<Option<Duration>> = std::sync::Mutex::new(None);
static PRESS_TO_RELEASE: std::sync::Mutex<Option<Duration>> = std::sync::Mutex::new(None);

/// Each `_NET_WM_PING` the last drag's source read, in order: whether it read the button's release before it (the
/// hold's pings, `hold_ping.rs`, go only inside the hold).
static PINGS_READ: std::sync::Mutex<Vec<bool>> = std::sync::Mutex::new(Vec::new());

/// The input focus on no window, so a drop's activation shows.
fn focus_nothing() {
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    conn.set_input_focus(
        x11rb::protocol::xproto::InputFocus::NONE,
        x11rb::NONE,
        x11rb::CURRENT_TIME,
    )
    .unwrap();
    conn.sync().unwrap();
}

/// The root's `_NET_ACTIVE_WINDOW` set to `window`, as a window manager would, or deleted with `None`.
fn set_active_window(window: Option<Window>) {
    let (conn, screen) = x11rb::connect(None).expect("an X connection");
    let root = conn.setup().roots[screen].root;
    let atom = conn
        .intern_atom(false, b"_NET_ACTIVE_WINDOW")
        .unwrap()
        .reply()
        .unwrap()
        .atom;
    match window {
        Some(window) => {
            conn.change_property32(PropMode::REPLACE, root, atom, AtomEnum::WINDOW, &[window])
                .unwrap();
        }
        None => {
            conn.delete_property(root, atom).unwrap();
        }
    }
    conn.sync().unwrap();
}

/// The drag-and-drop candidate: in shared mode a background drag into Chromium whose target takes `XdndSelection`
/// mid-drag is cancelled before the drop, Escape and then the release, and refused; in dedicated mode it is not watched
/// and ends with its release as any drag does.
#[test]
fn a_drag_that_becomes_a_drag_and_drop_is_cancelled_before_the_drop_when_shared() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::Focuses);
    focus_nothing();
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Err(format!(
            "{app} began a drag and drop, which changes the desktop; it was cancelled before the drop, so nothing was \
             dropped. Use a dedicated desktop, or activate the window first"
        ))
    );
    let answered = Instant::now();
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "Escape before the release"
    );
    // a drag cancelled in time arms no late-take watch: its session ends at once, before the drop signature's look
    // (300 ms with no signature here), not held back as a watched drag's is
    let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
    assert_eq!(
        order.iter().map(|(what, _)| *what).collect::<Vec<_>>(),
        ["escape", "focus-out"]
    );
    assert!(
        answered.saturating_duration_since(order[1].1) > Duration::from_millis(150),
        "the FocusOut {:?} before the answer",
        answered.saturating_duration_since(order[1].1)
    );
    drop(shared);
    let (window, stop, recorder) = drag_source(OnRelease::Nothing);
    // the real pointer in the window, as a dedicated drag needs for the background route (the test's server centres it
    // whenever its last client left)
    pointer_to(100, 100);
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    dedicated
        .request("drag", json!({"window": {"id": window}, "path": path}))
        .unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "dedicated: the drop goes ahead"
    );
}

/// The answer stays honest when the cancel comes too late (Acceptance 8's forced-late case, through the measurement
/// option that holds the Escape until after the release): the drop took the focus, so the answer says the drop may
/// have happened and never that nothing was dropped.
#[test]
fn a_cancel_too_late_answers_that_the_drop_may_have_happened() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::Focuses);
    focus_nothing();
    let mut late = Engine::start_with(&["--dnd-cancel-after-release"]);
    let app = app_of(&mut late, window);
    assert_eq!(
        late.request("drag", json!({"window": {"id": window}, "path": path})),
        Err(format!(
            "{app} began a drag and drop, which changes the desktop, and it could not be cancelled in time: the drop \
             may have happened and the desktop changed. Use a dedicated desktop, or activate the window first"
        ))
    );
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ],
        "the release, then the Escape"
    );
}

/// A drag into Chrome already in front (the active window, holding the focus, fully unobscured) is not watched in
/// shared mode: its drop changes nothing the person sees, so it goes ahead.
#[test]
fn a_drag_into_chrome_already_in_front_drops_when_shared() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::Nothing);
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    conn.set_input_focus(x11rb::protocol::xproto::InputFocus::PARENT, window, x11rb::CURRENT_TIME)
        .unwrap();
    conn.sync().unwrap();
    set_active_window(Some(window));
    let mut shared = Engine::start();
    let dragged = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    set_active_window(None);
    dragged.unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "the drop goes ahead, no Escape"
    );
}

/// A drag and drop the engine lets drop (Chrome already in front in shared mode, or a dedicated desktop) holds its
/// release until 350 ms after the source's take, spacing the path's remaining steps (task 18: Chrome sends XdndDrop only
/// once its target has accepted, and a source that stalls after its drag starts accepts up to about 200 ms after the
/// take); a drag whose source takes nothing keeps its own pace.
#[test]
fn a_drag_and_drop_the_engine_lets_drop_is_released_no_sooner_than_350_ms_after_the_take() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    for args in [&[][..], &["--desktop", "dedicated"][..]] {
        let (window, stop, recorder) = drag_source(OnRelease::Nothing);
        in_front(window);
        let mut engine = Engine::start_with(args);
        let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
        set_active_window(None);
        dragged.unwrap();
        sleep(SETTLE);
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let after_take = TAKE_TO_RELEASE.lock().unwrap().expect("the source took XdndSelection");
        assert!(
            after_take >= Duration::from_millis(345),
            "{args:?}: released {after_take:?} after the take"
        );
        assert!(
            after_take < Duration::from_millis(600),
            "{args:?}: released {after_take:?} after the take"
        );
    }
    // no take: the drag keeps its pace, then holds its button for a take until B after the press (ruling 888.1), and
    // no longer
    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    in_front(window);
    let mut engine = Engine::start();
    let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
    set_active_window(None);
    dragged.unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    recorder.join().unwrap();
    let whole = PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release");
    assert!(
        whole < hold_bound() + Duration::from_millis(80),
        "a plain drag took {whole:?}"
    );
}

/// B, the hold for a Chromium source's take after the press (`dnd::TAKE_HOLD_AFTER_PRESS`), read from the engine's
/// source, so these tests follow its one line when the design session sets the bound (ruling 888.1).
fn hold_bound() -> Duration {
    let source = include_str!("../src/dnd.rs");
    let ms = source
        .split_once("pub const TAKE_HOLD_AFTER_PRESS: Duration = Duration::from_millis(")
        .and_then(|(_, rest)| rest.split_once(')'))
        .and_then(|(ms, _)| ms.parse().ok())
        .expect("dnd.rs names TAKE_HOLD_AFTER_PRESS in milliseconds");
    Duration::from_millis(ms)
}

/// A short drag whose source takes `XdndSelection` only after the path has ended, as Chrome's renderer does when it gets
/// the drag's first moves late (task 22, `m3-gate-final`'s cold misses): the button stays down for the take, and the
/// release comes no sooner than 350 ms after it, the floor filled with motions on the path's last two samples that end
/// on the last; with no take at all, the drag holds until B after the press (ruling 888.1), is released, answers
/// success, and sends no motion past its path.
#[test]
fn a_take_after_a_short_path_s_end_is_held_for_and_its_floor_filled_with_motions_ending_on_the_last_sample() {
    support::fresh_display();
    // 40 px: the path ends about 20 ms after the press
    let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
    for args in [&[][..], &["--desktop", "dedicated"][..]] {
        let (window, stop, recorder) = drag_source(OnRelease::TakesAfter(Duration::from_millis(80)));
        in_front(window);
        let mut engine = Engine::start_with(args);
        let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
        set_active_window(None);
        dragged.unwrap();
        sleep(SETTLE);
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let after_take = TAKE_TO_RELEASE
            .lock()
            .unwrap()
            .expect("the source took XdndSelection before the release");
        assert!(
            after_take >= Duration::from_millis(345) && after_take < Duration::from_millis(600),
            "{args:?}: released {after_take:?} after the take"
        );
        let motions = AFTER_TAKE_MOTIONS.lock().unwrap().clone();
        assert!(
            motions.len() >= 20,
            "{args:?}: the floor filled with motions: {motions:?}"
        );
        assert_eq!(motions.last(), Some(&(60, 20)), "{args:?}: ending on the last sample");
        // the floor's keepalives on the path's last two samples; on an XTEST route the tail inside the floor
        // (`release_sync.rs`, rulings 1000 and 1001) then steps 1 px forward of the end and back, twice
        let tail = motions.len().saturating_sub(4);
        assert!(
            motions[..tail].iter().all(|m| *m == (59, 20) || *m == (60, 20))
                && motions[tail..]
                    .iter()
                    .all(|m| [(59, 20), (60, 20), (61, 20)].contains(m)),
            "{args:?}: on the path's last two samples, then the tail's step forward: {motions:?}"
        );
    }
    // no take at all: held to B after the press, released, answered success, and no keepalive
    let bound = hold_bound();
    for args in [&[][..], &["--desktop", "dedicated"][..]] {
        let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
        in_front(window);
        let mut engine = Engine::start_with(args);
        let started = Instant::now();
        let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
        let answered = started.elapsed();
        set_active_window(None);
        assert_eq!(
            dragged.unwrap(),
            Value::Null,
            "{args:?}: an ordinary drag answers success"
        );
        sleep(SETTLE);
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let whole = PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release");
        assert!(
            whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(80),
            "{args:?}: released {whole:?} after the press"
        );
        assert!(
            answered + Duration::from_millis(5) >= bound,
            "{args:?}: answered after {answered:?}"
        );
        assert!(TAKE_TO_RELEASE.lock().unwrap().is_none());
        assert!(
            AFTER_TAKE_MOTIONS.lock().unwrap().is_empty(),
            "{args:?}: keepalives only after a take"
        );
    }
}

/// One drag of a 40 px path, about 20 ms long, from a `drag_source` window, on one route: the background route in front
/// (`InFront`), the foreground route on a dedicated desktop (`Dedicated`), the desktop route with no window named
/// (`Desktop`), or a guarded background drag on a shared desktop, Chrome not in front (`Guarded`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HoldRoute {
    InFront,
    Dedicated,
    Desktop,
    Guarded,
}

/// The drag on `route` from a fresh source with `on_release`, on an engine with `--stats`: its answer, how long the
/// request took, when the source saw the release after the press and after its take, and the drag's `--stats` line.
fn held_drag(route: HoldRoute, on_release: OnRelease, pings: Option<Duration>) -> HeldDrag {
    held_drag_with(route, on_release, pings, &[])
}

/// [`held_drag`] on an engine started with `options` too.
fn held_drag_with(route: HoldRoute, on_release: OnRelease, pings: Option<Duration>, options: &[&str]) -> HeldDrag {
    held_drag_on(route, on_release, pings, options, false).expect("an engine")
}

/// [`held_drag_with`], the engine inside a PID namespace of its own when `sandboxed` (as cua's worker sandbox runs it:
/// `support::Engine::start_sandboxed_with_stats`); None where this host makes no such namespace.
fn held_drag_on(
    route: HoldRoute,
    on_release: OnRelease,
    pings: Option<Duration>,
    options: &[&str],
    sandboxed: bool,
) -> Option<HeldDrag> {
    support::fresh_display();
    let path = HELD_PATH
        .lock()
        .unwrap()
        .clone()
        .unwrap_or_else(|| json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]));
    let (window, stop, recorder) = drag_source_answering(on_release, pings);
    match route {
        HoldRoute::InFront | HoldRoute::Dedicated => in_front(window),
        HoldRoute::Desktop => managed(window),
        HoldRoute::Guarded => focus_nothing(),
    }
    let mut args = match route {
        HoldRoute::Dedicated => vec!["--desktop", "dedicated"],
        _ => vec![],
    };
    args.extend_from_slice(options);
    let mut engine = match sandboxed {
        true => match Engine::start_sandboxed_with_stats(&args) {
            Some(engine) => engine,
            None => {
                stop.send(()).unwrap();
                recorder.join().unwrap();
                return None;
            }
        },
        false => Engine::start_with_stats(&args),
    };
    let app = app_of(&mut engine, window);
    let request = match route {
        HoldRoute::Desktop => json!({"path": path}),
        _ => json!({"window": {"id": window}, "path": path}),
    };
    let started = Instant::now();
    let line = engine.exchange("drag", request);
    let answered = started.elapsed();
    let answer = match line["ok"] == json!(true) {
        true => Ok(line["output"].clone()),
        false => Err(line["error"].as_str().unwrap_or_default().to_string()),
    };
    let stats = engine.stats_of(engine.last_id());
    sleep(SETTLE);
    stop.send(()).unwrap();
    let inputs = recorder.join().unwrap();
    Some(HeldDrag {
        app,
        answer,
        notice: line.get("notice").cloned(),
        answered,
        press_to_release: PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release"),
        take_to_release: *TAKE_TO_RELEASE.lock().unwrap(),
        inputs,
        stats,
    })
}

/// The path [`held_drag_on`] drags along, when a test sets one (None: a short one, 40 px).
static HELD_PATH: std::sync::Mutex<Option<Value>> = std::sync::Mutex::new(None);

struct HeldDrag {
    app: String,
    answer: Result<Value, String>,
    /// The answer's `notice`, when it carried one.
    notice: Option<Value>,
    answered: Duration,
    press_to_release: Duration,
    take_to_release: Option<Duration>,
    inputs: Vec<Input>,
    stats: Value,
}

/// The hold for a Chromium source's take (ruling 888.1, B = `dnd::TAKE_HOLD_AFTER_PRESS`), on every route a drag
/// takes: a source that takes after 0.4.1's hold of 250 ms has ended but before B (arm64's V5 at H⁵: renderers that
/// started their drag and drop 47-108 ms after 0.4.1's release, which Chrome refused) finds the button still down, and
/// the drag goes on as any take's does: the floor after the take, then the drop, where the engine lets it drop; Escape,
/// then the release, and the drag-and-drop sentence on a guarded drag. A source that takes only after B finds the
/// button up at B after the press, and the drag answers as a plain one. The hold's record on the `--stats` line has the
/// bound the engine ran.
#[test]
fn a_chromium_source_s_drag_holds_its_button_until_b_after_the_press_for_its_take_on_every_route() {
    support::fresh_display();
    let bound = hold_bound();
    let ms = |d: Duration| d.as_secs_f64() * 1000.0;
    for route in [
        HoldRoute::InFront,
        HoldRoute::Dedicated,
        HoldRoute::Desktop,
        HoldRoute::Guarded,
    ] {
        // the take 330 ms after the press: past 0.4.1's hold, inside B's
        let take = Duration::from_millis(330);
        assert!(take + Duration::from_millis(50) < bound, "the test's take inside B");
        let drag = held_drag(route, OnRelease::TakesAfter(take), None);
        let hold = &drag.stats["hold"];
        assert_eq!(hold["bound_ms"], json!(ms(bound)), "{route:?}: {hold}");
        assert_eq!(
            (&hold["held"], &hold["taken"]),
            (&json!(true), &json!(true)),
            "{route:?}: {hold}"
        );
        if route == HoldRoute::Guarded {
            assert_eq!(
                drag.answer,
                Err(format!(
                    "{} began a drag and drop, which changes the desktop; it was cancelled before the drop, so \
                     nothing was dropped. Use a dedicated desktop, or activate the window first",
                    drag.app
                )),
                "{route:?}"
            );
            assert_eq!(
                drag.inputs,
                vec![
                    Input::ButtonPress { button: 1, sent: true },
                    Input::KeyPress { sent: true },
                    Input::KeyRelease { sent: true },
                    Input::ButtonRelease { button: 1, sent: true },
                ],
                "{route:?}: Escape before the release"
            );
            let released = drag.take_to_release.expect("the take came before the release");
            assert!(
                released < Duration::from_millis(60),
                "{route:?}: cancelled at once, {released:?} after the take"
            );
        } else {
            assert_eq!(drag.answer, Ok(Value::Null), "{route:?}: a drop answers success");
            let released = drag.take_to_release.expect("the take came before the release");
            assert!(
                released >= Duration::from_millis(345) && released < Duration::from_millis(600),
                "{route:?}: the floor after the take, released {released:?} after it"
            );
        }

        // the take due after B: never comes, the button up at B after the press, a plain drag's answer
        let drag = held_drag(route, OnRelease::TakesAfter(bound + Duration::from_millis(150)), None);
        assert_eq!(drag.answer, Ok(Value::Null), "{route:?}: no take by B, a plain drag");
        assert!(drag.take_to_release.is_none(), "{route:?}: the take never came");
        let whole = drag.press_to_release;
        assert!(
            whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(80),
            "{route:?}: released {whole:?} after the press"
        );
        assert!(
            drag.answered + Duration::from_millis(5) >= bound && drag.answered < bound + Duration::from_millis(150),
            "{route:?}: answered {:?} after the request",
            drag.answered
        );
        let hold = &drag.stats["hold"];
        assert_eq!(
            (&hold["held"], &hold["taken"]),
            (&json!(true), &json!(false)),
            "{route:?}: {hold}"
        );
    }
}

/// The hold is a Chromium source's alone: a drag from another family's window is released as before, the path's own
/// pace and no hold.
#[test]
fn a_drag_whose_source_is_not_chromium_is_not_held_for_a_take() {
    support::fresh_display();
    let mut engine = Engine::start();
    let (stop, listening) = held_listener("XTerm", (100, 100, 400, 300));
    sleep(Duration::from_millis(100));
    engine
        .request("drag", json!({"path": [{"x": 150, "y": 150}, {"x": 190, "y": 150}]}))
        .unwrap();
    sleep(Duration::from_millis(100));
    stop.send(()).unwrap();
    let seen = listening.join().unwrap();
    let pressed = seen.iter().find_map(|h| match h {
        Held::Press(t) => Some(*t),
        _ => None,
    });
    let released = seen.iter().find_map(|h| match h {
        Held::Release(t) => Some(*t),
        _ => None,
    });
    let (Some(pressed), Some(released)) = (pressed, released) else {
        panic!("a press and a release: {seen:?}")
    };
    assert!(
        released - pressed < 150,
        "released {} ms after the press",
        released - pressed
    );
}

/// The hold follows the window the drag's press reaches, not the window the drag names (the review of task 115, P2).
/// The foreground route's press goes through XTEST to whatever is under the path's start, and the route waits only for
/// the points inside its window: a dedicated-mode drag named for Chrome that starts over an XTerm beside it is the
/// XTerm's, released at its path's pace, with Chrome neither held for nor pinged.
#[test]
fn a_foreground_drag_named_for_chrome_that_starts_over_another_family_s_window_is_not_held() {
    support::fresh_display();
    let (chrome, stop, recorder) = drag_source_answering(OnRelease::NeverTakes, Some(Duration::ZERO));
    managed(chrome);
    let (xterm_stop, xterm) = held_listener("XTerm", (420, 0, 300, 200));
    pointer_to(1000, 600);
    let mut dedicated = Engine::start_with_stats(&["--desktop", "dedicated"]);
    let answer = dedicated.request(
        "drag",
        json!({"window": {"id": chrome}, "path": [{"x": 450, "y": 20}, {"x": 490, "y": 20}]}),
    );
    let stats = dedicated.stats_of(dedicated.last_id());
    sleep(SETTLE);
    xterm_stop.send(()).unwrap();
    let seen = xterm.join().unwrap();
    stop.send(()).unwrap();
    let inputs = recorder.join().unwrap();
    assert_eq!(answer, Ok(Value::Null), "{stats}");
    assert_eq!(stats["route"], json!("foreground"), "{stats}");
    let held = |seen: &[Held]| {
        let press = seen.iter().find_map(|h| match h {
            Held::Press(t) => Some(*t),
            _ => None,
        });
        let release = seen.iter().find_map(|h| match h {
            Held::Release(t) => Some(*t),
            _ => None,
        });
        match (press, release) {
            (Some(press), Some(release)) => release - press,
            _ => panic!("a press and a release: {seen:?}"),
        }
    };
    let xterm_held = held(&seen);
    assert!(xterm_held < 150, "the XTerm's drag held {xterm_held} ms");
    assert_eq!(
        stats["hold"],
        Value::Null,
        "no hold for a press into the XTerm: {stats}"
    );
    assert!(
        !inputs.iter().any(|i| matches!(i, Input::ButtonPress { .. })),
        "nothing pressed in Chrome: {inputs:?}"
    );
    assert!(PINGS_READ.lock().unwrap().is_empty(), "Chrome not pinged");
}

/// The other way round (the review of task 115, P2): a dedicated-mode drag named for another family (Gecko, on the
/// foreground route with the real pointer outside it) that starts over Chrome is Chrome's, held until B after the
/// press, Chrome pinged meanwhile, and nothing reaches the window named.
#[test]
fn a_foreground_drag_named_for_another_family_that_starts_over_chrome_is_held_for_chrome() {
    support::fresh_display();
    let bound = hold_bound();
    let (chrome, stop, recorder) = drag_source_answering(OnRelease::NeverTakes, Some(Duration::ZERO));
    managed(chrome);
    let firefox = Probe::open("firefox", (420, 0, 300, 200));
    managed(firefox.id);
    pointer_to(1000, 600);
    let mut dedicated = Engine::start_with_stats(&["--desktop", "dedicated"]);
    let answer = dedicated.request(
        "drag",
        json!({"window": firefox.target(), "path": [{"x": -400, "y": 20}, {"x": -360, "y": 20}]}),
    );
    let stats = dedicated.stats_of(dedicated.last_id());
    sleep(SETTLE);
    stop.send(()).unwrap();
    let inputs = recorder.join().unwrap();
    assert_eq!(answer, Ok(Value::Null), "{stats}");
    assert_eq!(stats["route"], json!("foreground"), "{stats}");
    assert_eq!(
        inputs,
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "the press and the release in Chrome"
    );
    let whole = PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release");
    assert!(
        whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(25),
        "held for Chrome's take, Gecko's release dwell inside the hold: released {whole:?} after the press"
    );
    let hold = &stats["hold"];
    assert_eq!(
        (&hold["held"], &hold["taken"]),
        (&json!(true), &json!(false)),
        "{stats}"
    );
    assert_eq!(hold["pings"]["asked"], json!(true), "Chrome pinged: {stats}");
    assert!(!PINGS_READ.lock().unwrap().is_empty(), "Chrome read its pings");
    assert_eq!(firefox.inputs(), vec![], "nothing reached the window named");
}

/// The hold at a Chromium `drag_handle`'s end (ruling 888.1): a source that has not taken by the end finds the button
/// still down until B after the start's press, so a take inside it is a drag and drop under way, settled after the take
/// as any; one due after B finds it up at B: the family's rest before the release and its revisit fit inside the hold,
/// whose motionless wait is that rest (the review of task 115, P3). Both answer success. The handle's record carries the
/// hold.
#[test]
fn a_chromium_handle_s_end_holds_its_button_until_b_after_its_press_for_a_take() {
    support::fresh_display();
    let bound = hold_bound();
    for (take, inside) in [
        (Duration::from_millis(330), true),
        (bound + Duration::from_millis(150), false),
    ] {
        support::fresh_display();
        let (window, stop, recorder) = drag_source(OnRelease::TakesAfter(take));
        managed(window);
        let mut engine = Engine::start_with_stats(&[]);
        engine
            .request("drag_handle", json!({"action": "start", "x": 20, "y": 20}))
            .unwrap();
        engine
            .request("drag_handle", json!({"action": "move_to", "x": 60, "y": 20}))
            .unwrap();
        let ended = engine.request("drag_handle", json!({"action": "end"}));
        let stats = engine.stats_of(engine.last_id());
        sleep(SETTLE);
        stop.send(()).unwrap();
        recorder.join().unwrap();
        assert_eq!(ended, Ok(Value::Null), "take {take:?}: {stats}");
        let hold = &stats["handle"]["hold"];
        assert_eq!(hold["held"], json!(true), "{hold}");
        assert_eq!(hold["taken"], json!(inside), "{hold}");
        let after_take = *TAKE_TO_RELEASE.lock().unwrap();
        assert_eq!(
            after_take.is_some(),
            inside,
            "take {take:?}: the take came before the release"
        );
        let whole = PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release");
        if inside {
            // the rest after a real take, then the release
            let rest = after_take.unwrap();
            assert!(
                rest >= Duration::from_millis(25) && rest < Duration::from_millis(150),
                "released {rest:?} after the take"
            );
        } else {
            assert!(
                whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(25),
                "released {whole:?} after the press: the rest and the revisit inside B"
            );
        }
    }
}

/// The ping predictor (ruling 888.2, measurement only): while a hold runs with no take, the source is sent
/// `_NET_WM_PING` and each round trip is recorded in `--stats` (`hold.pings.round_trips`), one ping out at a time. An
/// answer that comes late is recorded and changes nothing: the release comes at B, and the answer is a plain drag's. A
/// source that lists no ping is not asked, and the record says why. On a guarded drag too.
#[test]
fn a_hold_with_no_take_pings_its_source_and_records_each_round_trip_without_changing_the_drag() {
    support::fresh_display();
    let bound = hold_bound();
    for (route, answer_after) in [
        (HoldRoute::InFront, Duration::ZERO),
        (HoldRoute::InFront, Duration::from_millis(150)),
        (HoldRoute::Guarded, Duration::ZERO),
    ] {
        let drag = held_drag(route, OnRelease::NeverTakes, Some(answer_after));
        let what = format!("{route:?}, answered {answer_after:?} after each ping");
        assert_eq!(drag.answer, Ok(Value::Null), "{what}: a plain drag");
        let whole = drag.press_to_release;
        assert!(
            whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(80),
            "{what}: released {whole:?} after the press, whatever the pings"
        );
        let pings = &drag.stats["hold"]["pings"];
        assert_eq!(pings["asked"], json!(true), "{what}: {pings}");
        let trips = pings["round_trips"].as_array().expect("round trips").clone();
        let answered: Vec<f64> = trips.iter().filter_map(|t| t["rtt_ms"].as_f64()).collect();
        assert!(!answered.is_empty(), "{what}: {pings}");
        if answer_after.is_zero() {
            assert!(trips.len() >= 3, "{what}: a ping every 25 ms or so: {pings}");
            assert!(answered.iter().all(|&ms| ms < 50.0), "{what}: {pings}");
        } else {
            assert!(answered.iter().all(|&ms| ms >= 145.0), "{what}: {pings}");
            assert!(trips.len() <= 4, "{what}: one at a time: {pings}");
        }
        // every ping went out inside the hold, none in its last 25 ms, whose answer could not come inside it (the
        // engine's clock: the source reads the press a little after the engine sent it)
        let last_ping = bound.as_secs_f64() * 1000.0 - 25.0;
        assert!(
            trips
                .iter()
                .all(|t| t["sent_after_press_ms"].as_f64().is_some_and(|ms| ms <= last_ping)),
            "{what}: {pings}"
        );
        // and the source read every one before the release: no ping went out after the hold
        let read = PINGS_READ.lock().unwrap().clone();
        assert_eq!(read.len(), trips.len(), "{what}: {pings}");
        assert!(read.iter().all(|&after| !after), "{what}: a ping after the release");
    }
    // a source that lists no ping: not asked, and why
    let drag = held_drag(HoldRoute::InFront, OnRelease::NeverTakes, None);
    assert_eq!(drag.answer, Ok(Value::Null));
    assert_eq!(
        drag.stats["hold"]["pings"],
        json!({"asked": false, "why": "the window lists no _NET_WM_PING"})
    );
    // the pings turned off (`--drag-dnd-hold-ping off`, measurement only, ruling 892): a source that answers pings is
    // asked none, the record says so, and the drag holds and answers as with them on
    for route in [HoldRoute::InFront, HoldRoute::Guarded] {
        let drag = held_drag_with(
            route,
            OnRelease::NeverTakes,
            Some(Duration::ZERO),
            &["--drag-dnd-hold-ping", "off"],
        );
        assert_eq!(drag.answer, Ok(Value::Null), "{route:?}");
        assert_eq!(
            drag.stats["hold"]["pings"],
            json!({"asked": false, "why": "disabled"}),
            "{route:?}"
        );
        assert_eq!(drag.stats["hold"]["held"], json!(true), "{route:?}");
        assert!(PINGS_READ.lock().unwrap().is_empty(), "{route:?}: no ping asked");
        let whole = drag.press_to_release;
        assert!(
            whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(80),
            "{route:?}: released {whole:?} after the press"
        );
    }
}

/// What a drag source's window says of itself beyond its class, for the adaptive hold's identification (`browser.rs`,
/// ruling 899): its `WM_WINDOW_ROLE`, this host as its `WM_CLIENT_MACHINE`, and the process its `_NET_WM_PID` names.
/// None (the default): none of them, a source the engine cannot identify, whose hold is fixed.
#[derive(Debug, Clone, Copy)]
struct Identity {
    role: &'static str,
    pid: u32,
}

static SOURCE_IDENTITY: std::sync::Mutex<Option<Identity>> = std::sync::Mutex::new(None);

/// The browser identity fixture (`tests/support/browser-app.py`): a process whose accessible application is named
/// `name`, run as a copy of the Python interpreter named `exe` ("chrome", a browser's executable) or as the interpreter
/// itself (`python3`, an executable that is no browser's).
struct BrowserApp {
    child: std::process::Child,
    pid: u32,
}

const BROWSER_APP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/support/browser-app.py");

impl BrowserApp {
    /// None, said on stderr, where python3-gi with GTK 3 is not installed, unless the run requires it
    /// (`CUA171_GTK_TESTS=required`).
    fn start(name: &str, exe: &str) -> Option<BrowserApp> {
        use std::io::BufRead;
        let gtk = std::process::Command::new("python3")
            .args([
                "-c",
                "import gi; gi.require_version('Gtk', '3.0'); from gi.repository import Gtk",
            ])
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success());
        if !gtk {
            assert!(
                std::env::var("CUA171_GTK_TESTS").as_deref() != Ok("required"),
                "python3-gi with GTK 3 is not installed, which this run requires (CUA171_GTK_TESTS=required)"
            );
            eprintln!("skipped: python3-gi with GTK 3 is not installed");
            return None;
        }
        let python = std::fs::canonicalize(
            std::env::split_paths(&std::env::var_os("PATH").unwrap())
                .map(|dir| dir.join("python3"))
                .find(|p| p.exists())
                .expect("python3 on PATH"),
        )
        .unwrap();
        let program = match exe {
            "python3" => python,
            name => {
                let dir = std::env::temp_dir().join(format!("cua-live-browser-{}", std::process::id()));
                std::fs::create_dir_all(&dir).unwrap();
                let copy = dir.join(name);
                if !copy.exists() {
                    std::fs::copy(&python, &copy).unwrap();
                }
                copy
            }
        };
        let mut child = std::process::Command::new(&program)
            .args([BROWSER_APP, name])
            .stdout(std::process::Stdio::piped())
            .spawn()
            .unwrap_or_else(|e| panic!("cannot start {}: {e}", program.display()));
        let mut line = String::new();
        std::io::BufReader::new(child.stdout.take().unwrap())
            .read_line(&mut line)
            .unwrap();
        let ready: Value = serde_json::from_str(&line).unwrap_or_else(|e| panic!("{e}: {line:?}"));
        assert_eq!(ready["ready"], json!(true), "{line}");
        let pid = child.id();
        Some(BrowserApp { child, pid })
    }
}

impl Drop for BrowserApp {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// A held drag (`held_drag_on`) from a source carrying `identity`, whose pings are answered `pings` after each.
fn identified_drag(
    identity: Option<Identity>,
    route: HoldRoute,
    on_release: OnRelease,
    pings: Option<Duration>,
    options: &[&str],
    sandboxed: bool,
) -> Option<HeldDrag> {
    *SOURCE_IDENTITY.lock().unwrap() = identity;
    let drag = held_drag_on(route, on_release, pings, options, sandboxed);
    *SOURCE_IDENTITY.lock().unwrap() = None;
    drag
}

/// The adaptive hold's three constants (`adaptive_hold.rs`), read from the engine's source.
fn adaptive_constant(name: &str) -> Duration {
    let source = include_str!("../src/adaptive_hold.rs");
    let ms = source
        .split_once(&format!("pub const {name}: Duration = Duration::from_millis("))
        .and_then(|(_, rest)| rest.split_once(')'))
        .and_then(|(ms, _)| ms.parse().ok())
        .unwrap_or_else(|| panic!("adaptive_hold.rs names {name} in milliseconds"));
    Duration::from_millis(ms)
}

/// The notice an extended hold with no take answers beside its ok, word for word (ruling 897).
const HOLD_NOTICE: &str = "the page may have started a drag that did not complete";

/// The extensible hold (rulings 897-900), through the real drag path, from a fake source identified as Chrome (its class,
/// its role "browser", this host, and a process whose accessible application is "Google Chrome" running `chrome`). On
/// the background route in front, the guarded drag and the foreground route:
/// - pings answered at once and no take: released at B (450), a plain drag, no notice (`fixed`): no release before B;
/// - pings answered 40 ms late and no take: held to press + 650, then a plain drag's ok carrying the notice (`noticed`);
/// - pings answered late and a take at +520, past B: the take is held for and goes the way any take goes (`extended`):
///   dropped in front, cancelled with the drag-and-drop sentence when guarded;
/// - a window that lists no `_NET_WM_PING`: no answer is no evidence, so it is held to 650 with the notice;
/// - pings off (`--drag-dnd-hold-ping off`): the fixed 450, no notice.
#[test]
fn an_identified_chrome_source_releases_at_b_on_fast_pings_and_holds_slow_ones_to_650_with_the_notice() {
    support::fresh_display();
    let Some(app) = BrowserApp::start("Google Chrome", "chrome") else {
        return;
    };
    let chrome = Some(Identity {
        role: "browser",
        pid: app.pid,
    });
    let bound = hold_bound();
    let extended = adaptive_constant("EXTENDED_HOLD_AFTER_PRESS");
    let within = |whole: Duration, at: Duration, what: &str| {
        assert!(
            whole + Duration::from_millis(5) >= at && whole < at + Duration::from_millis(45),
            "{what}: released {whole:?} after the press, not at {at:?}"
        );
    };
    for route in [HoldRoute::InFront, HoldRoute::Guarded, HoldRoute::Dedicated] {
        // fast: released at B, never sooner
        let drag = identified_drag(chrome, route, OnRelease::NeverTakes, Some(Duration::ZERO), &[], false).unwrap();
        let what = format!("{route:?}, fast pings");
        let adaptive = &drag.stats["hold"]["adaptive"];
        assert_eq!(drag.answer, Ok(Value::Null), "{what}");
        assert_eq!(drag.notice, None, "{what}");
        assert_eq!(adaptive["way"], json!("fixed"), "{what}: {adaptive}");
        assert_eq!(
            adaptive["why"],
            json!("every ping answered by B came back under 20 ms"),
            "{what}: {adaptive}"
        );
        assert_eq!(adaptive["source"]["identified"], json!(true), "{what}: {adaptive}");
        within(drag.press_to_release, bound, &what);
        // slow: held to 650, the notice on the ok
        let drag = identified_drag(
            chrome,
            route,
            OnRelease::NeverTakes,
            Some(Duration::from_millis(40)),
            &[],
            false,
        )
        .unwrap();
        let what = format!("{route:?}, slow pings");
        let adaptive = &drag.stats["hold"]["adaptive"];
        assert_eq!(drag.answer, Ok(Value::Null), "{what}");
        assert_eq!(drag.notice, Some(json!(HOLD_NOTICE)), "{what}: {adaptive}");
        assert_eq!(adaptive["way"], json!("noticed"), "{what}: {adaptive}");
        assert_eq!(drag.stats["hold_notice"], json!(true), "{what}");
        within(drag.press_to_release, extended, &what);
        // slow, a take past B inside the extension
        let take = bound + Duration::from_millis(70);
        let drag = identified_drag(
            chrome,
            route,
            OnRelease::TakesAfter(take),
            Some(Duration::from_millis(40)),
            &[],
            false,
        )
        .unwrap();
        let what = format!("{route:?}, slow pings, a take at {take:?}");
        let adaptive = &drag.stats["hold"]["adaptive"];
        assert_eq!(adaptive["way"], json!("extended"), "{what}: {adaptive}");
        assert!(
            drag.take_to_release.is_some(),
            "{what}: the take came before the release"
        );
        match route {
            HoldRoute::Guarded => {
                assert_eq!(drag.notice, None, "{what}");
                assert!(
                    drag.answer
                        .as_ref()
                        .is_err_and(|e| e.starts_with(&format!("{} began a drag and drop", drag.app))),
                    "{what}: cancelled in time: {:?}",
                    drag.answer
                )
            }
            // a take only the extension caught, its drop let land where nothing can confirm it (this display lists no
            // `_NET_ACTIVE_WINDOW`, the source no Electron cursor): before the extension the after-release watch
            // cancelled and reported that take, so it is never a plain ok now; the drop is pending unconfirmed
            _ => {
                assert_eq!(drag.answer, Ok(Value::Null), "{what}: dropped");
                assert!(
                    drag.notice
                        .as_ref()
                        .and_then(Value::as_str)
                        .is_some_and(|n| n.starts_with(&format!(
                            "Pending from your last drag, an unconfirmed drop: your drag into {} began a drag and drop",
                            drag.app
                        ))),
                    "{what}: {:?}, {}",
                    drag.notice,
                    drag.stats["after_release"]
                );
                assert_eq!(drag.stats["after_release"]["confirmed_by"], json!("Extended"), "{what}");
            }
        }
    }
    // no _NET_WM_PING: not evidence of a fast browser
    let drag = identified_drag(chrome, HoldRoute::InFront, OnRelease::NeverTakes, None, &[], false).unwrap();
    assert_eq!(
        drag.stats["hold"]["adaptive"]["way"],
        json!("noticed"),
        "{}",
        drag.stats["hold"]
    );
    assert_eq!(drag.notice, Some(json!(HOLD_NOTICE)));
    within(drag.press_to_release, extended, "no ping support");
    // pings off: the fixed hold
    let drag = identified_drag(
        chrome,
        HoldRoute::InFront,
        OnRelease::NeverTakes,
        Some(Duration::from_millis(40)),
        &["--drag-dnd-hold-ping", "off"],
        false,
    )
    .unwrap();
    let adaptive = &drag.stats["hold"]["adaptive"];
    assert_eq!(adaptive["way"], json!("fixed"), "{adaptive}");
    assert_eq!(adaptive["why"], json!("the hold's pings are off"), "{adaptive}");
    assert_eq!(drag.notice, None);
    within(drag.press_to_release, bound, "pings off");
}

/// Only a source positively identified as a Chrome or Chromium browser gets the extensible hold (ruling 899). Each of
/// these, whose pings come back fast or slow, keeps the fixed hold to B, with no extension and no
/// notice, and its record says why: an Electron-like window (role "browser-window"), a process whose executable is not a
/// browser's, an accessible application named for another app, and a window with no role, host or pid at all.
#[test]
fn a_source_not_positively_identified_as_a_browser_keeps_the_fixed_hold() {
    support::fresh_display();
    let (Some(chrome), Some(python), Some(other)) = (
        BrowserApp::start("Google Chrome", "chrome"),
        BrowserApp::start("Google Chrome", "python3"),
        BrowserApp::start("Spotify", "chrome"),
    ) else {
        return;
    };
    let bound = hold_bound();
    let cases = [
        (
            Some(Identity {
                role: "browser-window",
                pid: chrome.pid,
            }),
            "WM_WINDOW_ROLE \"browser-window\"",
        ),
        (
            Some(Identity {
                role: "browser",
                pid: python.pid,
            }),
            "not a Chrome or Chromium browser",
        ),
        (
            Some(Identity {
                role: "browser",
                pid: other.pid,
            }),
            "named \"Spotify\"",
        ),
        (None, "WM_WINDOW_ROLE"),
    ];
    for (identity, why) in cases {
        for pings in [Duration::ZERO, Duration::from_millis(40)] {
            let drag = identified_drag(
                identity,
                HoldRoute::InFront,
                OnRelease::NeverTakes,
                Some(pings),
                &[],
                false,
            )
            .unwrap();
            let what = format!("{identity:?}, pings answered after {pings:?}");
            let adaptive = &drag.stats["hold"]["adaptive"];
            assert_eq!(adaptive["way"], json!("fixed"), "{what}: {adaptive}");
            assert_eq!(adaptive["source"]["identified"], json!(false), "{what}: {adaptive}");
            assert!(
                adaptive["source"]["why"].as_str().is_some_and(|w| w.contains(why)),
                "{what}: {adaptive}"
            );
            assert_eq!(drag.answer, Ok(Value::Null), "{what}");
            assert_eq!(drag.notice, None, "{what}");
            let whole = drag.press_to_release;
            assert!(
                whole + Duration::from_millis(5) >= bound && whole < bound + Duration::from_millis(45),
                "{what}: released {whole:?} after the press"
            );
        }
    }
}

/// A `drag_handle`'s `end` from an identified Chrome source holds the same way: released at B on fast pings;
/// on slow ones held to 650, its ok carrying the notice; and a take only the extension caught, past B, where nothing can
/// confirm its drop, is pending unconfirmed, never a plain ok (the re-review of wave 3, I1).
#[test]
fn an_identified_chrome_handle_s_end_extends_on_slow_pings_and_carries_the_notice() {
    support::fresh_display();
    let Some(app) = BrowserApp::start("Google Chrome", "chrome") else {
        return;
    };
    let past_b = hold_bound() + Duration::from_millis(70);
    for (pings, on_release, way, at) in [
        (Duration::ZERO, OnRelease::NeverTakes, "fixed", hold_bound()),
        (
            Duration::from_millis(40),
            OnRelease::NeverTakes,
            "noticed",
            adaptive_constant("EXTENDED_HOLD_AFTER_PRESS"),
        ),
        (
            Duration::from_millis(40),
            OnRelease::TakesAfter(past_b),
            "extended",
            past_b,
        ),
    ] {
        support::fresh_display();
        *SOURCE_IDENTITY.lock().unwrap() = Some(Identity {
            role: "browser",
            pid: app.pid,
        });
        let (window, stop, recorder) = drag_source_answering(on_release, Some(pings));
        *SOURCE_IDENTITY.lock().unwrap() = None;
        managed(window);
        let mut engine = Engine::start_with_stats(&[]);
        engine
            .request("drag_handle", json!({"action": "start", "x": 20, "y": 20}))
            .unwrap();
        engine
            .request("drag_handle", json!({"action": "move_to", "x": 60, "y": 20}))
            .unwrap();
        let ended = engine.exchange("drag_handle", json!({"action": "end"}));
        let stats = engine.stats_of(engine.last_id());
        sleep(SETTLE);
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let hold = &stats["handle"]["hold"];
        assert_eq!(ended["ok"], json!(true), "{ended}");
        assert_eq!(hold["adaptive"]["way"], json!(way), "{hold}");
        match way {
            "noticed" => assert_eq!(ended["notice"], json!(HOLD_NOTICE), "{ended}"),
            "extended" => {
                assert!(
                    ended["notice"].as_str().is_some_and(|n| n.starts_with(
                        "Pending from your last drag, an unconfirmed drop: your drag into Google-chrome began a drag \
                         and drop"
                    )),
                    "{ended}: {}",
                    stats["handle"]
                );
                assert_eq!(
                    stats["handle"]["confirmed_by"],
                    json!("Extended"),
                    "{}",
                    stats["handle"]
                );
            }
            _ => assert_eq!(ended.get("notice"), None, "{ended}"),
        }
        let whole = PRESS_TO_RELEASE.lock().unwrap().expect("a press and a release");
        // a take's release comes after its rest; one with none at the hold's end
        let late = Duration::from_millis(if way == "extended" { 450 } else { 60 });
        assert!(
            whole + Duration::from_millis(5) >= at && whole < at + late,
            "{way}: released {whole:?} after the press, not at {at:?}"
        );
    }
}

/// In service the engine runs in a PID namespace of its own, where the browser's process cannot be seen (ruling 899):
/// there the accessible application's name identifies Chrome, so its slow pings extend the hold, and one named for another
/// app still does not: its hold stays fixed at B.
#[test]
fn in_its_own_pid_namespace_the_engine_identifies_chrome_by_its_accessible_application() {
    support::fresh_display();
    let (Some(chrome), Some(other)) = (
        BrowserApp::start("Google Chrome", "chrome"),
        BrowserApp::start("Spotify", "chrome"),
    ) else {
        return;
    };
    let identity = |pid| Some(Identity { role: "browser", pid });
    let Some(drag) = identified_drag(
        identity(chrome.pid),
        HoldRoute::InFront,
        OnRelease::NeverTakes,
        Some(Duration::from_millis(40)),
        &[],
        true,
    ) else {
        return;
    };
    let adaptive = &drag.stats["hold"]["adaptive"];
    assert_eq!(adaptive["way"], json!("noticed"), "{adaptive}");
    assert_eq!(adaptive["source"]["identified"], json!(true), "{adaptive}");
    assert!(
        adaptive["source"]["by"]
            .as_str()
            .is_some_and(|by| by.ends_with("executable not visible here")),
        "{adaptive}"
    );
    let drag = identified_drag(
        identity(other.pid),
        HoldRoute::InFront,
        OnRelease::NeverTakes,
        Some(Duration::from_millis(40)),
        &[],
        true,
    )
    .unwrap();
    let adaptive = &drag.stats["hold"]["adaptive"];
    assert_eq!(adaptive["way"], json!("fixed"), "{adaptive}");
    assert_eq!(adaptive["source"]["identified"], json!(false), "{adaptive}");
}

/// A drag whose path ends at or past B never enters the hold (the re-review of wave 3, I2): its last look for a take
/// stays, but no sampler ran, so its pings say nothing and nothing extends: an identified Chrome's slow-answering source
/// dragged along a path that lasts past B (zigzags, each reversal a browser's rest), and a short path with
/// `--drag-dnd-hold-ms 0`, each released at its path's end, a plain ok with no notice.
#[test]
fn a_drag_whose_path_ends_at_or_past_b_is_not_held_and_gets_no_notice() {
    support::fresh_display();
    let Some(app) = BrowserApp::start("Google Chrome", "chrome") else {
        return;
    };
    let chrome = Some(Identity {
        role: "browser",
        pid: app.pid,
    });
    let bound = hold_bound();
    let zigzag: Vec<Value> = (0..20)
        .map(|i| json!({"x": if i % 2 == 0 { 20 } else { 60 }, "y": 20 + i}))
        .collect();
    for (path, options) in [
        (Some(Value::Array(zigzag)), &[][..]),
        (None, &["--drag-dnd-hold-ms", "0"][..]),
    ] {
        let long = path.is_some();
        *HELD_PATH.lock().unwrap() = path;
        let drag = identified_drag(
            chrome,
            HoldRoute::InFront,
            OnRelease::NeverTakes,
            Some(Duration::from_millis(40)),
            options,
            false,
        )
        .unwrap();
        *HELD_PATH.lock().unwrap() = None;
        let what = if long { "a path past B" } else { "B of 0" };
        let hold = &drag.stats["hold"];
        let path_ms = Duration::from_secs_f64(hold["path_ms"].as_f64().expect("the path's length") / 1000.0);
        if long {
            assert!(path_ms >= bound, "{what}: the test's path lasts past B: {hold}");
        }
        assert_eq!(drag.answer, Ok(Value::Null), "{what}");
        assert_eq!(drag.notice, None, "{what}: {hold}");
        assert_eq!(drag.stats.get("hold_notice"), None, "{what}");
        assert_eq!(hold["adaptive"]["way"], json!("fixed"), "{what}: {hold}");
        assert_eq!(hold["pings"], Value::Null, "{what}: no sampler: {hold}");
        assert!(
            drag.press_to_release < path_ms + Duration::from_millis(80),
            "{what}: released {:?} after the press, its path {path_ms:?}",
            drag.press_to_release
        );
    }
}

/// The root window's `AT_SPI_BUS` set to `address` until dropped, then put back as it was.
struct RootBusAddress {
    conn: RustConnection,
    root: Window,
    atom: u32,
    saved: Option<(u32, u8, Vec<u8>)>,
}

impl RootBusAddress {
    fn set(address: &str) -> RootBusAddress {
        let (conn, screen) = x11rb::connect(None).expect("an X connection");
        let root = conn.setup().roots[screen].root;
        let atom = conn.intern_atom(false, b"AT_SPI_BUS").unwrap().reply().unwrap().atom;
        let reply = conn
            .get_property(false, root, atom, AtomEnum::ANY, 0, 4096)
            .unwrap()
            .reply()
            .unwrap();
        let saved = (reply.type_ != x11rb::NONE).then(|| (reply.type_, reply.format, reply.value.clone()));
        conn.change_property8(PropMode::REPLACE, root, atom, AtomEnum::STRING, address.as_bytes())
            .unwrap();
        conn.sync().unwrap();
        RootBusAddress {
            conn,
            root,
            atom,
            saved,
        }
    }
}

impl Drop for RootBusAddress {
    fn drop(&mut self) {
        match &self.saved {
            Some((type_, format, value)) => {
                let len = value.len() as u32 / (u32::from(*format) / 8).max(1);
                let _ = self
                    .conn
                    .change_property(PropMode::REPLACE, self.root, self.atom, *type_, *format, len, value);
            }
            None => {
                let _ = self.conn.delete_property(self.root, self.atom);
            }
        }
        let _ = self.conn.sync();
    }
}

/// The identification's whole bus lookup is bounded (the re-review of wave 3, I3): an accessibility bus that accepts the
/// connection and then says nothing, met cold (the engine's first bus use), leaves the source unidentified within the
/// bound, before the press, and its drag keeps the fixed hold at B; the engine never waits out its 2 s I/O timeout.
#[test]
fn a_silent_accessibility_bus_met_cold_leaves_the_source_unidentified_within_the_bound() {
    support::fresh_display();
    let socket = std::env::temp_dir().join(format!("cua-live-silent-bus-{}", std::process::id()));
    let _ = std::fs::remove_file(&socket);
    let listener = std::os::unix::net::UnixListener::bind(&socket).unwrap();
    // every connection accepted and kept, never read from or answered
    let held = std::thread::spawn(move || {
        let mut kept = Vec::new();
        for stream in listener.incoming().take(4) {
            match stream {
                Ok(stream) => kept.push(stream),
                Err(_) => break,
            }
        }
        kept
    });
    let silent = RootBusAddress::set(&format!("unix:path={}", socket.display()));
    a_drag_on_an_unanswering_bus_keeps_the_fixed_hold_within_the_bound("a silent bus");
    drop(silent);
    let _ = std::fs::remove_file(&socket);
    drop(held);
}

/// The connection itself is bounded too (the re-review of wave 4, I3): an accessibility bus whose listener's accept
/// queue is full (a live socket that never accepts, its backlog taken) would hold a blocking connect until it accepts,
/// and 0.4.1 never made a drag wait on the bus. Met cold, it leaves the source unidentified within the bound. The
/// listener ends by itself after 8 s, so an engine that waits on it fails this test rather than hanging it.
#[test]
fn a_saturated_accessibility_bus_met_cold_leaves_the_source_unidentified_within_the_bound() {
    use std::io::BufRead;
    support::fresh_display();
    let socket = std::env::temp_dir().join(format!("cua-live-full-bus-{}", std::process::id()));
    let _ = std::fs::remove_file(&socket);
    // a listener with a backlog of none, filled by connections it never accepts until a connect would block
    const FULL: &str = "import select, socket, sys\n\
        path = sys.argv[1]\n\
        l = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); l.bind(path); l.listen(0)\n\
        kept = []\n\
        while True:\n\
        \x20   c = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); c.setblocking(False)\n\
        \x20   try:\n\
        \x20       c.connect(path); kept.append(c)\n\
        \x20   except BlockingIOError:\n\
        \x20       break\n\
        print(len(kept), flush=True)\n\
        select.select([sys.stdin], [], [], 8)\n";
    let mut full = std::process::Command::new("python3")
        .args(["-I", "-c", FULL])
        .arg(&socket)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .expect("python3");
    let mut filled = String::new();
    std::io::BufReader::new(full.stdout.take().unwrap())
        .read_line(&mut filled)
        .unwrap();
    assert!(
        filled.trim().parse::<u32>().is_ok_and(|n| n >= 1),
        "the listener's queue filled: {filled:?}"
    );
    let saturated = RootBusAddress::set(&format!("unix:path={}", socket.display()));
    a_drag_on_an_unanswering_bus_keeps_the_fixed_hold_within_the_bound("a saturated bus");
    drop(saturated);
    drop(full.stdin.take());
    let _ = full.wait();
    let _ = std::fs::remove_file(&socket);
}

/// The bus's writes are bounded too, and a stall is not for the connection's life (the final review of wave 5; ruling
/// 913.2): an engine whose bus connection is warm (its last drag identified Chrome through it) meets a bus that stops
/// draining (`tests/support/bus-stall-proxy.py`: thousands of children, then nothing read, so the batch that follows
/// fills the socket). That drag goes ahead on the fixed hold within the bound, the connection is dropped, and once the
/// bus drains again the next drag connects anew and identifies Chrome.
#[test]
fn a_warm_bus_that_stops_draining_costs_one_drag_its_identification_and_the_next_reconnects() {
    use std::io::{BufRead, Write};
    support::fresh_display();
    let Some(app) = BrowserApp::start("Google Chrome", "chrome") else {
        return;
    };
    let upstream = root_bus_address().expect("the display names its accessibility bus");
    let socket = std::env::temp_dir().join(format!("cua-live-stall-bus-{}", std::process::id()));
    let mut proxy = std::process::Command::new("python3")
        .args([
            "-I",
            concat!(env!("CARGO_MANIFEST_DIR"), "/tests/support/bus-stall-proxy.py"),
        ])
        .arg(&socket)
        .arg(&upstream)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .expect("python3");
    // the proxy's lines, each waited for at most 10 s, so a proxy that stops answering fails the test, never hangs it
    let (lines, said) = mpsc::channel();
    let out = proxy.stdout.take().unwrap();
    std::thread::spawn(move || {
        for line in std::io::BufReader::new(out).lines().map_while(Result::ok) {
            if lines.send(line).is_err() {
                break;
            }
        }
    });
    let next = || {
        said.recv_timeout(Duration::from_secs(10))
            .expect("the proxy's next line")
    };
    let mut tell = proxy.stdin.take().unwrap();
    assert_eq!(next(), "ready");
    let proxied = RootBusAddress::set(&format!("unix:path={}", socket.display()));
    *SOURCE_IDENTITY.lock().unwrap() = Some(Identity {
        role: "browser",
        pid: app.pid,
    });
    let (window, stop, recorder) = drag_source_answering(OnRelease::NeverTakes, Some(Duration::from_millis(40)));
    *SOURCE_IDENTITY.lock().unwrap() = None;
    in_front(window);
    let mut engine = Engine::start_with_stats(&[]);
    let bound = hold_bound();
    let identify = adaptive_constant("IDENTIFY_BOUND");
    let mut drag = |what: &str| {
        let started = Instant::now();
        let answer = engine.exchange(
            "drag",
            json!({"window": {"id": window}, "path": [{"x": 20, "y": 20}, {"x": 60, "y": 20}]}),
        );
        let answered = started.elapsed();
        let stats = engine.stats_of(engine.last_id());
        assert_eq!(answer["ok"], json!(true), "{what}: {answer}");
        sleep(SETTLE);
        (stats, answered)
    };
    let (warm, _) = drag("warm");
    assert_eq!(
        warm["hold"]["adaptive"]["source"]["identified"],
        json!(true),
        "warm: {}",
        warm["hold"]
    );
    writeln!(tell, "stall").unwrap();
    assert_eq!(next(), "ok");
    let (stalled, answered) = drag("stalled");
    let adaptive = &stalled["hold"]["adaptive"];
    let ms = Duration::from_secs_f64(stalled["browser_identity"]["ms"].as_f64().unwrap() / 1000.0);
    assert_eq!(adaptive["source"]["identified"], json!(false), "stalled: {adaptive}");
    assert_eq!(adaptive["way"], json!("fixed"), "stalled: {adaptive}");
    assert!(
        ms < identify + Duration::from_millis(15),
        "stalled: the lookup took {ms:?}"
    );
    assert!(
        answered < bound + identify + Duration::from_millis(200),
        "stalled: answered {answered:?} after the request"
    );
    assert_eq!(next(), "stalled", "the bus stalled the drag's connection");
    writeln!(tell, "forward").unwrap();
    // a connection the drag made again inside its bound may have stalled too
    while next() != "ok" {}
    let (again, _) = drag("drained again");
    assert_eq!(
        again["hold"]["adaptive"]["source"]["identified"],
        json!(true),
        "drained again: {}",
        again["hold"]
    );
    drop(engine);
    stop.send(()).unwrap();
    recorder.join().unwrap();
    drop(proxied);
    drop(tell);
    let _ = proxy.kill();
    let _ = proxy.wait();
    let _ = std::fs::remove_file(&socket);
}

/// The root window's `AT_SPI_BUS`, the accessibility bus's address, when the display names one.
fn root_bus_address() -> Option<String> {
    let (conn, screen) = x11rb::connect(None).ok()?;
    let root = conn.setup().roots[screen].root;
    let atom = conn.intern_atom(false, b"AT_SPI_BUS").ok()?.reply().ok()?.atom;
    let reply = conn
        .get_property(false, root, atom, AtomEnum::ANY, 0, 4096)
        .ok()?
        .reply()
        .ok()?;
    (reply.type_ != x11rb::NONE).then(|| String::from_utf8_lossy(&reply.value).into_owned())
}

/// An identified Chrome's drag on a fresh engine whose accessibility bus does not answer (`what`): the lookup ends
/// within IDENTIFY_BOUND, the source unidentified, and the drag keeps the fixed hold at B.
fn a_drag_on_an_unanswering_bus_keeps_the_fixed_hold_within_the_bound(what: &str) {
    let bound = hold_bound();
    let identify = adaptive_constant("IDENTIFY_BOUND");
    let drag = identified_drag(
        Some(Identity {
            role: "browser",
            pid: std::process::id(),
        }),
        HoldRoute::InFront,
        OnRelease::NeverTakes,
        Some(Duration::from_millis(40)),
        &[],
        false,
    )
    .unwrap();
    let identity = &drag.stats["browser_identity"];
    let adaptive = &drag.stats["hold"]["adaptive"];
    assert_eq!(identity["bus"], json!(true), "{what}: {identity}");
    let ms = Duration::from_secs_f64(identity["ms"].as_f64().unwrap() / 1000.0);
    assert!(
        ms < identify + Duration::from_millis(15),
        "{what}: the lookup took {ms:?}: {identity}"
    );
    assert_eq!(adaptive["source"]["identified"], json!(false), "{what}: {adaptive}");
    assert_eq!(adaptive["way"], json!("fixed"), "{what}: {adaptive}");
    assert_eq!(drag.notice, None, "{what}");
    assert!(
        drag.answered < bound + identify + Duration::from_millis(200),
        "{what}: answered {:?} after the request",
        drag.answered
    );
}

/// A window's identification is read again at every drag (the re-review of wave 3, I3): a reused source window whose
/// role, then whose process's accessible application, stops being a Chrome browser's is unidentified at once, and
/// identified again once it is back. Its slow pings extend the hold only while it is identified.
#[test]
fn a_reused_window_s_identity_that_changes_and_recovers_is_read_again_at_every_drag() {
    support::fresh_display();
    let (Some(chrome), Some(other)) = (
        BrowserApp::start("Google Chrome", "chrome"),
        BrowserApp::start("Spotify", "chrome"),
    ) else {
        return;
    };
    *SOURCE_IDENTITY.lock().unwrap() = Some(Identity {
        role: "browser",
        pid: chrome.pid,
    });
    let (window, stop, recorder) = drag_source_answering(OnRelease::NeverTakes, Some(Duration::from_millis(40)));
    *SOURCE_IDENTITY.lock().unwrap() = None;
    in_front(window);
    let (conn, _) = x11rb::connect(None).unwrap();
    let atom = |name: &[u8]| conn.intern_atom(false, name).unwrap().reply().unwrap().atom;
    let (role, pid) = (atom(b"WM_WINDOW_ROLE"), atom(b"_NET_WM_PID"));
    let set_role = |value: &str| {
        conn.change_property8(PropMode::REPLACE, window, role, AtomEnum::STRING, value.as_bytes())
            .unwrap();
        conn.sync().unwrap();
    };
    let set_pid = |value: u32| {
        conn.change_property32(PropMode::REPLACE, window, pid, AtomEnum::CARDINAL, &[value])
            .unwrap();
        conn.sync().unwrap();
    };
    let mut engine = Engine::start_with_stats(&[]);
    let mut drag = |what: &str, identified: bool| {
        let answer = engine.exchange(
            "drag",
            json!({"window": {"id": window}, "path": [{"x": 20, "y": 20}, {"x": 60, "y": 20}]}),
        );
        let stats = engine.stats_of(engine.last_id());
        let adaptive = &stats["hold"]["adaptive"];
        assert_eq!(answer["ok"], json!(true), "{what}: {answer}");
        assert_eq!(
            adaptive["source"]["identified"],
            json!(identified),
            "{what}: {adaptive}"
        );
        assert_eq!(
            adaptive["way"],
            json!(if identified { "noticed" } else { "fixed" }),
            "{what}: {adaptive}"
        );
        sleep(SETTLE);
    };
    drag("Chrome", true);
    set_role("browser-window");
    drag("its role changed", false);
    set_role("browser");
    drag("its role back", true);
    set_pid(other.pid);
    drag("its process's application another", false);
    set_pid(chrome.pid);
    drag("its process back", true);
    drop(engine);
    stop.send(()).unwrap();
    recorder.join().unwrap();
}

/// The late-take watch after a release with no take (ruling 888.3) runs 700 ms after the release, past 0.4.1's 300 ms,
/// off the request path: the drag answers at its release, a take 500 ms after it is still cancelled and reported, the
/// read that follows carries the notice and the next acting request is refused with it, on a guarded drag and on one the
/// engine lets drop; a take after the watch's end is not seen, and nothing is pending.
#[test]
fn a_take_up_to_700_ms_after_a_plain_drag_s_release_is_reported_and_one_later_is_not() {
    support::fresh_display();
    let bound = hold_bound();
    for route in [HoldRoute::Guarded, HoldRoute::InFront] {
        let late = Duration::from_millis(500);
        assert!(late > Duration::from_millis(300) && late < WATCH);
        support::fresh_display();
        let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
        let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(late));
        match route {
            HoldRoute::Guarded => focus_nothing(),
            _ => in_front(window),
        }
        let mut engine = Engine::start();
        let app = app_of(&mut engine, window);
        let started = Instant::now();
        assert_eq!(
            engine.request("drag", json!({"window": {"id": window}, "path": path})),
            Ok(Value::Null),
            "{route:?}: no take by the release, a plain drag"
        );
        assert!(
            started.elapsed() < bound + Duration::from_millis(150),
            "{route:?}: answered at the release, the watch not waited for: {:?}",
            started.elapsed()
        );
        sleep(late + Duration::from_millis(200));
        let read = engine.exchange("list_windows", json!({}));
        assert_eq!(
            read["notice"],
            json!(late_notice(&app)),
            "{route:?}: the read carries the notice"
        );
        assert_eq!(
            engine.request("preflight", json!({})),
            Err(late_refusal(&app, "preflight")),
            "{route:?}: the next acting request refused"
        );
        assert_eq!(
            engine.request("preflight", json!({})),
            Ok(Value::Null),
            "{route:?}: once"
        );
        stop.send(()).unwrap();
        let seen = recorder.join().unwrap();
        assert!(
            seen.contains(&Input::KeyPress { sent: true }),
            "{route:?}: the late take's Escape: {seen:?}"
        );
    }
    // a take after the watch's end: not seen, nothing pending
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
    let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(WATCH + Duration::from_millis(200)));
    focus_nothing();
    let mut engine = Engine::start();
    assert_eq!(
        engine.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    sleep(WATCH + Duration::from_millis(400));
    let read = engine.exchange("list_windows", json!({}));
    assert_eq!(read["notice"], Value::Null, "{read}");
    assert_eq!(engine.request("preflight", json!({})), Ok(Value::Null));
    stop.send(()).unwrap();
    recorder.join().unwrap();
}

/// What a [`coalescing_source`] dispatched: each motion it handed on (window-relative, with its button state), and when
/// it took `XdndSelection` after the press (None: never).
#[derive(Debug, Default)]
struct Coalesced {
    dispatched: Vec<(i16, i16, u16)>,
    take_after_press: Option<Duration>,
}

/// A window of the test's own, classed `Google-chrome`, whose client reads input as Chromium's X11 window does with
/// core `MotionNotify` (`ui/base/x/x11_util.cc` `CoalescePendingMotionEvents`, Chrome 156; V5's lost motion): busy for
/// `stall` from the press, reading nothing, then, at each motion it reads, every matching motion already queued behind
/// it (same window, child and state; other events without coordinates skipped over) thrown away, and the one read
/// dispatched. It takes `XdndSelection` at the first dispatched motion with button 1 held at least 4 px from the press,
/// as Blink starts its drag and drop. It runs until told to stop.
fn coalescing_source(stall: Duration) -> (Window, mpsc::Sender<()>, std::thread::JoinHandle<Coalesced>) {
    let (ready, window) = mpsc::channel();
    let (stop, stopped) = mpsc::channel();
    let handle = std::thread::spawn(move || {
        let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
        let mask = EventMask::BUTTON_PRESS | EventMask::BUTTON_RELEASE | EventMask::BUTTON1_MOTION;
        probe
            .conn
            .change_window_attributes(
                probe.id,
                &x11rb::protocol::xproto::ChangeWindowAttributesAux::new().event_mask(mask),
            )
            .unwrap();
        let selection = probe
            .conn
            .intern_atom(false, b"XdndSelection")
            .unwrap()
            .reply()
            .unwrap()
            .atom;
        probe.conn.sync().unwrap();
        ready.send(probe.id).unwrap();
        let mut out = Coalesced::default();
        let mut queue: std::collections::VecDeque<Event> = std::collections::VecDeque::new();
        let mut pressed: Option<(Instant, i16, i16)> = None;
        let mut stalled = false;
        while stopped.try_recv() == Err(mpsc::TryRecvError::Empty) {
            while let Some(event) = probe.conn.poll_for_event().unwrap() {
                queue.push_back(event);
            }
            while let Some(event) = queue.pop_front() {
                match event {
                    Event::ButtonPress(e) => {
                        pressed = Some((Instant::now(), e.event_x, e.event_y));
                        if !stalled {
                            // busy from the press: everything the engine sends meanwhile queues unread
                            stalled = true;
                            sleep(stall);
                            while let Some(event) = probe.conn.poll_for_event().unwrap() {
                                queue.push_back(event);
                            }
                        }
                    }
                    Event::MotionNotify(m) => {
                        // `conn->ReadResponses()`, then the walk: matching motions moved out, the rest left
                        while let Some(event) = probe.conn.poll_for_event().unwrap() {
                            queue.push_back(event);
                        }
                        let mut kept = std::collections::VecDeque::new();
                        let mut walking = true;
                        for next in queue.drain(..) {
                            if walking {
                                match &next {
                                    Event::MotionNotify(n)
                                        if n.event == m.event && n.child == m.child && n.state == m.state =>
                                    {
                                        continue;
                                    }
                                    Event::MotionNotify(_) | Event::ButtonPress(_) | Event::ButtonRelease(_) => {
                                        walking = false
                                    }
                                    _ => {}
                                }
                            }
                            kept.push_back(next);
                        }
                        queue = kept;
                        let state = u16::from(m.state);
                        out.dispatched.push((m.event_x, m.event_y, state));
                        if let Some((at, px, py)) = pressed
                            && out.take_after_press.is_none()
                            && state & u16::from(x11rb::protocol::xproto::KeyButMask::BUTTON1) != 0
                            && ((m.event_x - px).abs() >= 4 || (m.event_y - py).abs() >= 4)
                        {
                            probe
                                .conn
                                .set_selection_owner(probe.id, selection, x11rb::CURRENT_TIME)
                                .unwrap();
                            probe.conn.flush().unwrap();
                            out.take_after_press = Some(at.elapsed());
                        }
                    }
                    _ => {}
                }
            }
            sleep(Duration::from_millis(1));
        }
        out
    });
    (window.recv().unwrap(), stop, handle)
}

/// V5's lost motion (2026-11-13): a Chromium window busy from the press until the background drag's whole short path is
/// queued gets only the first motion it reads (Chromium's core `MotionNotify` coalescing, [`coalescing_source`]), so it
/// never starts its drag and drop and, on 0.4.0, the drag answered success with nothing dropped. The hold now refreshes
/// the path's end while it waits, so the motion read once the window catches up carries it: the take comes inside the
/// hold, and the floor follows. A window that catches up only past the hold's last refresh still gets nothing (the
/// stated residual).
#[test]
fn a_chromium_window_busy_through_a_background_drag_s_path_still_gets_its_end_from_the_hold() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
    let (window, stop, source) = coalescing_source(Duration::from_millis(100));
    in_front(window);
    let mut engine = Engine::start_with(&[]);
    let started = Instant::now();
    let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
    let answered = started.elapsed();
    set_active_window(None);
    dragged.unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    let seen = source.join().unwrap();
    let took = seen
        .take_after_press
        .unwrap_or_else(|| panic!("the window took nothing: it dispatched {:?}", seen.dispatched));
    assert!(
        took < Duration::from_millis(220),
        "taken {took:?} after the press, inside the hold: {:?}",
        seen.dispatched
    );
    assert!(
        answered >= took + Duration::from_millis(345),
        "the floor after the take: answered after {answered:?}"
    );
    // a window that reads again only after the hold's last refresh: the first motion alone, no take (the residual)
    let (window, stop, source) = coalescing_source(Duration::from_millis(260));
    in_front(window);
    let mut engine = Engine::start_with(&[]);
    let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
    set_active_window(None);
    dragged.unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    let seen = source.join().unwrap();
    assert_eq!(seen.take_after_press, None, "{:?}", seen.dispatched);
    let held = seen
        .dispatched
        .iter()
        .filter(|(_, _, state)| state & u16::from(x11rb::protocol::xproto::KeyButMask::BUTTON1) != 0)
        .count();
    assert_eq!(held, 1, "the first held motion alone: {:?}", seen.dispatched);
}

/// The window given `WM_STATE` (normal), as a window manager marks the clients it manages, so the engine finds it as
/// the client under a desktop point (`X11::client_at`); the test's display has no window manager to do it.
fn managed(window: Window) {
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let state = conn.intern_atom(false, b"WM_STATE").unwrap().reply().unwrap().atom;
    conn.change_property32(PropMode::REPLACE, window, state, state, &[1, x11rb::NONE])
        .unwrap();
    conn.sync().unwrap();
}

/// The same release schedule on a drag that names no window (the desktop route, XTEST): the engine resolves the window
/// under the path's start for the drag's pacing, and a Chromium drop there is as much the engine's to let land, in
/// either mode, as one into a named window in front (task 18 review).
#[test]
fn a_windowless_drag_and_drop_over_chromium_is_released_no_sooner_than_350_ms_after_the_take() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    for args in [&[][..], &["--desktop", "dedicated"][..]] {
        let (window, stop, recorder) = drag_source(OnRelease::Nothing);
        managed(window);
        let mut engine = Engine::start_with(args);
        engine.request("drag", json!({"path": path})).unwrap();
        sleep(SETTLE);
        stop.send(()).unwrap();
        let seen = recorder.join().unwrap();
        assert_eq!(
            seen,
            vec![
                Input::ButtonPress { button: 1, sent: false },
                Input::ButtonRelease { button: 1, sent: false },
            ],
            "{args:?}: the desktop route's press and release, nothing else"
        );
        let after_take = TAKE_TO_RELEASE.lock().unwrap().expect("the source took XdndSelection");
        assert!(
            after_take >= Duration::from_millis(345),
            "{args:?}: released {after_take:?} after the take"
        );
        assert!(
            after_take < Duration::from_millis(600),
            "{args:?}: released {after_take:?} after the take"
        );
    }
}

/// A drag and drop that begins only after the drag's release (the source takes `XdndSelection` and the focus 30 ms
/// after it, where no look during the drag could see it): the drag answers at its release as a plain drag; the watch,
/// told the instant the button went up, sends the cancel's Escape within a few milliseconds of the take, not after any
/// wait of the drag's own; a read runs, and the first acting request answers the notice, not run, with
/// nothing sent (the design session's rulings, 2026-10-31).
#[test]
fn a_drag_and_drop_that_begins_after_the_release_is_reported_by_the_next_acting_request() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::TakesLate);
    focus_nothing();
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    *TAKE_TO_ESCAPE.lock().unwrap() = None;
    let started = Instant::now();
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null),
        "no take by the release: a plain drag"
    );
    let answered = started.elapsed();
    sleep(SETTLE);
    let waited = TAKE_TO_ESCAPE
        .lock()
        .unwrap()
        .expect("the watch's Escape reached the source");
    assert!(
        waited < Duration::from_millis(50),
        "the Escape {waited:?} after the take: at once"
    );
    let read = shared.exchange("list_windows", json!({}));
    assert_eq!(read["ok"], json!(true), "a read runs");
    assert_eq!(
        read["notice"],
        json!(late_notice(&app)),
        "and its reply carries the notice"
    );
    assert_eq!(
        shared.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Err(late_refusal(&app, "click"))
    );
    assert_eq!(
        shared.exchange("list_windows", json!({}))["notice"],
        Value::Null,
        "reported, and gone"
    );
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ],
        "the release, the watch's Escape, and nothing of the refused click"
    );
    // the same drag unwatched (dedicated mode: the same route and pacing) takes about as long: no settle on the
    // request path
    let (window, stop, recorder) = drag_source(OnRelease::Nothing);
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    let started = Instant::now();
    dedicated
        .request("drag", json!({"window": {"id": window}, "path": path}))
        .unwrap();
    let unwatched = started.elapsed();
    stop.send(()).unwrap();
    let _ = recorder.join();
    assert!(
        answered < unwatched + Duration::from_millis(150),
        "no settle on the request path: {answered:?} against {unwatched:?} unwatched"
    );
}

/// The root's `_NET_SUPPORTED` listing `_NET_ACTIVE_WINDOW`, as a window manager that supports the request lists it,
/// for the guard's life, and deleted at its end: the test's display has no window manager. The guard keeps its X
/// connection open, since the test's server resets (its root properties gone, its pointer centred) once its last
/// client leaves.
struct ActiveWindowSupported {
    conn: RustConnection,
    root: Window,
    supported: u32,
}

impl ActiveWindowSupported {
    fn listed() -> ActiveWindowSupported {
        let (conn, screen) = x11rb::connect(None).expect("an X connection");
        let root = conn.setup().roots[screen].root;
        let atom = |name: &[u8]| conn.intern_atom(false, name).unwrap().reply().unwrap().atom;
        let (supported, active) = (atom(b"_NET_SUPPORTED"), atom(b"_NET_ACTIVE_WINDOW"));
        conn.change_property32(PropMode::REPLACE, root, supported, AtomEnum::ATOM, &[active])
            .unwrap();
        conn.sync().unwrap();
        ActiveWindowSupported { conn, root, supported }
    }
}

impl Drop for ActiveWindowSupported {
    fn drop(&mut self) {
        let _ = self.conn.delete_property(self.root, self.supported);
        let _ = self.conn.sync();
    }
}

/// #264 (M4's T14): a late take on every Chromium drag whose drop the engine lets land, not only a guarded background
/// one. In front on a shared desktop (the background route), on a dedicated desktop, and on the desktop route over
/// Chromium, a source that takes `XdndSelection` only after the drag's release (a real take, no fault injected) is
/// cancelled at once by an Escape on the route the drag used (synthetic, or XTEST); the drag answered at its release, a
/// read that follows runs and its reply carries the notice, and the next acting request is refused once, sending
/// nothing. On the background route the Escape comes inside the drag's session, before its `FocusOut`.
#[test]
fn a_late_take_into_a_chromium_window_the_engine_lets_drop_is_cancelled_on_the_drag_s_route_and_reported_by_every_reply()
 {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    for (case, args, named, synthetic) in [
        ("in front, shared", &[][..], true, true),
        ("dedicated", &["--desktop", "dedicated"][..], true, true),
        ("the desktop route", &[][..], false, false),
    ] {
        let (window, stop, recorder) = drag_source(OnRelease::TakesLate);
        managed(window);
        in_front(window);
        // the real pointer in the window, so the dedicated drag keeps the background route
        pointer_to(100, 100);
        let mut engine = Engine::start_with(args);
        let app = app_of(&mut engine, window);
        *TAKE_TO_ESCAPE.lock().unwrap() = None;
        let request = if named {
            json!({"window": {"id": window}, "path": path})
        } else {
            json!({"path": path})
        };
        assert_eq!(
            engine.request("drag", request),
            Ok(Value::Null),
            "{case}: answered at the release"
        );
        sleep(SETTLE);
        let waited = TAKE_TO_ESCAPE
            .lock()
            .unwrap()
            .unwrap_or_else(|| panic!("{case}: the watch's Escape reached the source"));
        assert!(
            waited < Duration::from_millis(50),
            "{case}: the Escape {waited:?} after the take"
        );
        let read = engine.exchange("list_windows", json!({}));
        assert_eq!(read["ok"], json!(true), "{case}: a read runs");
        assert_eq!(
            read["notice"],
            json!(late_notice(&app)),
            "{case}: its reply carries the notice"
        );
        assert_eq!(
            engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
            Err(late_refusal(&app, "click")),
            "{case}"
        );
        assert_eq!(
            engine.exchange("list_windows", json!({}))["notice"],
            Value::Null,
            "{case}: reported once"
        );
        set_active_window(None);
        stop.send(()).unwrap();
        let seen = recorder.join().unwrap();
        assert_eq!(
            seen,
            vec![
                Input::ButtonPress {
                    button: 1,
                    sent: synthetic
                },
                Input::ButtonRelease {
                    button: 1,
                    sent: synthetic
                },
                Input::KeyPress { sent: synthetic },
                Input::KeyRelease { sent: synthetic },
            ],
            "{case}: the drag, the watch's Escape on its route, nothing of the refused click"
        );
        // the window holds the real focus here, so its session synthesizes no focus change; whatever `FocusOut` it
        // sent comes after the watch's Escape (the guard's case above proves the session kept for it)
        let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
        let at = |kind: &str| order.iter().position(|(what, _)| *what == kind);
        assert!(
            at("focus-out").is_none_or(|out| at("escape").is_some_and(|escape| escape < out)),
            "{case}: the Escape before any FocusOut: {order:?}"
        );
    }
}

/// The drop's confirmation (the design session's ruling on task 68, 2026-11-09): a Chrome drag and drop under way at
/// its release, under a window manager that lists `_NET_ACTIVE_WINDOW`, is confirmed by Chrome's own activation request
/// for its window after the release; with none inside `dnd::DROP_CONFIRM` the drop is unconfirmed, never ok, and every
/// reply carries that notice until the next acting request, refused. An acting request straight after the drag waits
/// for the rest of the window rather than run first. With no window manager support, the floor answers as before.
#[test]
fn a_chrome_drop_under_way_at_its_release_is_confirmed_by_its_activation_request_or_reported_unconfirmed() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let drop_with = |activates: bool, supported: bool| {
        let listed = supported.then(ActiveWindowSupported::listed);
        let (window, stop, recorder) = drag_source(OnRelease::Drops {
            activates,
            cursors: &[],
        });
        in_front(window);
        let mut engine = Engine::start();
        let app = app_of(&mut engine, window);
        let dragged = engine.request("drag", json!({"window": {"id": window}, "path": path}));
        (listed, window, stop, recorder, engine, app, dragged)
    };
    // confirmed: no notice, and the next acting request runs
    let (listed, window, stop, recorder, mut engine, _, dragged) = drop_with(true, true);
    assert_eq!(dragged, Ok(Value::Null));
    sleep(SETTLE);
    assert_eq!(
        engine.exchange("list_windows", json!({}))["notice"],
        Value::Null,
        "a confirmed drop"
    );
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Ok(Value::Null)
    );
    set_active_window(None);
    stop.send(()).unwrap();
    let _ = recorder.join();
    drop(listed);
    // unconfirmed: every reply carries the notice, the next acting request is refused once
    let (listed, window, stop, recorder, mut engine, app, dragged) = drop_with(false, true);
    assert_eq!(dragged, Ok(Value::Null), "the drag answered at its release");
    sleep(SETTLE);
    for read in ["list_windows", "list_apps"] {
        let answer = engine.exchange(read, json!({}));
        assert_eq!(answer["notice"], json!(unconfirmed_notice(&app)), "{read}");
    }
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Err(unconfirmed_refusal(&app, "click"))
    );
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Ok(Value::Null)
    );
    set_active_window(None);
    stop.send(()).unwrap();
    let seen = recorder.join().unwrap();
    assert_eq!(
        seen.iter().filter(|i| matches!(i, Input::ButtonPress { .. })).count(),
        2,
        "the drag's press and the second click's, nothing of the refused one: {seen:?}"
    );
    drop(listed);
    // an acting request straight after the drag's answer waits for the window's rest, and is refused
    let (listed, window, stop, recorder, mut engine, app, dragged) = drop_with(false, true);
    assert_eq!(dragged, Ok(Value::Null));
    let started = Instant::now();
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Err(unconfirmed_refusal(&app, "click"))
    );
    assert!(
        started.elapsed() < Duration::from_millis(200),
        "bounded by the window: {:?}",
        started.elapsed()
    );
    set_active_window(None);
    stop.send(()).unwrap();
    let _ = recorder.join();
    drop(listed);
    // no window manager support: nothing to confirm by, the floor answers as before
    let (_, window, stop, recorder, mut engine, _, dragged) = drop_with(false, false);
    assert_eq!(dragged, Ok(Value::Null));
    sleep(SETTLE);
    assert_eq!(engine.exchange("list_windows", json!({}))["notice"], Value::Null);
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Ok(Value::Null)
    );
    set_active_window(None);
    stop.send(()).unwrap();
    let _ = recorder.join();
}

/// A dedicated drag into Chrome with the real pointer outside its window takes the foreground route (XTEST), whose path
/// may leave the window: the drop's window is the managed top-level under the real pointer at the button-up, as on
/// every XTEST release, not the window the drag named (the whole-branch review of M4, P2: a drop into a second Chrome
/// window, confirmed by that window's activation request, was reported unconfirmed and refused the next acting
/// request). A drop that window never confirms is still unconfirmed.
#[test]
fn a_dedicated_foreground_drag_from_one_chrome_window_into_another_is_confirmed_by_the_window_under_its_release() {
    support::fresh_display();
    // from inside the source, at (0, 0) 400 by 300, to inside the destination at (700, 0)
    let path = json!([{"x": 100, "y": 200}, {"x": 800, "y": 200}]);
    let listed = ActiveWindowSupported::listed();
    for destination_confirms in [true, false] {
        let destination = Probe::open("Google-chrome", (700, 0, 400, 300));
        managed(destination.id);
        *DROP_ACTIVATES.lock().unwrap() = Some(destination.id);
        let (window, stop, recorder) = drag_source(OnRelease::Drops {
            activates: destination_confirms,
            cursors: &[],
        });
        managed(window);
        let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
        let app = app_of(&mut dedicated, window);
        // outside both windows: the foreground route
        pointer_to(600, 450);
        let dragged = dedicated.request("drag", json!({"window": {"id": window}, "path": path}));
        sleep(SETTLE);
        let notice = dedicated.exchange("list_windows", json!({}))["notice"].clone();
        let next = dedicated.request("click", json!({"x": 600, "y": 450}));
        set_active_window(None);
        *DROP_ACTIVATES.lock().unwrap() = None;
        stop.send(()).unwrap();
        let seen = recorder.join().unwrap();
        assert_eq!(
            &seen[..2],
            [
                Input::ButtonPress { button: 1, sent: false },
                Input::ButtonRelease { button: 1, sent: false },
            ],
            "the foreground route: pressed in the source, released to its grab"
        );
        if destination_confirms {
            assert_eq!(
                (dragged, notice, next),
                (Ok(Value::Null), Value::Null, Ok(Value::Null)),
                "the destination's activation confirms the drop"
            );
        } else {
            assert_eq!(
                (dragged, notice, next),
                (
                    Ok(Value::Null),
                    json!(unconfirmed_notice(&app)),
                    Err(unconfirmed_refusal(&app, "click"))
                ),
                "no activation: unconfirmed"
            );
        }
    }
    drop(listed);
}

/// The release at the accept, measurement only (`--drag-dnd-release-at-accept`): on the desktop route over a Chrome
/// window whose drop the engine can confirm, the drag is released once its source shows the accept cursor, not at the
/// floor 350 ms after the take. The cursors are told apart by their image: an accept a later no-drop withdrew, an
/// accept shown as the first status (a press inside the zone), and a window manager without `_NET_ACTIVE_WINDOW` all
/// leave the drag to the floor. The shipped engine keeps the floor on every drop (task 69's live counts: a release at a
/// stale accept that Chrome confirmed and the page never took; the design session's ruling, 2026-11-10).
#[test]
fn a_chrome_drop_keeps_its_floor_and_only_the_measurement_flag_releases_it_at_its_accept_cursor() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    const ACCEPTS: &[(u64, Shape)] = &[(3, Shape::NoDrop), (40, Shape::Accept)];
    const LEAVES: &[(u64, Shape)] = &[(3, Shape::NoDrop), (40, Shape::Accept), (70, Shape::NoDrop)];
    const INSIDE: &[(u64, Shape)] = &[(3, Shape::Accept), (70, Shape::NoDrop)];
    const AT_ACCEPT: &[&str] = &["--drag-dnd-release-at-accept"];
    for (case, cursors, supported, options, early) in [
        ("shipped: an accept", ACCEPTS, true, &[][..], false),
        ("an accept", ACCEPTS, true, AT_ACCEPT, true),
        ("an accept the path then left", LEAVES, true, AT_ACCEPT, false),
        (
            "a first status that accepts, then leaves",
            INSIDE,
            true,
            AT_ACCEPT,
            false,
        ),
        ("no window manager support", ACCEPTS, false, AT_ACCEPT, false),
    ] {
        let listed = supported.then(ActiveWindowSupported::listed);
        let (window, stop, recorder) = drag_source(OnRelease::Drops {
            activates: true,
            cursors,
        });
        managed(window);
        let mut engine = Engine::start_with(options);
        assert_eq!(engine.request("drag", json!({"path": path})), Ok(Value::Null), "{case}");
        sleep(SETTLE);
        assert_eq!(
            engine.exchange("list_windows", json!({}))["notice"],
            Value::Null,
            "{case}: confirmed"
        );
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let after_take = TAKE_TO_RELEASE.lock().unwrap().expect("the source took XdndSelection");
        if early {
            assert!(
                after_take < Duration::from_millis(250),
                "{case}: released {after_take:?} after the take"
            );
        } else {
            assert!(
                after_take >= Duration::from_millis(345) && after_take < Duration::from_millis(600),
                "{case}: released {after_take:?} after the take, at the floor"
            );
        }
        drop(listed);
    }
}

/// How long after the release the exit test's late drag and drop begins: well after the drag answered, inside the
/// watch's 300 ms.
const EXIT_LATE_TAKE: Duration = Duration::from_millis(200);

/// The exit's settle after the last key to a window it holds redirected (`settle::EXIT_SETTLE`).
const EXIT_SETTLE: Duration = Duration::from_millis(300);

/// An engine stopped straight after a watched drag's answer, with the after-release watch still armed: a drag and drop
/// that begins well after the drag answered is still cancelled. The drag's session is still open, kept focused while
/// its watch is armed (the design session's ruling on task 60); the watch runs out its lifetime, its Escape reaches the
/// source inside that session, the session's `FocusOut` follows, and the engine exits only once the exit's settle has
/// passed since that Escape, so the redirect it would drop cannot cut it (the re-review of T7's first fix: a safety
/// Escape cut at exit lets a late drop land).
#[test]
fn an_exit_inside_the_watch_s_lifetime_still_cancels_a_late_drag_and_drop_and_settles_after_its_escape() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(EXIT_LATE_TAKE));
    focus_nothing();
    let mut shared = Engine::start();
    *TAKE_TO_ESCAPE.lock().unwrap() = None;
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null),
        "no take by the release: a plain drag"
    );
    let answered = Instant::now();
    shared.signal(rustix::process::Signal::TERM);
    let (status, exited) = shared.exit_within(Duration::from_secs(5)).expect("the engine exits");
    assert_eq!(status.code(), Some(143), "an orderly exit");
    // the source reads on, so a late event would still be seen
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ],
        "the drag, then the watch's Escape"
    );
    let waited = TAKE_TO_ESCAPE
        .lock()
        .unwrap()
        .expect("the watch's Escape reached the source");
    assert!(
        waited < Duration::from_millis(50),
        "the Escape {waited:?} after the take"
    );
    let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
    assert_eq!(
        order.iter().map(|(what, _)| *what).collect::<Vec<_>>(),
        vec!["escape", "focus-out"],
        "the watch's Escape inside the drag's session, then its FocusOut, after the watch ran out"
    );
    // the source reads the Escape at most a poll after it arrived (it reads the FocusOut only after its own wait for the
    // late take, so that read's time says nothing)
    assert!(
        exited >= order[0].1 + EXIT_SETTLE - Duration::from_millis(20),
        "the exit settled after the Escape: {:?}",
        exited.saturating_duration_since(order[0].1)
    );
    assert!(
        exited - answered >= EXIT_LATE_TAKE,
        "the exit waited for the watch: {:?}",
        exited - answered
    );
    // the take, then the exit's settle after the Escape (300 ms), and no more: not the 1 s backstop
    assert!(
        exited - answered < EXIT_LATE_TAKE + Duration::from_millis(300 + 250),
        "{:?}",
        exited - answered
    );
}

/// An engine stopped straight after a Chromium source's plain drag answered runs the drag's late-take watch on past
/// 0.4.1's 300 ms, to 650 ms after the stop (ruling 893), inside the stop's 1 s backstop (the review of task 115, P4: the
/// exit cut the watch 300 ms after the release, so a take at +500 ms went uncancelled): the take 500 ms after the
/// release is cancelled, the exit's settle follows its Escape, and the exit is the orderly one, its `--stats` line
/// written, before the backstop.
#[test]
fn an_exit_straight_after_a_drag_s_answer_cancels_a_take_500_ms_after_the_release_inside_the_backstop() {
    support::fresh_display();
    let late = Duration::from_millis(500);
    assert!(
        late > Duration::from_millis(300) && late < WATCH,
        "past 0.4.1's watch, inside 0.4.2's"
    );
    let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
    let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(late));
    focus_nothing();
    let mut shared = Engine::start_with_stats(&[]);
    *TAKE_TO_ESCAPE.lock().unwrap() = None;
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null),
        "no take by the release: a plain drag"
    );
    let signalled = Instant::now();
    shared.signal(rustix::process::Signal::TERM);
    let (status, exited) = shared.exit_within(Duration::from_secs(5)).expect("the engine exits");
    assert_eq!(status.code(), Some(143));
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ],
        "the drag, then the watch's Escape"
    );
    let waited = TAKE_TO_ESCAPE
        .lock()
        .unwrap()
        .expect("the watch's Escape reached the source");
    assert!(
        waited < Duration::from_millis(50),
        "the Escape {waited:?} after the take"
    );
    let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
    assert_eq!(
        order.iter().map(|(what, _)| *what).collect::<Vec<_>>(),
        vec!["escape", "focus-out"],
        "the Escape inside the drag's session, then its FocusOut"
    );
    assert!(
        exited >= order[0].1 + EXIT_SETTLE - Duration::from_millis(20),
        "the exit settled after the Escape: {:?}",
        exited.saturating_duration_since(order[0].1)
    );
    assert!(
        exited - signalled < Duration::from_millis(990),
        "inside the 1 s backstop: {:?} after the stop",
        exited - signalled
    );
    let exit_line = shared
        .stats_where(|line| line["settle_final"] == json!(true))
        .expect("the orderly exit's --stats line");
    assert!(exit_line["exit_settle"]["waited_ms"].is_number(), "{exit_line}");
}

/// At an orderly exit after a stop signal the late-take watch ends 650 ms after the signal (the design session's ruling
/// 893), so a take it sees keeps the exit's whole 300 ms settle inside the 1 s backstop: stopped straight after a
/// plain drag's answer, a take 590 ms after the release, just inside that end, is cancelled and the exit waits 300 ms
/// after its Escape; one 680 ms after the release, past that end though inside the watch's own 700 ms, is not.
#[test]
fn an_orderly_exit_ends_the_watch_650_ms_after_the_stop_so_a_take_it_cancels_settles_its_whole_300_ms() {
    for (late, cancelled) in [(590, true), (680, false)] {
        support::fresh_display();
        let path = json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]);
        let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(Duration::from_millis(late)));
        focus_nothing();
        let mut shared = Engine::start();
        assert_eq!(
            shared.request("drag", json!({"window": {"id": window}, "path": path})),
            Ok(Value::Null)
        );
        let signalled = Instant::now();
        shared.signal(rustix::process::Signal::TERM);
        let (status, exited) = shared.exit_within(Duration::from_secs(5)).expect("the engine exits");
        assert_eq!(status.code(), Some(143));
        sleep(SETTLE);
        stop.send(()).unwrap();
        let inputs = recorder.join().unwrap();
        assert!(
            exited - signalled < Duration::from_millis(990),
            "+{late} ms: inside the backstop, {:?} after the stop",
            exited - signalled
        );
        let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
        if cancelled {
            assert!(
                inputs.contains(&Input::KeyPress { sent: true }),
                "+{late} ms: cancelled: {inputs:?}"
            );
            assert_eq!(order[0].0, "escape", "{order:?}");
            assert!(
                exited >= order[0].1 + EXIT_SETTLE - Duration::from_millis(3),
                "+{late} ms: the whole settle after the Escape: {:?}",
                exited.saturating_duration_since(order[0].1)
            );
        } else {
            assert!(
                !inputs.contains(&Input::KeyPress { sent: true }),
                "+{late} ms: past the exit's end for the watch: {inputs:?}"
            );
        }
    }
}

/// The after-release watch's lifetime after a release with no take (`dnd::LATE_TAKE_WATCH`, ruling 888.3; a drag's
/// hold ends at its release, so the settle after the hold's end comes sooner).
const WATCH: Duration = Duration::from_millis(700);

/// A watched drag's session stays focused until its late-take watch ends, with no request to end it (the design
/// session's ruling on task 60): a take well after the drag answered gets its Escape inside the session, and the
/// session's `FocusOut` follows only then, by the watch's end 700 ms after the release, whether a take came or not.
#[test]
fn a_watched_drag_s_focus_out_waits_for_its_watch_to_end_so_a_late_take_s_escape_comes_inside_the_session() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    for take in [Some(EXIT_LATE_TAKE), None] {
        let (window, stop, recorder) = drag_source(match take {
            Some(after) => OnRelease::TakesLateAfter(after),
            None => OnRelease::NeverTakes,
        });
        focus_nothing();
        let mut shared = Engine::start();
        assert_eq!(
            shared.request("drag", json!({"window": {"id": window}, "path": path})),
            Ok(Value::Null),
            "no take by the release: a plain drag"
        );
        let answered = Instant::now();
        // no request comes: the watch's end alone ends the session
        sleep(WATCH + Duration::from_millis(300));
        stop.send(()).unwrap();
        recorder.join().unwrap();
        let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
        let what: Vec<_> = order.iter().map(|(what, _)| *what).collect();
        match take {
            Some(_) => assert_eq!(
                what,
                ["escape", "focus-out"],
                "the Escape inside the session, then its FocusOut"
            ),
            None => assert_eq!(what, ["focus-out"], "a quiet watch: the FocusOut alone"),
        }
        let focus_out = order.last().expect("the drag's FocusOut").1 - answered;
        // the source reads the FocusOut after its own wait for the late take at most, so only the quiet watch's time
        // is read to the millisecond
        if take.is_none() {
            assert!(
                focus_out >= WATCH - Duration::from_millis(30),
                "held back until the watch's end: {focus_out:?} after the answer"
            );
        }
        assert!(
            focus_out < WATCH + Duration::from_millis(100),
            "no later than the watch's end: {focus_out:?} after the answer"
        );
        drop(shared);
    }
}

/// An acting request inside a watched drag's watch stops the watch and ends the drag's session before its own input:
/// the drag's `FocusOut` goes with that request, not at the watch's end.
#[test]
fn an_acting_request_inside_the_watch_ends_the_watched_drag_s_session_first() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    focus_nothing();
    let mut shared = Engine::start();
    shared
        .request("drag", json!({"window": {"id": window}, "path": path}))
        .unwrap();
    let answered = Instant::now();
    shared
        .request("click", json!({"window": {"id": window}, "x": 50, "y": 50}))
        .unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "the drag, then the click"
    );
    let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
    assert_eq!(
        order.iter().map(|(what, _)| *what).collect::<Vec<_>>(),
        ["focus-out", "focus-out"],
        "the drag's session, then the click's"
    );
    let drag_s = order[0].1 - answered;
    assert!(
        drag_s < WATCH / 2,
        "the drag's FocusOut with the click, not at the watch's end: {drag_s:?} after the drag's answer"
    );
}

/// The exit's first act is the release of what the engine holds (the design session's ruling, M4 T7b): a key held at
/// the server is up at once after the stop, before the watch's wait (the take comes `EXIT_LATE_TAKE` after the answer),
/// and the watch still runs out and cancels its late take.
#[test]
fn the_exit_releases_a_held_key_before_it_waits_out_the_late_take_watch() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::TakesLateAfter(EXIT_LATE_TAKE));
    focus_nothing();
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let shift = keycode_of(&conn, 0xffe1);
    let held = |conn: &RustConnection| {
        let keys = conn.query_keymap().unwrap().reply().unwrap().keys;
        keys[usize::from(shift / 8)] & (1 << (shift % 8)) != 0
    };
    let mut shared = Engine::start();
    *TAKE_TO_ESCAPE.lock().unwrap() = None;
    shared.request("key_down", json!({"key": "shift"})).unwrap();
    assert!(held(&conn), "Shift down at the server");
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    let answered = Instant::now();
    shared.signal(rustix::process::Signal::TERM);
    let mut up = None;
    while up.is_none() && answered.elapsed() < Duration::from_secs(3) {
        if !held(&conn) {
            up = Some(answered.elapsed());
        }
        sleep(Duration::from_millis(2));
    }
    let (status, exited) = shared.exit_within(Duration::from_secs(5)).expect("the engine exits");
    assert_eq!(status.code(), Some(143), "an orderly exit");
    sleep(SETTLE);
    stop.send(()).unwrap();
    recorder.join().unwrap();
    let up = up.expect("Shift released at the server");
    assert!(
        up < EXIT_LATE_TAKE / 2,
        "released at once, before the watch's wait: {up:?}"
    );
    assert!(
        TAKE_TO_ESCAPE.lock().unwrap().is_some(),
        "the watch still ran out and cancelled its late take"
    );
    let order = ESCAPES_AND_FOCUS_OUTS.lock().unwrap().clone();
    assert_eq!(
        order.iter().map(|(what, _)| *what).collect::<Vec<_>>(),
        vec!["escape", "focus-out"],
        "the watch's Escape after the release, inside the drag's session, then its FocusOut"
    );
    assert!(
        exited >= order[0].1 + EXIT_SETTLE - Duration::from_millis(20),
        "the exit settled after the Escape: {:?}",
        exited.saturating_duration_since(order[0].1)
    );
    assert!(exited - answered >= EXIT_LATE_TAKE, "{:?}", exited - answered);
}

/// The forced late take (`--dnd-defer-take`) with a key held at the server: the release of the held key runs and the
/// key is up at the server, a read runs, the first acting request (a click) answers the notice, not run, and the one
/// after it runs.
#[test]
fn a_late_drag_and_drop_lets_releases_and_reads_run_and_refuses_the_next_acting_request() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::Focuses);
    focus_nothing();
    let mut deferred = Engine::start_with(&["--dnd-defer-take"]);
    let app = app_of(&mut deferred, window);
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let shift = keycode_of(&conn, 0xffe1);
    let held = |conn: &RustConnection| {
        let keys = conn.query_keymap().unwrap().reply().unwrap().keys;
        keys[usize::from(shift / 8)] & (1 << (shift % 8)) != 0
    };
    deferred.request("key_down", json!({"key": "shift"})).unwrap();
    assert!(held(&conn), "Shift down at the server");
    assert_eq!(
        deferred.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    sleep(SETTLE);
    assert_eq!(
        deferred.request("key_up", json!({"key": "shift"})),
        Ok(Value::Null),
        "a release runs"
    );
    assert!(!held(&conn), "Shift up at the server");
    let read = deferred.exchange("list_windows", json!({}));
    assert_eq!(
        (read["ok"].clone(), read["notice"].clone()),
        (json!(true), json!(late_notice(&app))),
        "a read runs, carrying the notice"
    );
    assert_eq!(
        deferred.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Err(late_refusal(&app, "click"))
    );
    deferred
        .request("click", json!({"window": {"id": window}, "x": 50, "y": 50}))
        .unwrap();
    // the click answers as soon as its release and its FocusOut are sent: the recorder
    // reads on until the release has arrived
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
            Input::KeyRelease { sent: false },
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "the drop went ahead at the release, the Escape came after, Shift's release through XTEST (the source has the \
         focus since its drop), the refused click sent nothing, the next one ran"
    );
}

/// `preflight`, the request a caller sends before changing the desktop by another route (cua's wrapper launching an
/// application through the supervisor, after a `list_apps` read): it acts, so after a late take it answers the notice
/// and the one after it runs; after a failed watch it answers the watch-failure sentence. It sends nothing either way.
#[test]
fn preflight_answers_a_pending_late_drag_and_drop_or_watch_failure_as_an_acting_request_and_sends_nothing() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::Focuses);
    focus_nothing();
    let mut deferred = Engine::start_with(&["--dnd-defer-take"]);
    let app = app_of(&mut deferred, window);
    assert_eq!(
        deferred.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    sleep(SETTLE);
    assert!(
        deferred.request("list_apps", json!({})).is_ok(),
        "the launch's read runs"
    );
    assert_eq!(
        deferred.request("preflight", json!({})),
        Err(late_refusal(&app, "preflight"))
    );
    assert_eq!(
        deferred.request("preflight", json!({})),
        Ok(Value::Null),
        "reported once"
    );
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ],
        "the drag, the watch's Escape, and nothing from either preflight"
    );

    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    focus_nothing();
    let mut lost = Engine::start_with_fault(&[], "late-watch-disconnect");
    let app = app_of(&mut lost, window);
    assert_eq!(
        lost.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    sleep(SETTLE);
    let sentence = lost
        .request("preflight", json!({}))
        .expect_err("the failed watch is the answer");
    assert!(is_watch_failed_refusal(&sentence, &app, "preflight"), "{sentence}");
    assert_eq!(
        lost.request("preflight", json!({"x": 1})),
        Err("failed to parse command input: unknown field `x`, there are no fields".into()),
        "it takes no input"
    );
    stop.send(()).unwrap();
    assert_eq!(recorder.join().unwrap().len(), 2, "the drag's press and release alone");
}

/// The keycode of a keysym on the server's keyboard mapping.
fn keycode_of(conn: &RustConnection, keysym: u32) -> u8 {
    let setup = conn.setup();
    let (min, max) = (setup.min_keycode, setup.max_keycode);
    let map = conn.get_keyboard_mapping(min, max - min + 1).unwrap().reply().unwrap();
    let per = usize::from(map.keysyms_per_keycode);
    let at = map
        .keysyms
        .iter()
        .position(|&k| k == keysym)
        .expect("the keysym is mapped");
    min + (at / per) as u8
}

/// A watch that fails after the release (the live build's fault injection) never lets the next acting request run
/// as though nothing happened. Its connection killed by the server: a read runs, the click is refused with the
/// watch-failure sentence and sends nothing. Its thread panicked: the engine's release profile aborts on a panic, so
/// the engine ends and nothing more is sent. The panic comes when the watch hears of the release, off the request path,
/// so the drag's own answer, which goes as soon as its release is sent, may
/// or may not be out first; the next request is never answered.
#[test]
fn a_failed_after_release_watch_never_lets_the_next_acting_request_run() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    focus_nothing();
    let mut lost = Engine::start_with_fault(&[], "late-watch-disconnect");
    let app = app_of(&mut lost, window);
    assert_eq!(
        lost.request("drag", json!({"window": {"id": window}, "path": path})),
        Ok(Value::Null)
    );
    sleep(SETTLE);
    assert!(lost.request("list_windows", json!({})).is_ok(), "a read runs");
    let sentence = lost
        .request("click", json!({"window": {"id": window}, "x": 50, "y": 50}))
        .expect_err("the click is refused");
    assert!(is_watch_failed_refusal(&sentence, &app, "click"), "{sentence}");
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "the refused click sent nothing"
    );
    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    let mut panicked = Engine::start_with_fault(&[], "late-watch-panic");
    let dragged = panicked.try_request("drag", json!({"window": {"id": window}, "path": path}));
    assert!(
        matches!(dragged, None | Some(Ok(Value::Null))),
        "the drag answered as a drag, or the engine ended first: {dragged:?}"
    );
    assert_eq!(
        panicked.try_request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        None,
        "the engine ended instead of answering"
    );
    sleep(SETTLE);
    stop.send(()).unwrap();
    let seen = recorder.join().unwrap();
    assert!(
        !seen.iter().skip(2).any(|i| matches!(i, Input::ButtonPress { .. })),
        "nothing after the drag: {seen:?}"
    );
}

/// The X clients a process holds open, by their resource-id base, as the server reports them (X-Resource
/// `QueryClientIds`, by local process id): read from outside, so it finds a shipped binary's connections as they are.
fn clients_of(conn: &RustConnection, pid: u32) -> Vec<u32> {
    use x11rb::protocol::res::{ClientIdMask, ClientIdSpec, ConnectionExt as _};
    let all = ClientIdSpec {
        client: 0,
        mask: ClientIdMask::LOCAL_CLIENT_PID,
    };
    let ids = conn.res_query_client_ids(&[all]).unwrap().reply().unwrap().ids;
    ids.into_iter()
        .filter(|id| id.value == [pid])
        .map(|id| id.spec.client)
        .collect()
}

/// The sockets a process holds open (`/proc/<pid>/fd`): each descriptor with its link (`socket:[<inode>]`), the inode
/// telling a new socket from an old one whose number was reused.
fn sockets_of(pid: u32) -> Vec<(i32, String)> {
    std::fs::read_dir(format!("/proc/{pid}/fd"))
        .unwrap()
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let link = std::fs::read_link(entry.path()).ok()?.to_str()?.to_string();
            let fd = entry.file_name().to_str()?.parse().ok()?;
            link.starts_with("socket:").then_some((fd, link))
        })
        .collect()
}

/// A child process's connection lost from outside it: a duplicate of its descriptor taken with `pidfd_getfd` (allowed
/// to a parent) and the socket shut down both ways, so the process reads end of file, as when the server closes a
/// connection, and the server closes its client.
fn cut_connection(pid: u32, fd: i32) {
    use rustix::process::{Pid, PidfdFlags, PidfdGetfdFlags, pidfd_getfd, pidfd_open};
    let pid = Pid::from_raw(pid as i32).expect("a process id");
    let pidfd = pidfd_open(pid, PidfdFlags::empty()).expect("a pidfd for the engine");
    let socket = pidfd_getfd(&pidfd, fd, PidfdGetfdFlags::empty()).expect("the engine's socket, duplicated");
    rustix::net::shutdown(&socket, rustix::net::Shutdown::Both).expect("the socket shut down");
}

/// The rule that a failed after-release watch refuses the next acting request, proved on the binary under test with
/// nothing injected, so the release workflow proves it on each shipped asset: the watch's X connection is lost, and the
/// next acting request, a click and then a `preflight`, is refused with the watch-failure sentence and sends nothing,
/// while a read runs. The watch's connection is found from outside, as the one socket and the one X client a drag
/// adds to the engine; a first drag has already opened the drag's own pointer watch (`stray.rs`), which the engine
/// keeps between drags. The X client gone once the socket is cut shows the socket was that client's connection.
#[test]
fn a_watch_whose_x_connection_is_lost_refuses_the_next_acting_request_and_sends_nothing() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = drag_source(OnRelease::NeverTakes);
    focus_nothing();
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let mut engine = Engine::start();
    let app = app_of(&mut engine, window);
    let drag = |engine: &mut Engine| {
        let drag = engine.request("drag", json!({"window": {"id": window}, "path": path}));
        assert_eq!(drag, Ok(Value::Null), "a plain drag, its watch handed over");
    };
    drag(&mut engine);
    // the first drag's watch ended, its connection closed, so the server hands the next one no id of its
    sleep(WATCH + Duration::from_millis(100));
    for (command, input) in [
        ("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        ("preflight", json!({})),
    ] {
        let pid = engine.pid();
        let (sockets, clients) = (sockets_of(pid), clients_of(&conn, pid));
        drag(&mut engine);
        let added_sockets: Vec<(i32, String)> = sockets_of(pid)
            .into_iter()
            .filter(|s| !sockets.iter().any(|(_, link)| *link == s.1))
            .collect();
        let added_clients: Vec<u32> = clients_of(&conn, pid)
            .into_iter()
            .filter(|c| !clients.contains(c))
            .collect();
        let ([(fd, _)], [watch]) = (&added_sockets[..], &added_clients[..]) else {
            panic!("the drag opened one connection, its after-release watch's: {added_sockets:?} {added_clients:?}")
        };
        cut_connection(pid, *fd);
        sleep(SETTLE);
        assert!(
            !clients_of(&conn, pid).contains(watch),
            "the server closed the watch's client"
        );
        assert!(engine.request("list_windows", json!({})).is_ok(), "a read runs");
        let sentence = engine
            .request(command, input)
            .expect_err("the failed watch is the answer");
        assert!(
            is_watch_failed_refusal(&sentence, &app, command),
            "{command}: {sentence}"
        );
        assert_eq!(engine.request("preflight", json!({})), Ok(Value::Null), "reported once");
    }
    stop.send(()).unwrap();
    let drag = [
        Input::ButtonPress { button: 1, sent: true },
        Input::ButtonRelease { button: 1, sent: true },
    ];
    assert_eq!(
        recorder.join().unwrap(),
        drag.repeat(3),
        "the three drags alone: the refused click and the preflights sent nothing"
    );
}

/// An override-redirect window of the test's own over `rect`, as a notification or a menu covers part of a window.
fn override_redirect(conn: &RustConnection, (x, y, width, height): (i16, i16, u16, u16)) -> Window {
    let root = conn.setup().roots[0].root;
    let id = conn.generate_id().unwrap();
    let aux = CreateWindowAux::new().override_redirect(1);
    conn.create_window(0, id, root, x, y, width, height, 0, WindowClass::INPUT_OUTPUT, 0, &aux)
        .unwrap();
    conn.map_window(id).unwrap();
    conn.sync().unwrap();
    id
}

/// The window put in front as a window manager leaves its active window: the input focus, `_NET_ACTIVE_WINDOW`, and
/// the top of `_NET_CLIENT_LIST_STACKING`.
fn in_front(window: Window) {
    let (conn, screen) = x11rb::connect(None).expect("an X connection");
    let root = conn.setup().roots[screen].root;
    conn.set_input_focus(x11rb::protocol::xproto::InputFocus::PARENT, window, x11rb::CURRENT_TIME)
        .unwrap();
    let stacking = conn
        .intern_atom(false, b"_NET_CLIENT_LIST_STACKING")
        .unwrap()
        .reply()
        .unwrap()
        .atom;
    conn.change_property32(PropMode::REPLACE, root, stacking, AtomEnum::WINDOW, &[window])
        .unwrap();
    conn.sync().unwrap();
    set_active_window(Some(window));
}

/// The drop's signature already holds when the drag begins (Chrome active, focused and on top of the managed windows)
/// while an override-redirect window over a corner, away from the path, keeps it from counting as in front, so the
/// drag is watched: a take seen during the drag is cancelled in time (Escape, then the release) and said so; with the
/// Escape held past the release, the answer says the drop may have happened, though no part of the signature can show
/// a change (Acceptance 8; the design session's ruling of 2026-10-31).
#[test]
fn with_the_signature_already_held_the_answer_follows_the_order_of_the_take_and_the_release() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let corner = override_redirect(&conn, (360, 260, 40, 40));
    let in_time = || {
        let (window, stop, recorder) = drag_source(OnRelease::Focuses);
        in_front(window);
        // the corner above the source's window, which opened after it
        conn.configure_window(corner, &ConfigureWindowAux::new().stack_mode(StackMode::ABOVE))
            .unwrap();
        conn.sync().unwrap();
        (window, stop, recorder)
    };
    let (window, stop, recorder) = in_time();
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    let answer = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    set_active_window(None);
    assert_eq!(
        answer,
        Err(format!(
            "{app} began a drag and drop, which changes the desktop; it was cancelled before the drop, so nothing was \
             dropped. Use a dedicated desktop, or activate the window first"
        )),
        "the take came before the release: cancelled in time"
    );
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ],
        "Escape before the release"
    );
    drop(shared);
    let (window, stop, recorder) = in_time();
    let mut late = Engine::start_with(&["--dnd-cancel-after-release"]);
    let answer = late.request("drag", json!({"window": {"id": window}, "path": path}));
    set_active_window(None);
    assert_eq!(
        answer,
        Err(format!(
            "{app} began a drag and drop, which changes the desktop, and it could not be cancelled in time: the drop \
             may have happened and the desktop changed. Use a dedicated desktop, or activate the window first"
        )),
        "the Escape after the release: never that nothing was dropped"
    );
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
            Input::KeyPress { sent: true },
            Input::KeyRelease { sent: true },
        ]
    );
    conn.destroy_window(corner).unwrap();
    conn.sync().unwrap();
}

/// On the foreground route a request is refused for its own input before the window is activated, as `press_key` is:
/// a move with a bad chord, a scroll of no pixels and one with a bad chord, a drag of one point and one with a bad
/// chord, and characters the layout cannot type each answer their error and leave the window unfocused, nothing sent.
#[test]
fn a_foreground_request_refused_for_its_input_activates_nothing() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let chrome = Probe::open("Google-chrome", (400, 0, 320, 200));
    let xterm = Probe::open("XTerm", (0, 300, 320, 200));
    let _cover = Probe::open("Cover", (0, 0, 800, 220));
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    let cases = [
        (
            &firefox,
            "move",
            json!({"window": firefox.target(), "x": 40, "y": 40, "key": "nosuchkey"}),
        ),
        (
            &firefox,
            "scroll",
            json!({"window": firefox.target(), "x": 40, "y": 40, "direction": "down", "pixels": 0}),
        ),
        (
            &firefox,
            "scroll",
            json!({"window": firefox.target(), "x": 40, "y": 40, "direction": "down", "key": "nosuchkey"}),
        ),
        (
            &chrome,
            "drag",
            json!({"window": chrome.target(), "path": [{"x": 20, "y": 20}]}),
        ),
        (
            &chrome,
            "drag",
            json!({"window": chrome.target(), "path": [{"x": 20, "y": 20}, {"x": 60, "y": 60}], "key": "nosuchkey"}),
        ),
        (
            &xterm,
            "type_characters",
            json!({"window": xterm.target(), "text": "a\u{7}"}),
        ),
    ];
    for (probe, command, input) in cases {
        probe.unfocus();
        assert!(dedicated.request(command, input.clone()).is_err(), "{command} {input}");
        assert!(
            !probe.has_focus(),
            "{command} {input}: a refused request activates nothing"
        );
    }
    for probe in [&firefox, &chrome, &xterm] {
        assert_eq!(probe.inputs(), vec![], "nothing was sent");
    }
    // the same move well formed takes the foreground route
    firefox.unfocus();
    dedicated
        .request("move", json!({"window": firefox.target(), "x": 40, "y": 40}))
        .unwrap();
    assert!(firefox.has_focus(), "activated");
}

/// The real pointer put at a desktop point, through XTEST, as a person's mouse would leave it.
fn pointer_to(x: i16, y: i16) {
    use x11rb::protocol::xtest::ConnectionExt as _;
    let (conn, screen) = x11rb::connect(None).expect("an X connection");
    let root = conn.setup().roots[screen].root;
    conn.xtest_fake_input(x11rb::protocol::xproto::MOTION_NOTIFY_EVENT, 0, 0, root, x, y, 0)
        .unwrap();
    conn.sync().unwrap();
}

/// A window of the test's own, classed `Google-chrome`, that takes the pointer when a button is pressed in it, as
/// Chrome's capture does (an active pointer grab on its window, so a real pointer outside it crosses in with no button
/// held), and gives it back on the release. With `nudge`, it also moves the real pointer a pixel and back on the press,
/// as a person's mouse would in the press window. It takes no drag and drop, and records the input events it receives
/// until told to stop.
fn capturing_window(nudge: bool) -> (Window, mpsc::Sender<()>, std::thread::JoinHandle<Vec<Input>>) {
    use x11rb::protocol::xproto::{GrabMode, MOTION_NOTIFY_EVENT};
    use x11rb::protocol::xtest::ConnectionExt as _;
    let (ready, window) = mpsc::channel();
    let (stop, stopped) = mpsc::channel();
    let handle = std::thread::spawn(move || {
        let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
        probe.conn.sync().unwrap();
        ready.send(probe.id).unwrap();
        let mut seen = Vec::new();
        while stopped.try_recv() == Err(mpsc::TryRecvError::Empty) {
            while let Some(event) = probe.conn.poll_for_event().unwrap() {
                let sent = event.sent_event();
                match event {
                    Event::ButtonPress(e) => {
                        seen.push(Input::ButtonPress { button: e.detail, sent });
                        if let Some(cue) = PRESS_SEEN.lock().unwrap().take() {
                            let _ = cue.send(());
                        }
                        let mask = EventMask::BUTTON_RELEASE | EventMask::POINTER_MOTION;
                        let (none, now, mode) = (x11rb::NONE, x11rb::CURRENT_TIME, GrabMode::ASYNC);
                        probe
                            .conn
                            .grab_pointer(false, probe.id, mask, mode, mode, none, none, now)
                            .unwrap();
                        if nudge {
                            for dx in [1, -1] {
                                probe
                                    .conn
                                    .xtest_fake_input(MOTION_NOTIFY_EVENT, 1, 0, x11rb::NONE, dx, 0, 0)
                                    .unwrap();
                            }
                        }
                        probe.conn.flush().unwrap();
                    }
                    Event::ButtonRelease(e) => {
                        seen.push(Input::ButtonRelease { button: e.detail, sent });
                        probe.conn.ungrab_pointer(x11rb::CURRENT_TIME).unwrap();
                        probe.conn.flush().unwrap();
                    }
                    _ => {}
                }
            }
            sleep(Duration::from_millis(1));
        }
        seen
    });
    (window.recv().unwrap(), stop, handle)
}

/// The sentence a Chromium drag answers when a pointer event that is not the drag's reached its window in the press
/// window and no drag and drop began (`stray.rs`; the design session's ruling, 2026-11-01).
fn may_not_have_started(app: &str) -> String {
    format!(
        "{app} may not have started the drag, and the page may have taken the press as a click: the desktop pointer \
         was outside the window, or entered or moved in it during the press. Read the window to see what happened \
         before dragging again"
    )
}

/// A Chromium drag needs the real pointer in its window (task 20): its capture grab crosses in from a pointer outside
/// with no button, which resets Blink's press. In shared mode the drag is sent and answers that it may not have started,
/// in front (the hold's path) and not (the drag-and-drop guard's); with the pointer in the window, away from the path,
/// it succeeds; in dedicated mode a pointer outside takes the foreground route, which puts the pointer there (the
/// design session's rulings, 2026-11-01).
#[test]
fn a_chromium_drag_with_the_real_pointer_outside_its_window_answers_that_it_may_not_have_started() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    for front in [false, true] {
        let (window, stop, recorder) = capturing_window(false);
        if front {
            in_front(window);
        } else {
            focus_nothing();
        }
        let mut shared = Engine::start();
        let app = app_of(&mut shared, window);
        pointer_to(600, 400);
        let outside = shared.request("drag", json!({"window": {"id": window}, "path": path}));
        pointer_to(300, 250);
        let inside = shared.request("drag", json!({"window": {"id": window}, "path": path}));
        set_active_window(None);
        assert_eq!(outside, Err(may_not_have_started(&app)), "in front: {front}");
        assert_eq!(inside, Ok(Value::Null), "in front: {front}: the pointer in the window");
        sleep(SETTLE);
        stop.send(()).unwrap();
        assert_eq!(
            recorder.join().unwrap(),
            [
                Input::ButtonPress { button: 1, sent: true },
                Input::ButtonRelease { button: 1, sent: true },
            ]
            .repeat(2),
            "in front: {front}: both drags were sent on the background route"
        );
    }
    let (window, stop, recorder) = capturing_window(false);
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    pointer_to(600, 400);
    dedicated
        .request("drag", json!({"window": {"id": window}, "path": path}))
        .unwrap();
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "dedicated: the foreground route"
    );
}

/// Another client's pointer grab, held when the drag begins and released during it (as the drag's press arrives at the
/// window), crosses back into the window with no button held, in mode `Ungrab`, and resets Blink's press as any crossing
/// does (task 20 review): the drag answers that it may not have started, never success. Only a grab's end after the
/// release is the target's cleanup of its own capture.
#[test]
fn a_foreign_grab_released_during_the_drag_answers_that_the_drag_may_not_have_started() {
    support::fresh_display();
    use x11rb::protocol::xproto::GrabMode;
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = capturing_window(false);
    focus_nothing();
    pointer_to(300, 250);
    // the foreign client: a pointer grab on the root, held until the window has the press
    let (pressed, released) = mpsc::channel::<()>();
    let (grabbed, held) = mpsc::channel();
    let foreign = std::thread::spawn(move || {
        let (conn, screen) = x11rb::connect(None).expect("an X connection");
        let root = conn.setup().roots[screen].root;
        let (none, now, mode) = (x11rb::NONE, x11rb::CURRENT_TIME, GrabMode::ASYNC);
        let status = conn
            .grab_pointer(false, root, EventMask::BUTTON_PRESS, mode, mode, none, none, now)
            .unwrap()
            .reply()
            .unwrap()
            .status;
        grabbed.send(status).unwrap();
        let _ = released.recv_timeout(Duration::from_secs(10));
        conn.ungrab_pointer(x11rb::CURRENT_TIME).unwrap();
        conn.sync().unwrap();
    });
    assert_eq!(
        held.recv().unwrap(),
        x11rb::protocol::xproto::GrabStatus::SUCCESS,
        "the foreign grab is held"
    );
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    *PRESS_SEEN.lock().unwrap() = Some(pressed);
    let answer = shared.request("drag", json!({"window": {"id": window}, "path": path}));
    foreign.join().unwrap();
    assert_eq!(answer, Err(may_not_have_started(&app)));
    sleep(SETTLE);
    stop.send(()).unwrap();
    recorder.join().unwrap();
}

/// Told when a `capturing_window` receives a press (the foreign grab's cue to end).
static PRESS_SEEN: std::sync::Mutex<Option<mpsc::Sender<()>>> = std::sync::Mutex::new(None);

/// The real pointer moved in the press window (the window's client nudges it a pixel and back as the press arrives,
/// after the atomic press's grab): the watch sees the motion, no drag and drop began, and the drag answers that it may
/// not have started, never success.
#[test]
fn a_real_pointer_motion_in_the_press_window_answers_that_the_drag_may_not_have_started() {
    support::fresh_display();
    let path = json!([{"x": 20, "y": 20}, {"x": 200, "y": 120}]);
    let (window, stop, recorder) = capturing_window(true);
    focus_nothing();
    pointer_to(300, 250);
    let mut shared = Engine::start();
    let app = app_of(&mut shared, window);
    assert_eq!(
        shared.request("drag", json!({"window": {"id": window}, "path": path})),
        Err(may_not_have_started(&app))
    );
    sleep(SETTLE);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: true },
            Input::ButtonRelease { button: 1, sent: true },
        ]
    );
}

/// A window manager's stand-in, on its own connection (task 63): it takes `SubstructureRedirect` on the root, so a
/// client's restack of a top-level window comes to it as a `ConfigureRequest`. It carries out `slow`'s only `delay`
/// later (never, with None), as a window manager under load raises an activated window after the engine's own focus
/// request has already given it the focus, and every other request at once. The engine's activation request reaches
/// it too, and asks nothing more of it. `keeping` windows it keeps on top as a window manager keeps its ABOVE, dock and
/// notification layers: each is raised again after every restack it carries out. Dropped, it lets the redirect go.
struct SlowRaises {
    stop: mpsc::Sender<()>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl SlowRaises {
    fn start(slow: Window, delay: Option<Duration>) -> SlowRaises {
        SlowRaises::keeping(slow, delay, Vec::new())
    }

    fn keeping(slow: Window, delay: Option<Duration>, keep: Vec<Window>) -> SlowRaises {
        use x11rb::protocol::xproto::{ChangeWindowAttributesAux, ConfigureRequestEvent};
        let (stop, stopped) = mpsc::channel();
        let (ready, started) = mpsc::channel();
        let thread = std::thread::spawn(move || {
            let (conn, screen) = x11rb::connect(None).expect("an X connection");
            let root = conn.setup().roots[screen].root;
            conn.change_window_attributes(
                root,
                &ChangeWindowAttributesAux::new().event_mask(EventMask::SUBSTRUCTURE_REDIRECT),
            )
            .unwrap()
            .check()
            .expect("no window manager on the test's display");
            ready.send(()).unwrap();
            let carry_out = |e: &ConfigureRequestEvent| {
                let aux = ConfigureWindowAux::from_configure_request(e);
                let _ = conn.configure_window(e.window, &aux);
                for &w in &keep {
                    let _ = conn.configure_window(w, &ConfigureWindowAux::new().stack_mode(StackMode::ABOVE));
                }
                let _ = conn.flush();
            };
            let mut pending: Vec<(Instant, ConfigureRequestEvent)> = Vec::new();
            while stopped.try_recv() == Err(mpsc::TryRecvError::Empty) {
                while let Some(event) = conn.poll_for_event().unwrap() {
                    match event {
                        Event::ConfigureRequest(e) if e.window == slow => {
                            if let Some(delay) = delay {
                                pending.push((Instant::now() + delay, e));
                            }
                        }
                        Event::ConfigureRequest(e) => carry_out(&e),
                        Event::MapRequest(e) => {
                            let _ = conn.map_window(e.window);
                            let _ = conn.flush();
                        }
                        _ => {}
                    }
                }
                let now = Instant::now();
                for (_, e) in pending.iter().filter(|(due, _)| *due <= now) {
                    carry_out(e);
                }
                pending.retain(|(due, _)| *due > now);
                sleep(Duration::from_millis(1));
            }
        });
        started.recv().unwrap();
        SlowRaises {
            stop,
            thread: Some(thread),
        }
    }
}

impl Drop for SlowRaises {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

/// The foreground route's pointer input waits until its activated window is on top at the input's points, not only
/// until it holds the focus (task 63): with the window manager's raise 150 ms behind the engine's focus request, the
/// click, the wheel step and the drag each still land in the window and none reaches the window that covered it,
/// which received every one of them while the route waited for the focus alone.
#[test]
fn foreground_pointer_input_waits_for_the_window_manager_to_raise_its_window() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let cover = Probe::open("Cover", (0, 0, 400, 300));
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    let cases = [
        ("click", json!({"window": firefox.target(), "x": 100, "y": 100}), 1),
        (
            "scroll",
            json!({"window": firefox.target(), "x": 100, "y": 100, "direction": "down", "pixels": 100}),
            5,
        ),
        (
            "drag",
            json!({"window": firefox.target(), "path": [{"x": 60, "y": 60}, {"x": 160, "y": 120}]}),
            1,
        ),
    ];
    for (command, input, button) in cases {
        firefox.unfocus();
        cover.raise();
        assert!(cover.above(&firefox), "{command}: covered before the request");
        let raises = SlowRaises::start(firefox.id, Some(Duration::from_millis(150)));
        let started = Instant::now();
        dedicated.request(command, input).unwrap();
        let took = started.elapsed();
        drop(raises);
        assert_eq!(
            cover.inputs(),
            vec![],
            "{command}: nothing reached the window that covered it"
        );
        assert!(firefox.above(&cover), "{command}: raised");
        assert_eq!(
            firefox.inputs(),
            vec![
                Input::ButtonPress { button, sent: false },
                Input::ButtonRelease { button, sent: false }
            ],
            "{command}: its real button events, in the window"
        );
        assert!(
            took >= Duration::from_millis(150),
            "{command}: it waited for the raise ({took:?})"
        );
    }
}

/// A window the window manager never raises over the point is refused at the wait's bound, with nothing sent: no event
/// reaches the window or the window covering it.
#[test]
fn foreground_pointer_input_is_refused_with_nothing_sent_when_its_window_is_not_on_top_at_its_points() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let cover = Probe::open("Cover", (0, 0, 400, 300));
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    firefox.unfocus();
    cover.raise();
    let raises = SlowRaises::start(firefox.id, None);
    let started = Instant::now();
    let refused = dedicated.request("click", json!({"window": firefox.target(), "x": 100, "y": 100}));
    let took = started.elapsed();
    drop(raises);
    let refusal = refused.expect_err("never raised: refused");
    assert!(
        refusal.starts_with(&format!("window {} was still covered at the input's point", firefox.id))
            && refusal.ends_with("; nothing was sent, so it is safe to retry"),
        "{refusal}"
    );
    assert!(took >= Duration::from_millis(1000), "refused at the bound ({took:?})");
    assert_eq!(firefox.inputs(), vec![], "nothing reached the window");
    assert_eq!(cover.inputs(), vec![], "nor the window covering it");
}

/// Only the points inside the window wait for its raise; the rest go as before the wait (the design session's ruling
/// on task 63, 2026-11-06): a dedicated-mode drag from the covered window into another window beside it is sent, its
/// press in the window (which holds the implicit grab to the release), and a move to a point beyond the window too.
#[test]
fn a_foreground_drag_from_its_window_into_another_window_is_sent_not_refused() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let other = Probe::open("Other", (330, 0, 300, 200));
    let cover = Probe::open("Cover", (0, 0, 320, 200));
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    firefox.unfocus();
    cover.raise();
    dedicated
        .request(
            "drag",
            json!({"window": firefox.target(), "path": [{"x": 60, "y": 60}, {"x": 400, "y": 60}]}),
        )
        .expect("a drag into another window is sent");
    assert_eq!(
        firefox.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false }
        ],
        "pressed in the window, released to its grab"
    );
    assert_eq!(cover.inputs(), vec![], "nothing reached the window that covered it");
    firefox.unfocus();
    cover.raise();
    dedicated
        .request("move", json!({"window": firefox.target(), "x": 400, "y": 60}))
        .expect("a move beyond the window is sent");
    assert_eq!(other.inputs(), vec![], "a move presses nothing");
}

/// `activate_window` answers once the window manager has raised the window over its visible area, so pointer input
/// pipelined on its answer (a windowless click at once, no observation between) lands in it and not in the window that
/// covered it, which on a shared desktop is the person's; a window never raised answers an error at the bound, with
/// nothing else sent (the design session's ruling on task 63, 2026-11-06).
#[test]
fn activate_window_answers_once_its_window_is_on_top_so_a_pipelined_click_lands_in_it() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let cover = Probe::open("Cover", (0, 0, 400, 300));
    for mode in ["shared", "dedicated"] {
        let mut engine = Engine::start_with(&["--desktop", mode]);
        firefox.unfocus();
        cover.raise();
        let raises = SlowRaises::start(firefox.id, Some(Duration::from_millis(150)));
        let started = Instant::now();
        engine
            .request("activate_window", json!({"window": firefox.target()}))
            .unwrap();
        let took = started.elapsed();
        engine.request("click", json!({"x": 100, "y": 100})).unwrap();
        drop(raises);
        assert_eq!(
            cover.inputs(),
            vec![],
            "{mode}: nothing reached the window that covered it"
        );
        assert_eq!(
            firefox.inputs(),
            vec![
                Input::ButtonPress { button: 1, sent: false },
                Input::ButtonRelease { button: 1, sent: false }
            ],
            "{mode}: the pipelined click, in the activated window"
        );
        assert!(
            took >= Duration::from_millis(150),
            "{mode}: it waited for the raise ({took:?})"
        );

        firefox.unfocus();
        cover.raise();
        let raises = SlowRaises::start(firefox.id, None);
        let started = Instant::now();
        let refused = engine.request("activate_window", json!({"window": firefox.target()}));
        let took = started.elapsed();
        drop(raises);
        assert_eq!(
            refused,
            Err(format!(
                "the activation of window {} was requested, but a normal window still covered it after 1000 ms; \
                 nothing else was sent",
                firefox.id
            )),
            "{mode}"
        );
        assert!(took >= Duration::from_millis(1000), "{mode}: at the bound ({took:?})");
        assert_eq!(firefox.inputs(), vec![], "{mode}: nothing else was sent");
        assert_eq!(cover.inputs(), vec![], "{mode}");
    }
}

/// A point under the window's own popup (an override-redirect window of its own X client, as a menu it opened) is the
/// application's: the foreground click goes to it at once, as it did before the wait, and is not refused.
#[test]
fn a_foreground_click_into_the_window_s_own_popup_is_not_held_back() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let menu = override_redirect(&firefox.conn, (80, 80, 60, 60));
    let mut dedicated = Engine::start_with(&["--desktop", "dedicated"]);
    firefox.unfocus();
    let started = Instant::now();
    dedicated
        .request("click", json!({"window": firefox.target(), "x": 100, "y": 100}))
        .expect("its own popup's point is the application's");
    assert!(started.elapsed() < Duration::from_millis(500), "not held to the bound");
    assert!(firefox.has_focus(), "the foreground route: its own popup over it");
    let _ = firefox.conn.destroy_window(menu);
    let _ = firefox.conn.flush();
}

/// The window's `_NET_WM_STATE` or `_NET_WM_WINDOW_TYPE` set to these atoms, as its client would set them.
fn set_atoms(probe: &Probe, property: &str, values: &[&str]) {
    let atom = |name: &str| {
        probe
            .conn
            .intern_atom(false, name.as_bytes())
            .unwrap()
            .reply()
            .unwrap()
            .atom
    };
    let values: Vec<u32> = values.iter().map(|v| atom(v)).collect();
    probe
        .conn
        .change_property32(PropMode::REPLACE, probe.id, atom(property), AtomEnum::ATOM, &values)
        .unwrap();
    probe.conn.sync().unwrap();
}

/// `activate_window` waits only for windows of the window manager's normal layer (the design session's ruling on task
/// 63, 2026-11-06): with an ABOVE window and a dock strip kept over part of the window, it answers once the normal
/// window covering it is lowered, in both modes. Its success says nothing of what they cover: a click at a point under
/// the strip is decided by the click's own rules, refused in shared mode (Gecko takes no click while the real pointer is
/// not in its window, and here it is on the strip, T19) and in dedicated mode held to the foreground route's bound and
/// refused, never sent to the strip or the window.
#[test]
fn activation_waits_for_no_window_kept_above_the_normal_layer_and_a_click_under_one_is_not_sent() {
    support::fresh_display();
    let firefox = Probe::open("firefox", (0, 0, 320, 200));
    let cover = Probe::open("Cover", (0, 0, 400, 300));
    let above = Probe::open("Above", (250, 40, 120, 60));
    set_atoms(&above, "_NET_WM_STATE", &["_NET_WM_STATE_ABOVE"]);
    let dock = Probe::open("Dock", (0, 170, 640, 40));
    set_atoms(&dock, "_NET_WM_WINDOW_TYPE", &["_NET_WM_WINDOW_TYPE_DOCK"]);
    for mode in ["shared", "dedicated"] {
        let mut engine = Engine::start_with(&["--desktop", mode]);
        let refusal = format!("{}{SENTENCE}", app_of(&mut engine, firefox.id));
        firefox.unfocus();
        cover.raise();
        above.raise();
        dock.raise();
        let raises = SlowRaises::keeping(firefox.id, Some(Duration::from_millis(50)), vec![above.id, dock.id]);
        let started = Instant::now();
        engine
            .request("activate_window", json!({"window": firefox.target()}))
            .expect("the ABOVE window and the dock neither hold nor fail the activation");
        let took = started.elapsed();
        assert!(
            took < Duration::from_millis(500),
            "{mode}: answered at the raise ({took:?})"
        );
        assert!(firefox.above(&cover), "{mode}: raised over the normal window");
        assert!(
            dock.above(&firefox) && above.above(&firefox),
            "{mode}: the layers kept above it"
        );
        // the real pointer on the strip, at the click's point
        pointer_to(100, 185);
        let clicked = engine.request("click", json!({"window": firefox.target(), "x": 100, "y": 185}));
        drop(raises);
        match mode {
            "shared" => assert_eq!(clicked, Err(refusal), "shared: the pointer on the strip, so refused"),
            _ => assert!(
                clicked.as_ref().is_err_and(
                    |e| e.starts_with(&format!("window {} was still covered at the input's point", firefox.id))
                ),
                "dedicated: held to the bound and refused: {clicked:?}"
            ),
        }
        assert_eq!(dock.inputs(), vec![], "{mode}: nothing sent to the strip");
        assert_eq!(firefox.inputs(), vec![], "{mode}: nor to the window under it");
        assert_eq!(cover.inputs(), vec![], "{mode}");
    }
}

/// Each motion a listener received: its root position and server time.
type Motions = Vec<(i16, i16, u32)>;

/// The motions a window of the test's own receives (core `MotionNotify`: root position and server time) until told to
/// stop: an override-redirect window over `rect`, selecting pointer motion only.
fn motion_listener(rect: (i16, i16, u16, u16)) -> (mpsc::Sender<()>, std::thread::JoinHandle<Motions>) {
    let (conn, _) = x11rb::connect(None).expect("an X connection");
    let window = override_redirect(&conn, rect);
    conn.change_window_attributes(
        window,
        &x11rb::protocol::xproto::ChangeWindowAttributesAux::new().event_mask(EventMask::POINTER_MOTION),
    )
    .unwrap();
    conn.sync().unwrap();
    let (stop, stopped) = mpsc::channel::<()>();
    let listening = std::thread::spawn(move || {
        let mut motions = Vec::new();
        loop {
            let done = stopped.try_recv().is_ok();
            conn.sync().unwrap();
            while let Some(event) = conn.poll_for_event().unwrap() {
                if let Event::MotionNotify(e) = event {
                    motions.push((e.root_x, e.root_y, e.time));
                }
            }
            if done {
                let _ = conn.destroy_window(window);
                let _ = conn.flush();
                return motions;
            }
            sleep(Duration::from_millis(2));
        }
    });
    (stop, listening)
}

/// A desktop `move` visits the pinned build's points, its leading motion at the pointer's own position included (the
/// server delivers a motion there, task 64's listener), with the vendor's 8 ms between two positions but none after
/// that leading motion, which moves nothing (M4's T9): a one-step move answers at once, as the newest build's does.
/// Read from the motions' server times, which the engine's own timing cannot blur.
#[test]
fn a_desktop_move_pauses_between_two_positions_and_not_after_the_pointer_s_own() {
    support::fresh_display();
    let mut engine = Engine::start();
    engine.request("move", json!({"x": 10, "y": 10})).unwrap();
    let (stop, listening) = motion_listener((0, 0, 400, 300));
    engine.request("move", json!({"x": 330, "y": 250})).unwrap();
    engine.request("move", json!({"x": 340, "y": 250})).unwrap();
    stop.send(()).unwrap();
    let motions = listening.join().unwrap();
    let points: Vec<(i16, i16)> = motions.iter().map(|&(x, y, _)| (x, y)).collect();
    // (10, 10) → (330, 250): 400 px, ten steps of (32, 24), the start included; then (330, 250) → (340, 250), one step
    // (behaviour §10.2)
    let mut expected: Vec<(i16, i16)> = (0..=10).map(|i| (10 + 32 * i, 10 + 24 * i)).collect();
    expected.extend([(330, 250), (340, 250)]);
    assert_eq!(points, expected, "the pinned build's points, in order");
    let gap = |i: usize| motions[i].2.wrapping_sub(motions[i - 1].2);
    assert!(
        gap(1) < 8,
        "no pause after the long path's leading motion ({} ms)",
        gap(1)
    );
    for i in 2..=10 {
        assert!(
            gap(i) >= 7,
            "the vendor's 8 ms between two positions (step {i}: {} ms)",
            gap(i)
        );
    }
    assert!(gap(12) < 8, "a one-step move pauses nowhere ({} ms)", gap(12));
}

/// What a held-move listener received: a motion, the press or the release, at its root position and server time.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Held {
    Motion(i16, i16, u32),
    Press(u32),
    Release(u32),
}

/// A top-level window of the test's own with this `WM_CLASS`, over `rect`, recording the pointer motions and button 1's
/// press and release it receives until told to stop: what a `drag_handle` over a family's window sends it.
fn held_listener(class: &str, rect: (i16, i16, u16, u16)) -> (mpsc::Sender<()>, std::thread::JoinHandle<Vec<Held>>) {
    let probe = Probe::open(class, rect);
    probe
        .conn
        .change_window_attributes(
            probe.id,
            &x11rb::protocol::xproto::ChangeWindowAttributesAux::new()
                .event_mask(EventMask::POINTER_MOTION | EventMask::BUTTON_PRESS | EventMask::BUTTON_RELEASE),
        )
        .unwrap();
    probe.conn.sync().unwrap();
    managed(probe.id);
    let (stop, stopped) = mpsc::channel::<()>();
    let listening = std::thread::spawn(move || {
        let mut seen = Vec::new();
        loop {
            let done = stopped.try_recv().is_ok();
            probe.conn.sync().unwrap();
            while let Some(event) = probe.conn.poll_for_event().unwrap() {
                match event {
                    Event::MotionNotify(e) => seen.push(Held::Motion(e.root_x, e.root_y, e.time)),
                    Event::ButtonPress(e) if e.detail == 1 => seen.push(Held::Press(e.time)),
                    Event::ButtonRelease(e) if e.detail == 1 => seen.push(Held::Release(e.time)),
                    _ => {}
                }
            }
            if done {
                return seen;
            }
            sleep(Duration::from_millis(2));
        }
    });
    (stop, listening)
}

/// M4's T11: a browser's held move rests at its end and visits it again (Firefox and Chromium merged held points under
/// a millisecond apart into two or three events and lost the stroke's corners), and the handle's end rests and visits
/// the pointer's place once more before its release (a drop target accepts only a position after it has answered an
/// earlier one, and a cold window's drag can start after the last move). A family that does not rest (xterm) gets
/// neither. Read from the events' server times.
#[test]
fn a_browser_s_drag_handle_rests_at_each_held_move_s_end_and_before_its_release() {
    support::fresh_display();
    for (class, rests) in [("firefox", true), ("Google-chrome", true), ("XTerm", false)] {
        let mut engine = Engine::start();
        engine.request("move", json!({"x": 20, "y": 20})).unwrap();
        let (stop, listening) = held_listener(class, (100, 100, 400, 300));
        sleep(Duration::from_millis(100));
        engine
            .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
            .unwrap();
        engine
            .request("drag_handle", json!({"action": "move_to", "x": 330, "y": 250}))
            .unwrap();
        engine.request("drag_handle", json!({"action": "end"})).unwrap();
        sleep(Duration::from_millis(100));
        stop.send(()).unwrap();
        let seen = listening.join().unwrap();
        let pressed = seen.iter().position(|h| matches!(h, Held::Press(_))).expect("a press");
        let Some(&Held::Release(released)) = seen.last() else {
            panic!("{class}: the release comes last: {seen:?}")
        };
        let held: Vec<(i16, i16, u32)> = seen[pressed..]
            .iter()
            .filter_map(|h| match *h {
                Held::Motion(x, y, t) => Some((x, y, t)),
                _ => None,
            })
            .collect();
        let at_end: Vec<u32> = held.iter().filter(|m| (m.0, m.1) == (330, 250)).map(|m| m.2).collect();
        if rests {
            // the move's end, its second visit after the rest, and the end's visit before the release
            assert_eq!(at_end.len(), 3, "{class}: {held:?}");
            assert!(
                at_end[1] - at_end[0] >= 18,
                "{class}: the rest at the move's end: {at_end:?}"
            );
            assert!(
                at_end[2] - at_end[1] >= 18,
                "{class}: the rest before the release: {at_end:?}"
            );
            assert!(
                released >= at_end[2],
                "{class}: the release after it: {released} {at_end:?}"
            );
        } else {
            assert_eq!(at_end.len(), 1, "{class}: the end once, no rest: {held:?}");
        }
    }
}

/// An X server of the test's own with two screens, each its own root (`Xvfb -screen 0 … -screen 1 …`), on a display it
/// picks itself (`-displayfd`); killed on drop. `CUA_LIVE_TWO_SCREENS` names a running two-screen display to use in
/// its place: Xvfb puts both screens at one origin, so a motion on one screen's root moves the pointer within the
/// screen it is on, where an Xorg whose layout puts the screens side by side carries it across (`tests/two-screens.sh`
/// runs the two-screen tests on such a server).
struct TwoScreens {
    server: Option<std::process::Child>,
    display: String,
}

impl TwoScreens {
    fn start() -> TwoScreens {
        use std::io::BufRead;
        if let Ok(display) = std::env::var("CUA_LIVE_TWO_SCREENS") {
            return TwoScreens { server: None, display };
        }
        let mut server = std::process::Command::new("Xvfb")
            .args([
                "-displayfd",
                "1",
                "-nolisten",
                "tcp",
                "-screen",
                "0",
                "640x480x24",
                "-screen",
                "1",
                "640x480x24",
            ])
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .spawn()
            .expect("Xvfb starts");
        let mut number = String::new();
        std::io::BufReader::new(server.stdout.take().unwrap())
            .read_line(&mut number)
            .expect("Xvfb names its display");
        TwoScreens {
            server: Some(server),
            display: format!(":{}", number.trim()),
        }
    }
}

impl Drop for TwoScreens {
    fn drop(&mut self) {
        // terminated, not killed, so it removes its socket and lock: a display left named by them refuses the next
        // server that would take it
        if let Some(server) = self.server.as_mut() {
            if let Some(pid) = rustix::process::Pid::from_raw(server.id() as i32) {
                let _ = rustix::process::kill_process(pid, rustix::process::Signal::TERM);
            }
            let _ = server.wait();
        }
    }
}

/// What a window grabbing the pointer was told after a `drag_handle`'s end: a motion or button 1's release, with the
/// root it was reported on and the position on that root.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Reported {
    Motion { root: Window, x: i16, y: i16 },
    Release { root: Window, x: i16, y: i16 },
}

/// The motions and button 1's releases queued for a connection, once the server has handled everything before.
fn reported(conn: &RustConnection) -> Vec<Reported> {
    conn.sync().unwrap();
    let mut seen = Vec::new();
    while let Some(event) = conn.poll_for_event().unwrap() {
        match event {
            Event::MotionNotify(e) => seen.push(Reported::Motion {
                root: e.root,
                x: e.root_x,
                y: e.root_y,
            }),
            Event::ButtonRelease(e) if e.detail == 1 => seen.push(Reported::Release {
                root: e.root,
                x: e.root_x,
                y: e.root_y,
            }),
            _ => {}
        }
    }
    seen
}

/// How a `drag_handle` ends: its `end`, or the engine's exit with the handle held (`Engine::shutdown`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HandleEnd {
    End,
    Exit,
}

/// A `drag_handle` that ends while the pointer is on another screen of the display, with button 1 held, releases the
/// button where the pointer is and sends no motion first: the end's visit of the pointer's place (a browser's held
/// rest, M4's T11) would carry that screen's coordinates onto the engine's own root, moving the held pointer back
/// there and releasing it over whatever window is under that point (review of T11, finding 2).
#[test]
fn a_drag_handle_ended_with_the_pointer_on_another_screen_releases_there_and_moves_nothing() {
    handle_ended_on_another_screen(HandleEnd::End);
}

/// The engine's exit ends a held `drag_handle` as its `end` does, the pointer on another screen included.
#[test]
fn an_exit_with_a_drag_handle_held_and_the_pointer_on_another_screen_releases_there_and_moves_nothing() {
    handle_ended_on_another_screen(HandleEnd::Exit);
}

/// A `drag_handle` over Gecko's window (which rests at a held move's end and before the release) on screen 0 of a
/// two-screen display, the pointer then put on screen 1 with button 1 still held, and the handle ended: the window
/// took the implicit grab at the press, so it is told of every motion and of the release wherever the pointer is.
fn handle_ended_on_another_screen(ending: HandleEnd) {
    let display = TwoScreens::start();
    let (conn, _) = x11rb::connect(Some(&display.display)).expect("the two-screen display");
    let (root, other) = (conn.setup().roots[0].root, conn.setup().roots[1].root);
    let window = conn.generate_id().unwrap();
    let aux = CreateWindowAux::new()
        .event_mask(EventMask::POINTER_MOTION | EventMask::BUTTON_PRESS | EventMask::BUTTON_RELEASE);
    conn.create_window(
        0,
        window,
        root,
        100,
        100,
        400,
        300,
        0,
        WindowClass::INPUT_OUTPUT,
        0,
        &aux,
    )
    .unwrap();
    conn.change_property8(
        PropMode::REPLACE,
        window,
        AtomEnum::WM_CLASS,
        AtomEnum::STRING,
        b"probe\0firefox\0",
    )
    .unwrap();
    let state = conn.intern_atom(false, b"WM_STATE").unwrap().reply().unwrap().atom;
    conn.change_property32(PropMode::REPLACE, window, state, state, &[1, x11rb::NONE])
        .unwrap();
    conn.map_window(window).unwrap();
    conn.sync().unwrap();
    let button1 = x11rb::protocol::xproto::KeyButMask::BUTTON1;
    conn.warp_pointer(x11rb::NONE, root, 0, 0, 0, 0, 20, 20).unwrap();
    let mut engine = Engine::start_on_display(&display.display);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 330, "y": 250}))
        .unwrap();
    // the pointer goes to the other screen, button 1 still held
    conn.warp_pointer(x11rb::NONE, other, 0, 0, 0, 0, 200, 120).unwrap();
    let pointer = conn.query_pointer(root).unwrap().reply().unwrap();
    assert!(
        !pointer.same_screen && pointer.root == other && (pointer.root_x, pointer.root_y) == (200, 120),
        "the pointer is on the other screen: {pointer:?}"
    );
    assert!(pointer.mask.contains(button1), "button 1 is held");
    reported(&conn);
    match ending {
        // the person carried the pointer away from the last move, so the end says where it was released (T17)
        HandleEnd::End => {
            assert_eq!(
                engine.request("drag_handle", json!({"action": "end"})),
                Err(pointer_moved("firefox", None, (330, 250)))
            );
        }
        HandleEnd::Exit => {
            engine.close_stdin();
            engine.exit_within(Duration::from_secs(10)).expect("the engine exits");
        }
    }
    assert_eq!(
        reported(&conn),
        vec![Reported::Release {
            root: other,
            x: 200,
            y: 120
        }],
        "{ending:?}: the release where the pointer is, no motion before it"
    );
    let pointer = conn.query_pointer(root).unwrap().reply().unwrap();
    assert!(
        pointer.root == other && (pointer.root_x, pointer.root_y) == (200, 120) && !pointer.mask.contains(button1),
        "{ending:?}: released on the other screen: {pointer:?}"
    );
}

// ---------------------------------------------------------------------------------------------------------------
// T17 (#250): `drag_handle`'s lifecycle (handle.rs; the design session's ruling, 2026-11-10)

/// The refusal of desktop pointer input while a handle is held (handle.rs `handle_held`), at the shipped idle bound.
const HANDLE_HELD: &str = "a drag handle is held; end it before sending desktop pointer input (a handle that gets no \
     request for 30 s is released where it is)";

/// The refusal of a handle's start while another client holds the pointer (handle.rs `POINTER_HELD_ELSEWHERE`).
const POINTER_HELD_ELSEWHERE: &str = "another application holds the pointer (an open menu, or a drag in progress); \
     nothing was pressed. Close it or wait, then start the handle again";

/// The end of a handle whose hold another client's grab cut (stray.rs `hold_cut`).
fn hold_cut(app: &str) -> String {
    format!(
        "{app} may not have received your drag: another application took the pointer while the handle was held. Read \
         the window to see what happened before dragging again"
    )
}

/// The end of a handle whose pointer the person moved from where the last request put it (handle.rs `pointer_moved`).
fn pointer_moved(app: &str, at: Option<(i16, i16)>, asked: (i16, i16)) -> String {
    let at = at.map_or_else(|| "on another screen".to_string(), |(x, y)| format!("at ({x}, {y})"));
    format!(
        "{app} may not have received your drag where you asked: the desktop pointer was moved while the handle was \
         held, so it was released {at} instead of at ({}, {}). Read the window to see what happened before dragging \
         again",
        asked.0, asked.1
    )
}

/// Another client's active pointer grab on the root, as an open menu or a person's drag holds one, taken now and held
/// until `release`.
struct ForeignGrab {
    release: mpsc::Sender<()>,
    thread: std::thread::JoinHandle<()>,
}

impl ForeignGrab {
    fn take() -> (ForeignGrab, x11rb::protocol::xproto::GrabStatus) {
        use x11rb::protocol::xproto::GrabMode;
        let (release, released) = mpsc::channel::<()>();
        let (grabbed, held) = mpsc::channel();
        let thread = std::thread::spawn(move || {
            let (conn, screen) = x11rb::connect(None).expect("an X connection");
            let root = conn.setup().roots[screen].root;
            let (none, now, mode) = (x11rb::NONE, x11rb::CURRENT_TIME, GrabMode::ASYNC);
            let status = conn
                .grab_pointer(false, root, EventMask::BUTTON_PRESS, mode, mode, none, none, now)
                .unwrap()
                .reply()
                .unwrap()
                .status;
            grabbed.send(status).unwrap();
            let _ = released.recv_timeout(Duration::from_secs(10));
            conn.ungrab_pointer(x11rb::CURRENT_TIME).unwrap();
            conn.sync().unwrap();
        });
        let status = held.recv().unwrap();
        (ForeignGrab { release, thread }, status)
    }

    fn release(self) {
        self.release.send(()).unwrap();
        self.thread.join().unwrap();
    }
}

/// Whether the server holds button 1 down.
fn button1_down() -> bool {
    let (conn, screen) = x11rb::connect(None).expect("an X connection");
    let root = conn.setup().roots[screen].root;
    let pointer = conn.query_pointer(root).unwrap().reply().unwrap();
    pointer.mask.contains(x11rb::protocol::xproto::KeyButMask::BUTTON1)
}

/// A probe window of `class`, managed, at the screen's top left, that selects no button events: no client takes the
/// implicit grab of a press in it, so another client's grab can be taken during a handle's hold, as an application that
/// takes the pointer mid-drag does.
fn ungrabbed_window(class: &str) -> Probe {
    let probe = Probe::open(class, (0, 0, 400, 300));
    probe
        .conn
        .change_window_attributes(
            probe.id,
            &x11rb::protocol::xproto::ChangeWindowAttributesAux::new().event_mask(EventMask::STRUCTURE_NOTIFY),
        )
        .unwrap();
    probe.conn.sync().unwrap();
    managed(probe.id);
    probe
}

/// A handle started while another client's grab holds the pointer would press into that grab: the page never sees the
/// press, and the vendor and cua answered ok (task 73's probe, 60 of 60 each). The pre-press try sees the grab, and
/// `start` is refused with nothing pressed, in either device mode; with the grab gone, a handle starts and ends.
#[test]
fn a_drag_handle_started_while_another_client_holds_the_pointer_is_refused_with_nothing_pressed() {
    support::fresh_display();
    for args in [&[][..], &["--desktop", "dedicated"][..]] {
        let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
        managed(probe.id);
        let mut engine = Engine::start_with(args);
        let (grab, status) = ForeignGrab::take();
        assert_eq!(
            status,
            x11rb::protocol::xproto::GrabStatus::SUCCESS,
            "the foreign grab is held"
        );
        assert_eq!(
            engine.request("drag_handle", json!({"action": "start", "x": 150, "y": 150})),
            Err(POINTER_HELD_ELSEWHERE.to_string()),
            "{args:?}"
        );
        assert!(!button1_down(), "{args:?}: nothing pressed");
        grab.release();
        assert_eq!(probe.inputs(), vec![], "{args:?}: nothing reached the window");
        engine
            .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
            .unwrap();
        engine
            .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
            .unwrap();
        assert_eq!(
            engine.request("drag_handle", json!({"action": "end"})),
            Ok(Value::Null),
            "{args:?}"
        );
        assert_eq!(
            probe.inputs(),
            vec![
                Input::ButtonPress { button: 1, sent: false },
                Input::ButtonRelease { button: 1, sent: false },
            ],
            "{args:?}: with the grab gone, the handle's press and release"
        );
    }
}

/// The pre-press try holds the pointer only inside a server grab, given up in the same request batch: a person's click
/// sent at that moment (a second X client's, from the live build's hook) waits for the server and lands in the window
/// under the pointer, and the handle presses and releases as asked.
#[test]
fn a_click_sent_during_the_pre_press_try_still_lands() {
    support::fresh_display();
    let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start_with_fault(&[], "handle-try-click");
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine.request("drag_handle", json!({"action": "end"})).unwrap();
    let seen = probe.inputs();
    for input in [
        Input::ButtonPress { button: 3, sent: false },
        Input::ButtonRelease { button: 3, sent: false },
        Input::ButtonPress { button: 1, sent: false },
        Input::ButtonRelease { button: 1, sent: false },
    ] {
        assert!(seen.contains(&input), "{input:?} landed: {seen:?}");
    }
    assert!(!button1_down());
}

/// Another client's grab taken during the hold (where no client holds the press's implicit grab) crosses the target in
/// mode `Grab`, and its end crosses back in mode `Ungrab`: the end releases and answers that the drag may not have been
/// received, never success; never a `move_to`, which would leave the button down. Undisturbed, the same handle answers
/// ok. A drag and drop begun by the target's client (its take of `XdndSelection`) takes the pointer itself, and silences
/// the answer.
#[test]
fn a_grab_taken_during_a_drag_handle_s_hold_makes_its_end_answer_that_the_drag_may_not_have_been_received() {
    support::fresh_display();
    let probe = ungrabbed_window("probe-handle");
    let mut engine = Engine::start();
    let app = app_of(&mut engine, probe.id);
    let handle = |engine: &mut Engine, during: &dyn Fn()| {
        engine
            .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
            .unwrap();
        during();
        let moved = engine.request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}));
        (moved, engine.request("drag_handle", json!({"action": "end"})))
    };
    assert_eq!(
        handle(&mut engine, &|| {}),
        (Ok(Value::Null), Ok(Value::Null)),
        "undisturbed"
    );
    let cut = handle(&mut engine, &|| {
        let (grab, status) = ForeignGrab::take();
        assert_eq!(
            status,
            x11rb::protocol::xproto::GrabStatus::SUCCESS,
            "taken during the hold"
        );
        grab.release();
    });
    assert_eq!(
        cut,
        (Ok(Value::Null), Err(hold_cut(&app))),
        "the move answers, the end reports"
    );
    assert!(!button1_down(), "released");
    // a grab still held at the end: the same answer, the button up
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    let (grab, _) = ForeignGrab::take();
    let moved = engine.request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}));
    let ended = engine.request("drag_handle", json!({"action": "end"}));
    grab.release();
    assert_eq!((moved, ended), (Ok(Value::Null), Err(hold_cut(&app))));
    assert!(!button1_down(), "released");
    // the target's client took XdndSelection: a drag and drop, whose own grab is not a cut
    let selection = probe
        .conn
        .intern_atom(false, b"XdndSelection")
        .unwrap()
        .reply()
        .unwrap()
        .atom;
    let taken = handle(&mut engine, &|| {
        probe
            .conn
            .set_selection_owner(probe.id, selection, x11rb::CURRENT_TIME)
            .unwrap();
        probe.conn.sync().unwrap();
        let (grab, _) = ForeignGrab::take();
        grab.release();
    });
    assert_eq!(taken, (Ok(Value::Null), Ok(Value::Null)), "a drag and drop began");
}

/// The real pointer moved away from the last move while the handle was held (a second client's motion, as the person's
/// mouse): the release goes where the pointer is, and the end says so. Motion that a later `move_to` corrected raises
/// nothing, and a start then an end is a press and a release in place.
#[test]
fn a_drag_handle_whose_pointer_the_person_moved_reports_it_at_its_end() {
    support::fresh_display();
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start();
    let app = app_of(&mut engine, probe.id);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 330, "y": 250}))
        .unwrap();
    pointer_to(200, 200);
    assert_eq!(
        engine.request("drag_handle", json!({"action": "end"})),
        Err(pointer_moved(&app, Some((200, 200)), (330, 250)))
    );
    assert!(!button1_down(), "released where the pointer was");
    // corrected by the next move: nothing to report
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    pointer_to(200, 200);
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 330, "y": 250}))
        .unwrap();
    assert_eq!(engine.request("drag_handle", json!({"action": "end"})), Ok(Value::Null));
    // a start then an end: a press and a release in place
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    assert_eq!(engine.request("drag_handle", json!({"action": "end"})), Ok(Value::Null));
    probe.inputs();
}

/// While a handle is held, pointer input through XTEST would end the hold (its button) or move the held pointer: the
/// desktop route's, and the foreground route's (dedicated mode), are refused, a second start included; keys and the
/// background route run. After the end, desktop pointer input runs again.
#[test]
fn desktop_pointer_input_is_refused_while_a_drag_handle_is_held() {
    support::fresh_display();
    let probe = Probe::open("Google-chrome", (0, 0, 400, 300));
    managed(probe.id);
    // a Gecko window away from the pointer: its pointer input takes the foreground route in dedicated mode (T19)
    let gecko = Probe::open("firefox", (600, 400, 300, 200));
    let mut engine = Engine::start_with(&["--desktop", "dedicated"]);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    for (command, input) in [
        ("click", json!({"x": 100, "y": 100})),
        ("move", json!({"x": 100, "y": 100})),
        ("scroll", json!({"x": 100, "y": 100, "direction": "down"})),
        ("drag", json!({"path": [{"x": 100, "y": 100}, {"x": 200, "y": 100}]})),
        ("move_relative", json!({"dx": 5, "dy": 0})),
        ("drag_handle", json!({"action": "start", "x": 100, "y": 100})),
        ("click", json!({"window": gecko.target(), "x": 50, "y": 50})),
    ] {
        assert_eq!(
            engine.request(command, input.clone()),
            Err(HANDLE_HELD.to_string()),
            "{command} {input}"
        );
    }
    assert!(button1_down(), "the hold stands");
    assert_eq!(
        engine.request("press_key", json!({"key": "a"})),
        Ok(Value::Null),
        "keys run"
    );
    assert_eq!(
        engine.request("click", json!({"window": probe.target(), "x": 50, "y": 50})),
        Ok(Value::Null),
        "the background route runs"
    );
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
        .unwrap();
    assert_eq!(engine.request("drag_handle", json!({"action": "end"})), Ok(Value::Null));
    assert_eq!(
        engine.request("move", json!({"x": 20, "y": 20})),
        Ok(Value::Null),
        "ended: it runs"
    );
    assert_eq!(gecko.inputs(), vec![], "nothing reached the refused window");
    probe.inputs();
}

/// A Chromium handle's end arms T14's after-release watch: a take after its release (a real one, the source taking
/// `XdndSelection` after the button went up) is cancelled by an Escape through XTEST at once and reported by the next
/// replies, the next acting request refused once; a Chrome drop under way at the release is confirmed by its activation
/// request for the window under the release, where the window manager lists `_NET_ACTIVE_WINDOW`, and otherwise
/// reported unconfirmed, never left at ok. A confirmed drop leaves nothing pending.
#[test]
fn a_chromium_drag_handle_s_end_arms_the_after_release_watch() {
    support::fresh_display();
    let handle = |engine: &mut Engine| {
        engine
            .request("drag_handle", json!({"action": "start", "x": 20, "y": 20}))
            .unwrap();
        engine
            .request("drag_handle", json!({"action": "move_to", "x": 200, "y": 120}))
            .unwrap();
        engine.request("drag_handle", json!({"action": "end"}))
    };
    // a late take
    let (window, stop, recorder) = drag_source(OnRelease::TakesLate);
    managed(window);
    // the focus on the source, where the Escape through XTEST goes
    in_front(window);
    let mut engine = Engine::start();
    let app = app_of(&mut engine, window);
    *TAKE_TO_ESCAPE.lock().unwrap() = None;
    assert_eq!(handle(&mut engine), Ok(Value::Null), "answered at the release");
    sleep(SETTLE);
    let waited = TAKE_TO_ESCAPE
        .lock()
        .unwrap()
        .expect("the watch's Escape reached the source");
    assert!(
        waited < Duration::from_millis(50),
        "the Escape {waited:?} after the take"
    );
    assert_eq!(
        engine.exchange("list_windows", json!({}))["notice"],
        json!(late_notice(&app))
    );
    assert_eq!(
        engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50})),
        Err(late_refusal(&app, "click"))
    );
    set_active_window(None);
    stop.send(()).unwrap();
    assert_eq!(
        recorder.join().unwrap(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
            Input::KeyPress { sent: false },
            Input::KeyRelease { sent: false },
        ],
        "the handle, the watch's Escape through XTEST, nothing of the refused click"
    );
    drop(engine);
    // a drop under way at the release, confirmed or not; with and without Chrome's drag image, an override-redirect
    // window of its own under the pointer, over the window the drop is for (task 73's sittings: every handle drop
    // found that image under the release and confirmed nothing, answering ok)
    let listed = ActiveWindowSupported::listed();
    for (activates, image) in [(true, false), (false, false), (true, true), (false, true)] {
        let (window, stop, recorder) = drag_source(OnRelease::Drops {
            activates,
            cursors: &[],
        });
        managed(window);
        let (conn, _) = x11rb::connect(None).expect("an X connection");
        let image = image.then(|| override_redirect(&conn, (190, 110, 24, 24)));
        let mut engine = Engine::start();
        let app = app_of(&mut engine, window);
        assert_eq!(
            handle(&mut engine),
            Ok(Value::Null),
            "activates: {activates}, image: {image:?}"
        );
        sleep(SETTLE);
        let notice = engine.exchange("list_windows", json!({}))["notice"].clone();
        let next = engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50}));
        if activates {
            assert_eq!(
                (notice, next),
                (Value::Null, Ok(Value::Null)),
                "a confirmed drop, image: {image:?}"
            );
        } else {
            assert_eq!(
                (notice, next),
                (json!(unconfirmed_notice(&app)), Err(unconfirmed_refusal(&app, "click"))),
                "an unconfirmed drop, image: {image:?}"
            );
        }
        if let Some(image) = image {
            conn.destroy_window(image).unwrap();
            conn.sync().unwrap();
        }
        set_active_window(None);
        stop.send(()).unwrap();
        let _ = recorder.join();
    }
    drop(listed);
}

/// The cause a handle the engine released after its idle bound leaves pending (handle.rs `idle_released`, through
/// dnd.rs `pending_cause`), after "Pending from your last drag, ".
fn idle_cause(app: &str, seconds: &str, at: (i16, i16)) -> String {
    format!(
        "Pending from your last drag, a drag handle released by timeout: your drag handle in {app} got no request for \
         {seconds} s, so it was released where the pointer was, at ({}, {}); the release may have dropped what it \
         held and changed the desktop",
        at.0, at.1
    )
}

/// The engine's settle counts in its `--stats` lines with no request of their own (task 103's review): an idle handle's
/// release carries the cumulative `drop_settles` mid-run, and the orderly exit's line, written after the shutdown's own
/// release of a handle still held at EOF (whose record it carries), carries the same counts with `settle_final` and
/// `exit_settle`, which no other line has.
#[test]
fn the_exit_s_stats_line_is_the_settles_final_snapshot_after_the_shutdown_s_release_and_no_other_line_is() {
    support::fresh_display();
    use std::io::{BufRead, BufReader, Read, Write};
    use std::process::{Command, Stdio};
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    support::clear_display_record();
    let mut child = Command::new(support::engine_bin())
        .args(["server", "--stats", "--drag-handle-idle-ms", "300"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut stderr = child.stderr.take().unwrap();
    let errors = std::thread::spawn(move || {
        let mut text = String::new();
        stderr.read_to_string(&mut text).unwrap();
        text
    });
    let mut ask = |id: u64, command: &str, input: Value| -> Value {
        writeln!(stdin, "{}", json!({"id": id, "command": command, "input": input})).unwrap();
        let mut line = String::new();
        stdout.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    };
    // a handle the idle bound releases, with no request come
    assert_eq!(
        ask(1, "drag_handle", json!({"action": "start", "x": 150, "y": 150}))["ok"],
        json!(true)
    );
    sleep(Duration::from_millis(700));
    assert!(!button1_down(), "released by the idle bound");
    // its pending refusal answered, then a handle held at EOF
    assert_eq!(
        ask(2, "drag_handle", json!({"action": "start", "x": 160, "y": 160}))["ok"],
        json!(false)
    );
    assert_eq!(
        ask(3, "drag_handle", json!({"action": "start", "x": 170, "y": 170}))["ok"],
        json!(true)
    );
    assert!(button1_down(), "held at EOF");
    // EOF: the closure's borrow of the engine's stdin ended with its last call
    drop(stdin);
    let deadline = Instant::now() + Duration::from_secs(10);
    let status = loop {
        if let Some(status) = child.try_wait().unwrap() {
            break status;
        }
        if Instant::now() > deadline {
            let _ = child.kill();
            panic!("the engine did not exit at EOF");
        }
        sleep(Duration::from_millis(20));
    };
    assert!(status.success());
    assert!(!button1_down(), "the shutdown released it");
    let lines: Vec<Value> = errors
        .join()
        .unwrap()
        .lines()
        .filter(|line| line.starts_with(r#"{"stats""#))
        .map(|line| serde_json::from_str::<Value>(line).unwrap()["stats"].clone())
        .collect();
    let idle: Vec<_> = lines.iter().filter(|line| line.get("idle_handle").is_some()).collect();
    assert_eq!(idle.len(), 1, "{lines:?}");
    assert!(
        idle[0]["drop_settles"]["entered"].is_u64(),
        "the idle line's snapshot: {}",
        idle[0]
    );
    assert_eq!(idle[0].get("settle_final"), None);
    let exit = lines.last().unwrap();
    assert_eq!(exit["id"], json!(null));
    assert_eq!(exit["settle_final"], json!(true), "the last line is the exit's: {exit}");
    // no key went to a covered window, so no exit settle ran: no `exit_settle`, the final snapshot all the same
    assert_eq!(exit.get("exit_settle"), None, "{exit}");
    assert!(exit["drop_settles"]["entered"].is_u64(), "{exit}");
    assert_eq!(
        exit["handle"]["pressed"],
        json!(true),
        "written after the shutdown's release: {exit}"
    );
    assert_eq!(
        lines.iter().filter(|line| line.get("settle_final").is_some()).count(),
        1,
        "no other line carries settle_final"
    );
}

/// A handle whose cell lost it (an agent's cell that threw between `start` and `end`) gets no request again, and every
/// desktop pointer request was refused for good with button 1 held (task 73's review, P1). A handle that gets no request
/// for the idle bound (30 s; `--drag-handle-idle-ms` sets another, here 300 ms) is released by the engine where the
/// pointer is, with no request come; the next reply carries the notice, and the next acting request, or an `end` of the
/// released handle, is refused once with it, not run. A handle whose requests come inside the bound stays held, a
/// refused desktop request does not extend it, and the refusal while held names the bound.
#[test]
fn a_drag_handle_that_gets_no_request_for_its_idle_bound_is_released_where_it_is_and_the_next_request_says_so() {
    support::fresh_display();
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start_with(&["--drag-handle-idle-ms", "300"]);
    let app = app_of(&mut engine, probe.id);
    // requests inside the bound keep the hold
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    for x in [200, 250] {
        sleep(Duration::from_millis(200));
        engine
            .request("drag_handle", json!({"action": "move_to", "x": x, "y": 200}))
            .unwrap();
    }
    sleep(Duration::from_millis(150));
    assert!(button1_down(), "held: each request came inside the bound");
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Err(
            "a drag handle is held; end it before sending desktop pointer input (a handle that gets no request for 0.3 \
             s is released where it is)"
                .to_string()
        ),
        "the refusal names the bound"
    );
    // a refused desktop request is no request of the handle's: the bound runs on
    sleep(Duration::from_millis(300));
    assert!(!button1_down(), "released by the engine, with no request come");
    assert_eq!(
        probe.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "the press, and the release where the pointer was"
    );
    let notice = engine.exchange("list_windows", json!({}))["notice"].clone();
    assert_eq!(
        notice,
        json!(format!(
            "{}. Read the window before sending input again: your next input request will not be run",
            idle_cause(&app, "0.3", (250, 200))
        ))
    );
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Err(format!(
            "{}; this click request was not run, so read the window before sending it again",
            idle_cause(&app, "0.3", (250, 200))
        )),
        "the next acting request answers the timeout, not run"
    );
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Ok(Value::Null),
        "then desktop pointer input runs"
    );
    // the released handle's own end, its first request after the bound: refused with the timeout, nothing sent
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    sleep(Duration::from_millis(500));
    assert!(!button1_down(), "released by the engine");
    assert_eq!(
        engine.request("drag_handle", json!({"action": "end"})),
        Err(format!(
            "{}; this drag_handle request was not run, so read the window before sending it again",
            idle_cause(&app, "0.3", (150, 150))
        ))
    );
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Ok(Value::Null),
        "answered once"
    );
    probe.inputs();
}

/// The screen of a private Xorg set through RandR to `width` by `height`, one of its modes (tests/xorg-resizable.conf):
/// its CRTC shows that mode and the root takes its size, the CRTC changed first when shrinking and last when growing so
/// the screen always holds it. The root's size is read back.
fn screen_mode(conn: &RustConnection, root: Window, (width, height): (u16, u16)) {
    use x11rb::protocol::randr::{ConnectionExt as _, Rotation};
    conn.randr_query_version(1, 6).unwrap().reply().unwrap();
    let resources = conn.randr_get_screen_resources_current(root).unwrap().reply().unwrap();
    let mode = resources
        .modes
        .iter()
        .find(|m| (m.width, m.height) == (width, height))
        .unwrap_or_else(|| panic!("a {width}x{height} mode: {:?}", resources.modes))
        .id;
    let crtc = resources.crtcs[0];
    let info = conn
        .randr_get_crtc_info(crtc, resources.config_timestamp)
        .unwrap()
        .reply()
        .unwrap();
    let outputs = if info.outputs.is_empty() {
        resources.outputs[..1].to_vec()
    } else {
        info.outputs
    };
    let set_crtc = || {
        let (now, config) = (x11rb::CURRENT_TIME, resources.config_timestamp);
        conn.randr_set_crtc_config(crtc, now, config, 0, 0, mode, Rotation::ROTATE0, &outputs)
            .unwrap()
            .reply()
            .expect("RandR sets the CRTC's mode");
    };
    // about 96 dpi: RandR wants non-zero millimetres
    let set_size = || {
        let mm = |pixels: u16| (u32::from(pixels) * 254 / 960).max(1);
        conn.randr_set_screen_size(root, width, height, mm(width), mm(height))
            .unwrap()
            .check()
            .expect("RandR sets the screen's size");
    };
    if width < info.width || height < info.height {
        set_crtc();
        set_size();
    } else {
        set_size();
        set_crtc();
    }
    let geometry = conn.get_geometry(root).unwrap().reply().unwrap();
    assert_eq!((geometry.width, geometry.height), (width, height), "the root's size");
}

/// A handle's asked point is kept on the screen as it is now, not as it was when the engine connected (the
/// whole-branch review of M4, P2): the connection's setup gives the root's size at the engine's start, so after the
/// screen grew a move into the new area recorded a point the server never kept the pointer at, and `end` answered that
/// the person had moved the pointer. A move beyond the grown screen is still kept on it. Xvfb's RandR never grows a
/// screen past the size it started with, so this runs on the private Xorg that `CUA_LIVE_RESIZABLE` names
/// (`tests/two-screens.sh` starts it from tests/xorg-resizable.conf, and requires this test to pass), and says it is
/// skipped without one.
#[test]
fn a_drag_handle_moved_into_screen_area_added_after_the_engine_started_ends_as_asked() {
    let Ok(display) = std::env::var("CUA_LIVE_RESIZABLE") else {
        eprintln!("skipped: CUA_LIVE_RESIZABLE names no resizable display (tests/two-screens.sh runs this test)");
        return;
    };
    let (conn, screen) = x11rb::connect(Some(&display)).expect("the resizable display");
    let root = conn.setup().roots[screen].root;
    let place = || {
        let pointer = conn.query_pointer(root).unwrap().reply().unwrap();
        let held = pointer.mask.contains(x11rb::protocol::xproto::KeyButMask::BUTTON1);
        ((pointer.root_x, pointer.root_y), held)
    };
    screen_mode(&conn, root, (640, 480));
    let mut engine = Engine::start_on_display(&display);
    engine.request("list_windows", json!({})).unwrap();
    // the screen grows after the engine connected
    screen_mode(&conn, root, (1280, 800));
    let mut handle = |action: Value| engine.request("drag_handle", action);
    let ended = (|| {
        handle(json!({"action": "start", "x": 150, "y": 150}))?;
        handle(json!({"action": "move_to", "x": 900, "y": 600}))?;
        let moved = place();
        let first = handle(json!({"action": "end"}));
        // beyond the grown screen: kept on it, at its edge, and that is where it was asked to be
        handle(json!({"action": "start", "x": 150, "y": 150}))?;
        handle(json!({"action": "move_to", "x": 1320, "y": 150}))?;
        let edge = place();
        let second = handle(json!({"action": "end"}));
        Ok::<_, String>((moved, first, edge, second, place()))
    })();
    drop(engine);
    screen_mode(&conn, root, (640, 480));
    let (moved, first, edge, second, after) = ended.expect("the handle's requests");
    assert_eq!(
        moved,
        ((900, 600), true),
        "the server put the held pointer in the new area"
    );
    assert_eq!(first, Ok(Value::Null), "released where it was asked to be");
    assert_eq!(edge, ((1279, 150), true));
    assert_eq!(second, Ok(Value::Null));
    assert_eq!(after, ((1279, 150), false), "released");
}

/// The refusal of a move or an end of a handle the idle bound released, after the timeout's own (handle.rs
/// `handle_expired`).
fn handle_expired(app: &str, seconds: &str, at: (i16, i16)) -> String {
    format!(
        "your drag handle in {app} is no longer held: it got no request for {seconds} s, so it was released where the \
         pointer was, at ({}, {}); this drag_handle request was not run. Start a new handle to drag again",
        at.0, at.1
    )
}

/// The real pointer's place on the screen.
fn pointer_place() -> (i16, i16) {
    let (conn, screen) = x11rb::connect(None).expect("an X connection");
    let root = conn.setup().roots[screen].root;
    let pointer = conn.query_pointer(root).unwrap().reply().unwrap();
    (pointer.root_x, pointer.root_y)
}

/// A handle the idle bound released stays released (the whole-branch review of M4, P2): the timeout's refusal is
/// answered once, and a move retried after it answered ok with the button up, moving the pointer as if it dragged. Every
/// later move or end of it is refused with the expiry, nothing sent, until a new start, which holds and drags as ever. A
/// move with no start at all, in an engine that released no handle, still moves the pointer and presses nothing.
#[test]
fn a_drag_handle_released_for_its_idle_bound_refuses_every_later_move_and_end_until_a_new_start() {
    support::fresh_display();
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start_with(&["--drag-handle-idle-ms", "300"]);
    let app = app_of(&mut engine, probe.id);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
        .unwrap();
    sleep(Duration::from_millis(500));
    assert!(!button1_down(), "released by the engine");
    assert_eq!(
        engine.request("drag_handle", json!({"action": "move_to", "x": 260, "y": 200})),
        Err(format!(
            "{}; this drag_handle request was not run, so read the window before sending it again",
            idle_cause(&app, "0.3", (250, 200))
        )),
        "the first: the timeout"
    );
    for (what, request) in [
        ("a retried move", json!({"action": "move_to", "x": 260, "y": 200})),
        ("another move", json!({"action": "move_to", "x": 270, "y": 210})),
        ("its end", json!({"action": "end"})),
        ("its end again", json!({"action": "end"})),
    ] {
        assert_eq!(
            engine.request("drag_handle", request),
            Err(handle_expired(&app, "0.3", (250, 200))),
            "{what}"
        );
    }
    assert_eq!(pointer_place(), (250, 200), "nothing moved the pointer");
    assert!(!button1_down());
    assert_eq!(
        probe.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "the press, and the release where the pointer was: nothing after it"
    );
    // a new start holds and drags as ever
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 200, "y": 180}))
        .unwrap();
    assert!(button1_down(), "held again");
    assert_eq!(engine.request("drag_handle", json!({"action": "end"})), Ok(Value::Null));
    assert_eq!(
        probe.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ]
    );
    // the wire's move with no start, in an engine that released no handle: the pointer moves, nothing is pressed
    let mut fresh = Engine::start_with(&["--drag-handle-idle-ms", "300"]);
    assert_eq!(
        fresh.request("drag_handle", json!({"action": "move_to", "x": 120, "y": 110})),
        Ok(Value::Null)
    );
    assert_eq!(pointer_place(), (120, 110));
    assert!(!button1_down());
    assert_eq!(probe.inputs(), vec![], "a move presses nothing");
}

/// The idle bound holds while another request blocks the engine (the second review of task 73, P3): the release between
/// requests and at a request's entry never ran while a request was running, so a keyboard request allowed during the
/// hold (a key held for a minute) kept button 1 down past the bound. A held handle is released at its bound whatever the
/// engine is doing; the blocked request's own reply carries the timeout's notice, and the next acting request is refused
/// once with it, through the same pending path.
#[test]
fn a_drag_handle_s_idle_bound_holds_while_another_request_blocks_the_engine() {
    support::fresh_display();
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start_with(&["--drag-handle-idle-ms", "300"]);
    let app = app_of(&mut engine, probe.id);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
        .unwrap();
    // a key held 1.5 s, five times the bound: keyboard input runs while a handle is held
    let sampled = std::thread::spawn(|| {
        sleep(Duration::from_millis(900));
        button1_down()
    });
    let reply = engine.exchange("press_key", json!({"key": "shift", "duration": 1500}));
    assert!(
        !sampled.join().unwrap(),
        "released at the bound, while the key was still held"
    );
    let cause = idle_cause(&app, "0.3", (250, 200));
    assert_eq!(
        (&reply["ok"], &reply["notice"]),
        (
            &json!(true),
            &json!(format!(
                "{cause}. Read the window before sending input again: your next input request will not be run"
            ))
        ),
        "the key request ran, and its reply carries the timeout"
    );
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Err(format!(
            "{cause}; this click request was not run, so read the window before sending it again"
        )),
        "the next acting request answers the timeout, not run"
    );
    let buttons: Vec<Input> = probe
        .inputs()
        .into_iter()
        .filter(|i| matches!(i, Input::ButtonPress { .. } | Input::ButtonRelease { .. }))
        .collect();
    assert_eq!(
        buttons,
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "the press, and one release where the pointer was"
    );
}

/// A reset frees desktop pointer input at once: the REPL state that held a handle is gone (`js_reset`, a cell's
/// timeout), and cua's service, at the next kernel's setup, sends `release_handle` (the design session's ruling on task
/// 73's review). The held handle is released there and then, nothing is left pending, and the next desktop pointer
/// request runs; with no handle held the release sends nothing.
#[test]
fn a_reset_s_release_frees_desktop_pointer_input_at_once() {
    support::fresh_display();
    let probe = Probe::open("XTerm", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start();
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
        .unwrap();
    assert!(
        engine
            .request("click", json!({"x": 20, "y": 20}))
            .is_err_and(|e| e.starts_with("a drag handle is held")),
        "held"
    );
    assert_eq!(engine.request("release_handle", json!({})), Ok(Value::Null));
    assert!(!button1_down(), "released at once");
    assert_eq!(
        engine.exchange("list_windows", json!({}))["notice"],
        Value::Null,
        "nothing pending"
    );
    assert_eq!(
        engine.request("click", json!({"x": 20, "y": 20})),
        Ok(Value::Null),
        "desktop pointer input runs at once"
    );
    assert_eq!(
        probe.inputs(),
        vec![
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
            Input::ButtonPress { button: 1, sent: false },
            Input::ButtonRelease { button: 1, sent: false },
        ],
        "the handle's press and release, then the click"
    );
    assert_eq!(engine.request("release_handle", json!({})), Ok(Value::Null));
    assert_eq!(probe.inputs(), vec![], "nothing held: nothing sent");
}

/// A Chrome handle's drag and drop under way at its release over a window Chrome's activation request cannot confirm
/// (the bare root here; any window not Chrome's) is unconfirmed, never ok, where the window manager supports the
/// request (task 73's review, P2: such a drop answered ok with nothing pending).
#[test]
fn a_chrome_handle_s_drop_released_where_nothing_can_confirm_it_is_unconfirmed() {
    support::fresh_display();
    let listed = ActiveWindowSupported::listed();
    let (window, stop, recorder) = drag_source(OnRelease::Drops {
        activates: true,
        cursors: &[],
    });
    managed(window);
    let mut engine = Engine::start();
    let app = app_of(&mut engine, window);
    engine
        .request("drag_handle", json!({"action": "start", "x": 20, "y": 20}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 200, "y": 120}))
        .unwrap();
    // off the source, to the bare root: no top-level there to confirm the drop
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 800, "y": 600}))
        .unwrap();
    assert_eq!(engine.request("drag_handle", json!({"action": "end"})), Ok(Value::Null));
    sleep(SETTLE);
    let notice = engine.exchange("list_windows", json!({}))["notice"].clone();
    let next = engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50}));
    assert_eq!(
        (notice, next),
        (json!(unconfirmed_notice(&app)), Err(unconfirmed_refusal(&app, "click"))),
        "a drop nothing could confirm"
    );
    set_active_window(None);
    stop.send(()).unwrap();
    let _ = recorder.join();
    drop(listed);
}

/// The pointer at a handle's release is read after the release dwell and the hold watch's round trip, as close to the
/// button-up as the drop window's lookup allows, and that reading decides both the pointer-moved answer and the drop
/// window (task 73's review, P3: both used a reading from before the dwell). The person's motion during Gecko's 30 ms
/// dwell (a second client's XTEST motion, the live build's hook) is reported.
#[test]
fn a_pointer_moved_during_the_release_dwell_is_the_one_the_end_reports() {
    support::fresh_display();
    let probe = Probe::open("firefox", (0, 0, 400, 300));
    managed(probe.id);
    let mut engine = Engine::start_with_fault(&[], "handle-dwell-move");
    let app = app_of(&mut engine, probe.id);
    engine
        .request("drag_handle", json!({"action": "start", "x": 150, "y": 150}))
        .unwrap();
    engine
        .request("drag_handle", json!({"action": "move_to", "x": 250, "y": 200}))
        .unwrap();
    assert_eq!(
        engine.request("drag_handle", json!({"action": "end"})),
        Err(pointer_moved(&app, Some((300, 250)), (250, 200))),
        "the hook's motion during the dwell, to (300, 250)"
    );
    assert!(!button1_down(), "released");
    probe.inputs();
}

/// #459's fix (`release_sync.rs`): a path long enough that its steps after the take outlast the floor (about 1,220 px,
/// some 640 ms at Chrome's 500 µs a sample; the source's take at its first motion), so its release would follow its end
/// with no keepalive, as `t14-long`'s long-left drags do.
fn outlasting_path() -> Value {
    json!([{"x": 20, "y": 20}, {"x": 380, "y": 20}, {"x": 380, "y": 280}, {"x": 20, "y": 280}, {"x": 20, "y": 40}])
}

/// A motion the drag source read: how long before the release it read it, and where.
type SourceMotion = (Duration, (i16, i16));

/// Each motion the source read after its take and before the last drag's release (the first it read), oldest first,
/// with how long before that release it read it.
fn source_motions_before_release() -> Vec<SourceMotion> {
    let events = AFTER_TAKE_EVENTS.lock().unwrap().clone();
    let release = events
        .iter()
        .find(|(kind, ..)| *kind == "release")
        .expect("a release")
        .1;
    events
        .iter()
        .filter(|(kind, at, _)| *kind == "motion" && *at <= release)
        .map(|(_, at, p)| (release - *at, *p))
        .collect()
}

/// How long before the last drag's release the source read its last motion, and the last three motions it read before
/// that release (the tail's two and the one before them), oldest first, each with how long before it. Taken by their
/// order, not by a span of time: a loaded machine stretches the rests.
fn source_before_release() -> (Duration, Vec<Duration>) {
    let motions: Vec<Duration> = source_motions_before_release().into_iter().map(|(d, _)| d).collect();
    let last = *motions.last().expect("a motion after the take");
    (last, motions[motions.len().saturating_sub(3)..].to_vec())
}

/// What the source read after the path's arrival at `end`, the arrival first. A path reaches its end once, on its last
/// sample, so this boundary comes from the path itself, not from a place the tail is meant to produce: everything the
/// end brought (keepalives, revisits, the tail) follows it, however a loaded machine spaces it. None when the arrival
/// was not read.
fn from_arrival<T>(motions: &[T], place: impl Fn(&T) -> (i16, i16), end: (i16, i16)) -> Option<&[T]> {
    let arrival = motions.iter().position(|m| place(m) == end)?;
    Some(&motions[arrival..])
}

/// Each motion the source read before the last drag's release, oldest first, by the events' own times: how many ms
/// before the release's own time each was stamped, and where.
fn source_stamps_before_release() -> Vec<(u32, (i16, i16))> {
    let stamps = AFTER_TAKE_STAMPS.lock().unwrap().clone();
    let at = stamps
        .iter()
        .position(|(kind, ..)| *kind == "release")
        .expect("a release");
    let release = stamps[at].1;
    stamps[..at]
        .iter()
        .filter(|(kind, ..)| *kind == "motion")
        .map(|(_, time, p)| (release.wrapping_sub(*time), *p))
        .collect()
}

/// The tail inside the floor on the background route (one synthetic motion at the end a visit, as each keepalive is),
/// read apart from the path. A path can reach its end on more than its last sample, so the boundary is the path's last
/// step as the engine records it, `last_step_ms` before the release on its own clock, found by the motions' stamps
/// (the engine's times as it sent them, a millisecond's rounding either side): after it, exactly the floor's
/// `keepalives` and the tail's two visits, all at `end`. How many motions the source read before the visits.
fn floor_visits(
    stamps: &[(u32, (i16, i16))],
    last_step_ms: f64,
    end: (i16, i16),
    keepalives: usize,
) -> Result<usize, String> {
    let path_end = stamps
        .iter()
        .rposition(|(before, _)| f64::from(*before) >= last_step_ms - 1.5)
        .ok_or_else(|| {
            format!("no motion read at the path's last step, {last_step_ms} ms before the release: {stamps:?}")
        })?;
    let after = &stamps[path_end + 1..];
    if after.len() != keepalives + 2 || after.iter().any(|(_, p)| *p != end) {
        return Err(format!(
            "after the path's last step ({last_step_ms} ms before the release), {keepalives} keepalives and the \
             tail's two visits at {end:?}: {stamps:?}"
        ));
    }
    Ok(stamps.len() - 2)
}

/// The tail on an XTEST route, read from the path's arrival at `end`: each visit a step to `forward` and back, so after
/// the arrival only the end and the step, the step at least once, and the end last.
fn xtest_tail(places: &[(i16, i16)], end: (i16, i16), forward: (i16, i16)) -> Result<(), String> {
    let from = from_arrival(places, |p| *p, end)
        .ok_or_else(|| format!("the path's arrival at {end:?} was not read: {places:?}"))?;
    if !from.contains(&forward) {
        return Err(format!(
            "the step to {forward:?} did not reach the source as a motion: {from:?}"
        ));
    }
    if from.last() != Some(&end) {
        return Err(format!(
            "the last motion before the release is not the end {end:?}: {from:?}"
        ));
    }
    if !from.iter().all(|p| *p == end || *p == forward) {
        return Err(format!(
            "only the end {end:?} and the step forward of it {forward:?}: {from:?}"
        ));
    }
    Ok(())
}

/// A handle's tail at the end (60, 20), read from the move's arrival there: the end's own revisits (delivered or not),
/// then exactly the two visits, each a step 1 px forward and back. The visits' four motions.
fn handle_visits(motions: &[SourceMotion]) -> Result<&[SourceMotion], String> {
    let end = (60, 20);
    let from = from_arrival(motions, |(_, p)| *p, end)
        .ok_or_else(|| format!("the move's arrival at {end:?} was not read: {motions:?}"))?;
    let visits_at = from.iter().position(|(_, p)| *p != end).unwrap_or(from.len());
    let visits = &from[visits_at..];
    let places: Vec<(i16, i16)> = visits.iter().map(|(_, p)| *p).collect();
    if places != [(61, 20), (60, 20), (61, 20), (60, 20)] {
        return Err(format!(
            "after the end's revisits, two visits a step forward and back: {from:?}"
        ));
    }
    Ok(visits)
}

/// The longest a tail's rest may read, against its 8 ms: the release's own bound in these tests, room for a wakeup or a
/// 1 ms poll a loaded machine holds up by some milliseconds, and far short of a rest that grew by tens of them.
const REST_READ_MAX: Duration = Duration::from_millis(20);

/// Whether the source read the handle's tail at its rests: the visits a rest apart (6 ms of the 8, a poll late at each
/// end) and no more than `REST_READ_MAX`, and the release the same after the last visit.
fn handle_rests_read(visits: &[SourceMotion]) -> bool {
    let ms = Duration::from_millis;
    let apart = visits[1].0.saturating_sub(visits[3].0);
    let release = visits[3].0;
    (ms(6)..REST_READ_MAX).contains(&apart) && (ms(6)..REST_READ_MAX).contains(&release)
}

/// The old end's sequence with the tail off: the last motion at the end (60, 20), and no step forward anywhere.
fn off_sequence(motions: &[SourceMotion]) -> Result<(), String> {
    if motions.last().map(|(_, p)| *p) != Some((60, 20)) {
        return Err(format!("off: the last motion is not the end: {motions:?}"));
    }
    if motions.iter().any(|(_, p)| *p == (61, 20)) {
        return Err(format!("off: no step: {motions:?}"));
    }
    Ok(())
}

/// The review of 9fb56bdf4: each trace a regression the tail checks let through, now refused, beside a trace they pass.
#[test]
fn the_tail_checks_refuse_the_review_s_traces() {
    let ms = Duration::from_millis;
    let at = |d: u64, x: i16| (ms(d), (x, 20));
    // 1. inside the floor, a visit counted as sent that never arrived: two spaced path motions and one visit pass every
    // spacing, but not the count after the path's last step (its time from the engine's record)
    let stamped = |d: u32, x: i16| (d, (x, 20));
    let lost_visit = [
        stamped(60, 57),
        stamped(45, 58),
        stamped(38, 59),
        stamped(30, 60),
        stamped(8, 60),
    ];
    assert!(floor_visits(&lost_visit, 30.2, (60, 20), 0).is_err());
    // the path reaching its end on two samples, as this Xvfb's runs show, then the two visits
    let whole = [
        stamped(52, 59),
        stamped(42, 60),
        stamped(33, 60),
        stamped(16, 60),
        stamped(8, 60),
    ];
    assert_eq!(floor_visits(&whole, 33.3, (60, 20), 0), Ok(3));
    assert!(
        floor_visits(&whole[..4], 33.3, (60, 20), 0).is_err(),
        "the first visit lost"
    );
    let kept = [
        stamped(42, 60),
        stamped(33, 60),
        stamped(26, 60),
        stamped(16, 60),
        stamped(8, 60),
    ];
    assert_eq!(floor_visits(&kept, 33.3, (60, 20), 1), Ok(3));
    assert!(
        floor_visits(&kept, 33.3, (60, 20), 0).is_err(),
        "a motion more than the record's"
    );
    // 2. on XTEST, a malformed first visit before the first good step
    let p = |xs: &[i16]| xs.iter().map(|x| (*x, 20)).collect::<Vec<_>>();
    assert!(xtest_tail(&p(&[58, 59, 60, 62, 60, 61, 60]), (60, 20), (61, 20)).is_err());
    assert_eq!(
        xtest_tail(&p(&[58, 59, 60, 61, 60, 61, 60]), (60, 20), (61, 20)),
        Ok(())
    );
    assert_eq!(
        xtest_tail(&p(&[58, 59, 60, 61, 60]), (60, 20), (61, 20)),
        Ok(()),
        "a pair folded into one"
    );
    assert!(
        xtest_tail(&p(&[58, 59, 60, 61, 60, 59]), (60, 20), (61, 20)).is_err(),
        "behind the end last"
    );
    // 3. a handle's visits 80 ms further apart: the order holds, the rest does not
    let stalled = [at(140, 59), at(120, 60), at(104, 61), at(104, 60), at(8, 61), at(8, 60)];
    let visits = handle_visits(&stalled).unwrap();
    assert!(!handle_rests_read(visits));
    let tail = [
        at(140, 59),
        at(120, 60),
        at(90, 60),
        at(16, 61),
        at(16, 60),
        at(8, 61),
        at(8, 60),
    ];
    assert!(handle_rests_read(handle_visits(&tail).unwrap()));
    // and a malformed first visit before the first good step
    let malformed = [at(140, 59), at(120, 60), at(16, 62), at(16, 60), at(8, 61), at(8, 60)];
    assert!(handle_visits(&malformed).is_err());
    // 4. off: a stray step just before the end's revisit is the sequence's failure, whatever its rests read
    let stray = [at(120, 59), at(100, 60), at(3, 61), at(2, 60)];
    assert!(off_sequence(&stray).is_err());
    assert_eq!(off_sequence(&[at(120, 59), at(100, 60), at(2, 60)]), Ok(()));
}

/// The tail as it ships (ruling 995): a Chrome drop the engine lets drop whose path outlasts its floor, on every route
/// such a drop takes, gets 8 ms, a motion at the path's last point, 8 ms, the same motion, 8 ms, then its release (on
/// the background route each motion one synthetic motion; on XTEST's routes a step 1 px forward and back). Off
/// (`--drag-dnd-release-sync off`, measurement only), the background route's release follows the path's last motion at
/// once, #459's shape. A short path, whose floor's keepalives rest on its end, shuts the gate and gets the tail inside its
/// floor, its release when 0.4.2's floor releases it (ruling 1000); `--drag-dnd-release-sync-when always` opens the
/// gate there too. A guarded drag and the release at the accept never reach
/// the gate.
#[test]
fn a_chrome_drop_whose_path_outlasts_its_floor_ends_on_the_tail_and_a_short_one_on_the_tail_inside_its_floor() {
    support::fresh_display();
    // Its timings are millisecond bounds on when the source read each event. A loaded machine can wake the engine late
    // (its record shows a release past the floor or a dropped visit), or hold up the source's 1 ms poll. An attempt
    // that misses a timing runs again. The last attempt is held to every bound, so a tail that is always off still
    // fails.
    const ATTEMPTS: u32 = 3;
    *HELD_PATH.lock().unwrap() = Some(outlasting_path());
    let ms = Duration::from_millis;
    for route in [HoldRoute::InFront, HoldRoute::Dedicated, HoldRoute::Desktop] {
        for attempt in 1..=ATTEMPTS {
            // 0.4.2's release: the gate opens, and nothing is sent at it
            let drag = held_drag_with(route, OnRelease::Nothing, None, &["--drag-dnd-release-sync", "off"]);
            // the route the engine took (a dedicated desktop takes the background route where it works)
            let background = drag.stats["route"] == json!("background");
            assert_eq!(drag.answer, Ok(Value::Null), "{route:?}");
            assert_eq!(
                drag.stats["hold"]["keepalives"],
                json!(0),
                "{route:?}: the path outlasts the floor"
            );
            let sync = &drag.stats["release_sync"];
            assert_eq!(
                (&sync["form"], &sync["open"], &sync["last_step_spaced"]),
                (&json!("off"), &json!(true), &json!(false)),
                "{route:?}: {sync}"
            );
            assert!(sync.get("motions").is_none(), "{route:?}: {sync}");
            let (off_gap, _) = source_before_release();
            // as it ships: the tail
            let drag = held_drag_with(route, OnRelease::Nothing, None, &[]);
            assert_eq!(drag.answer, Ok(Value::Null), "{route:?}");
            assert_eq!(
                drag.stats["route"] == json!("background"),
                background,
                "{route:?}: the same route"
            );
            let sync = &drag.stats["release_sync"];
            assert_eq!(
                (&sync["form"], &sync["when"], &sync["open"]),
                (&json!("tail"), &json!("outlasted"), &json!(true)),
                "{route:?}: {sync}"
            );
            assert_eq!(
                sync["motions"],
                json!(if background { 2 } else { 4 }),
                "{route:?}: {sync}"
            );
            assert_eq!(
                sync["unconfirm_outlasted"],
                json!(false),
                "{route:?}: option (c) is off as it ships"
            );
            let motions = AFTER_TAKE_MOTIONS.lock().unwrap().clone();
            assert_eq!(
                motions.last(),
                Some(&(20, 40)),
                "{route:?}: ending on the path's last point"
            );
            if background {
                // the path's own last motion and the tail's two, all at its end
                assert!(
                    motions.ends_with(&[(20, 40), (20, 40), (20, 40)]),
                    "{route:?}: {motions:?}"
                );
            }
            let added = sync["added_ms"].as_f64().unwrap();
            // the source reads its events on a 1 ms poll, so each time it reads is up to a poll late: 6 ms of the 8
            let (gap, recent) = source_before_release();
            let spaced = recent.len() == 3 && recent[0] - recent[1] >= ms(6) && recent[1] - recent[2] >= ms(6);
            let timed = (!background || off_gap < ms(4))
                && (24.0..60.0).contains(&added)
                && gap >= ms(6)
                && gap < ms(40)
                && (!background || spaced);
            if !timed && attempt < ATTEMPTS {
                eprintln!(
                    "{route:?}, attempt {attempt}: woken or read late (off {off_gap:?}, added {added}, gap {gap:?}, \
                     {recent:?}); it runs again"
                );
                continue;
            }
            if background {
                assert!(
                    off_gap < ms(4),
                    "{route:?}: off, released {off_gap:?} after the last motion"
                );
            }
            assert!((24.0..60.0).contains(&added), "{route:?}: {sync}");
            assert!(
                gap >= ms(6) && gap < ms(40),
                "{route:?}: released {gap:?} after the last motion"
            );
            if background {
                // the tail's two motions last, each a rest after the motion before it: nothing else among them
                assert!(spaced, "{route:?}: the tail's two motions, a rest apart: {recent:?}");
            }
            // on XTEST the pair's two motions may reach the source as one: the server's event queue folds a device's
            // motion into the one still queued before it (`mieqEnqueue`), so the place it ends on is what counts
            break;
        }
    }
    // a guarded drag cancels its take before the drop, and the release at the accept keeps its own floor: no gate
    let drag = held_drag_with(HoldRoute::Guarded, OnRelease::Nothing, None, &[]);
    assert!(drag.stats.get("release_sync").is_none(), "guarded: {}", drag.stats);
    let drag = held_drag_with(
        HoldRoute::InFront,
        OnRelease::Nothing,
        None,
        &["--drag-dnd-release-at-accept"],
    );
    assert!(
        drag.stats.get("release_sync").is_none(),
        "at the accept: {}",
        drag.stats
    );
    // a short path: its steps spread over the floor to its end (the last one spaced, as D1's are), or its keepalives
    // fill what they leave, and the gate stays shut; the tail runs inside the floor (ruling 1000), released when the
    // floor alone releases it, 350 ms after the take, as 0.4.2's floor does (`off`)
    *HELD_PATH.lock().unwrap() = None;
    // the button-up, on the engine's own clock (`after_take.release_after_take_ms`, read as the release goes out):
    // at the floor's end and within a millisecond of off's, never later (ruling 1001)
    let released_after_take = |drag: &HeldDrag| drag.stats["after_take"]["release_after_take_ms"].as_f64().unwrap();
    // the in-floor case is timed to the millisecond on the engine's clock too: off and the tail each run again as the
    // routes do, apart, so one's late wakeup does not cost the other an attempt
    let mut attempt = 0;
    let off = loop {
        attempt += 1;
        let off_drag = held_drag_with(
            HoldRoute::InFront,
            OnRelease::Nothing,
            None,
            &["--drag-dnd-release-sync", "off"],
        );
        let off = released_after_take(&off_drag);
        assert!(
            off_drag.stats["release_sync"].get("motions").is_none(),
            "{}",
            off_drag.stats
        );
        if !(350.0..351.0).contains(&off) && attempt < ATTEMPTS {
            eprintln!(
                "off inside the floor, attempt {attempt}: woken late (released {off} ms after the take); it runs again"
            );
            continue;
        }
        assert!((350.0..351.0).contains(&off), "off: released {off} ms after the take");
        break off;
    };
    let mut attempt = 0;
    let drag = loop {
        attempt += 1;
        let drag = held_drag_with(HoldRoute::InFront, OnRelease::Nothing, None, &[]);
        let tail = released_after_take(&drag);
        let sync = &drag.stats["release_sync"];
        let motions = source_motions_before_release();
        let gap = motions.last().expect("a motion after the take").0;
        // the visits read apart from the path: after its arrival at the end, the floor's keepalives and two visits
        // (the review of 9fb56bdf4, 1). A visit the engine records as sent is a visit the source reads, whatever the
        // load; only one the engine dropped (its record says so) can be missing, and that attempt runs again
        let keepalives = drag.stats["hold"]["keepalives"].as_u64().unwrap() as usize;
        let last_step_ms = released_after_take(&drag) - sync["last_step_after_take_ms"].as_f64().unwrap();
        let stamps = source_stamps_before_release();
        let visits = floor_visits(&stamps, last_step_ms, (60, 20), keepalives);
        let sent_both = sync["motions"] == json!(2) && sync["visits_dropped"] == json!(0);
        if sent_both {
            assert!(visits.is_ok(), "{}", visits.clone().unwrap_err());
            assert_eq!(
                stamps.len(),
                motions.len(),
                "every motion read once: {stamps:?} {motions:?}"
            );
        }
        // the visits' reads, and the read before them (the last keepalive, or the path's last step)
        let recent: Vec<Duration> = match visits {
            Ok(first) if first >= 1 => motions[first - 1..].iter().map(|(d, _)| *d).collect(),
            _ => Vec::new(),
        };
        let punctual = (350.0..351.0).contains(&tail)
            && (tail - off).abs() < 1.0
            && sent_both
            && sync["past_floor_ms"].as_f64().is_some_and(|ms| ms < 1.0)
            && gap >= ms(6)
            && gap < REST_READ_MAX
            && recent.len() == 3
            && recent[0] - recent[1] >= ms(6)
            && recent[1] - recent[2] >= ms(6)
            && recent[1] - recent[2] < REST_READ_MAX;
        if !punctual && attempt < ATTEMPTS {
            eprintln!(
                "the tail inside the floor, attempt {attempt}: woken late (tail {tail}, off {off}, gap {gap:?}, {recent:?}, {sync}); it runs again"
            );
            continue;
        }
        assert!(
            (350.0..351.0).contains(&tail) && (tail - off).abs() < 1.0,
            "the tail: released {tail} ms after the take, off {off}"
        );
        assert_eq!(
            (&sync["form"], &sync["open"], &sync["in_floor"], &sync["motions"]),
            (&json!("tail"), &json!(false), &json!(true), &json!(2)),
            "{sync}"
        );
        assert_eq!(
            (&sync["schedule"], &sync["visits_dropped"]),
            (&json!("in_floor"), &json!(0)),
            "{sync}"
        );
        assert!(sync["past_floor_ms"].as_f64().unwrap() < 1.0, "{sync}");
        assert!(
            gap >= ms(6) && gap < REST_READ_MAX,
            "released {gap:?} after the last motion"
        );
        // the tail's two visits, each a rest after the motion before it, and the rest between them no longer than one
        assert!(
            recent[0] - recent[1] >= ms(6) && recent[1] - recent[2] >= ms(6) && recent[1] - recent[2] < REST_READ_MAX,
            "the tail's two motions, a rest apart: {recent:?}"
        );
        break drag;
    };
    let sync = &drag.stats["release_sync"];
    assert_eq!(
        sync["skipped_for"]["keepalives"], drag.stats["hold"]["keepalives"],
        "{}",
        drag.stats
    );
    assert!(
        drag.stats["hold"]["keepalives"].as_u64().unwrap() > 0 || sync["last_step_spaced"] == json!(true),
        "{}",
        drag.stats
    );
    assert_eq!(AFTER_TAKE_MOTIONS.lock().unwrap().last(), Some(&(60, 20)));
    // measurement only: `always` opens the gate on it too
    let drag = held_drag_with(
        HoldRoute::InFront,
        OnRelease::Nothing,
        None,
        &["--drag-dnd-release-sync-when", "always"],
    );
    let sync = &drag.stats["release_sync"];
    assert_eq!((&sync["open"], &sync["motions"]), (&json!(true), &json!(2)), "{sync}");
    let (gap, _) = source_before_release();
    assert!(gap >= ms(6), "released {gap:?} after the last motion");
}

/// What option (c) leaves pending (`dnd::WatchEnd::Outlasted`), as every reply carries it and the first acting request
/// is refused with it.
fn outlasted_cause(app: &str) -> String {
    format!(
        "Pending from your last drag, an unconfirmed drop: your drag into {app} began a drag and drop and went on past \
         the engine's settle time, and {app}'s confirmation cannot tell a drop the page took from one {app} completed \
         without the page taking it, so read the page to see whether the drop landed where your drag ended"
    )
}

/// Option (c) (ruling 995, `--drag-dnd-unconfirm-outlasted on`; off as 0.4.3 ships, ruling 997): a Chrome drop whose
/// path outlasts its floor, from a source whose activation request comes after the release and is its only
/// confirmation, answers unconfirmed at once with the outlasted notice, and the next acting request is refused with it,
/// on every route such a drop takes. Off, the same drop is confirmed by that request, as in 0.4.2. On, a short path,
/// which shuts the gate, is confirmed as before.
///
/// Under load a short path's in-floor tail can drop a visit, and that drop is answered unconfirmed with the same
/// notice whatever option (c) says (#512, ruling 1142 (2)). The drop's record tells the two apart (`visits_dropped`,
/// and `unconfirmed` naming the cause, #580): a drop that dropped a visit is held to that answer, and its case runs
/// again until a drop with both visits proves the activation's, at most `ATTEMPTS` times. Only an in-floor tail, its
/// gate shut, may drop one: a tail after the path sends both visits, so a dropped visit there fails the test.
#[test]
fn option_c_answers_an_outlasted_chrome_drop_confirmed_by_its_activation_alone_unconfirmed() {
    const ATTEMPTS: u32 = 3;
    support::fresh_display();
    let listed = ActiveWindowSupported::listed();
    for route in [HoldRoute::InFront, HoldRoute::Dedicated, HoldRoute::Desktop] {
        for (outlasting, unconfirm) in [(true, true), (true, false), (false, true)] {
            for attempt in 1..=ATTEMPTS {
                let case = format!("{route:?}, outlasting {outlasting}, option (c) {unconfirm}, attempt {attempt}");
                let (window, stop, recorder) = drag_source_answering(
                    OnRelease::Drops {
                        activates: true,
                        cursors: &[],
                    },
                    None,
                );
                // the foreground route's drop window is the managed top-level under the pointer at the release
                match route {
                    HoldRoute::Desktop => managed(window),
                    HoldRoute::Dedicated => {
                        in_front(window);
                        managed(window);
                    }
                    _ => in_front(window),
                }
                let mut args = vec!["--drag-dnd-unconfirm-outlasted", if unconfirm { "on" } else { "off" }];
                if route == HoldRoute::Dedicated {
                    args.extend(["--desktop", "dedicated"]);
                }
                let mut engine = Engine::start_with_stats(&args);
                let app = app_of(&mut engine, window);
                let path = match outlasting {
                    true => outlasting_path(),
                    false => json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]),
                };
                let request = match route {
                    HoldRoute::Desktop => json!({"path": path}),
                    _ => json!({"window": {"id": window}, "path": path}),
                };
                let dragged = engine.exchange("drag", request);
                let stats = engine.stats_of(engine.last_id());
                sleep(SETTLE);
                let read = engine.exchange("list_windows", json!({}));
                let next = engine.request("click", json!({"window": {"id": window}, "x": 50, "y": 50}));
                set_active_window(None);
                stop.send(()).unwrap();
                recorder.join().unwrap();
                assert_eq!(dragged["ok"], json!(true), "{case}: {dragged}");
                let sync = &stats["release_sync"];
                assert_eq!(sync["open"], json!(outlasting), "{case}: {sync}");
                // option (c)'s own word is its gate and switch, whatever the tail dropped (#580)
                assert_eq!(
                    sync["unconfirm_outlasted"],
                    json!(outlasting && unconfirm),
                    "{case}: {sync}"
                );
                let dropped = sync["visits_dropped"].as_u64().expect("the tail's record") > 0;
                // only an in-floor tail, its gate shut, can drop a visit under load: a tail after the path sends both
                // visits whatever its wakeups, so a dropped visit there is a regression, never the load's
                assert!(
                    !dropped || (sync["open"] == json!(false) && sync["schedule"] == json!("in_floor")),
                    "{case}: a visit dropped from a tail that did not run inside the floor: {sync}"
                );
                let cause = match (dropped, outlasting && unconfirm) {
                    (true, _) => json!("visit_dropped"),
                    (false, true) => json!("outlasted"),
                    (false, false) => Value::Null,
                };
                assert_eq!(sync["unconfirmed"], cause, "{case}: {sync}");
                let confirmed_by = stats["after_release"]["confirmed_by"].as_str().unwrap_or_default();
                if (outlasting && unconfirm) || dropped {
                    assert_eq!(confirmed_by, "Outlasted", "{case}: {stats}");
                    let notice = format!(
                        "{}. Read the window before sending input again: your next input request will not be run",
                        outlasted_cause(&app)
                    );
                    assert_eq!(
                        dragged["notice"],
                        json!(notice),
                        "{case}: the drag's own answer carries it"
                    );
                    assert_eq!(read["notice"], json!(notice), "{case}: {read}");
                    assert_eq!(
                        next,
                        Err(format!(
                            "{}; this click request was not run, so read the window before sending it again",
                            outlasted_cause(&app)
                        )),
                        "{case}"
                    );
                } else {
                    assert!(confirmed_by.starts_with("Activation"), "{case}: {stats}");
                    assert_eq!(dragged.get("notice"), None, "{case}: {dragged}");
                    assert_eq!(read.get("notice"), None, "{case}: a confirmed drop: {read}");
                    assert_eq!(next, Ok(Value::Null), "{case}");
                }
                // the case is proved, unless a dropped visit stood in for the activation's answer
                if !dropped {
                    break;
                }
                assert!(
                    attempt < ATTEMPTS,
                    "{case}: every attempt dropped a visit, so the activation's answer went unproved"
                );
                eprintln!("{case}: a dropped visit, answered unconfirmed for it; the case runs again");
            }
        }
    }
    drop(listed);
}

/// Ruling 1001 (3): on XTEST's routes (the desktop route here) a motion to where the pointer already is generates no
/// event, so each of the tail's visits steps 1 px forward along the path's last segment and back to its end
/// (`release_sync::xtest_step`). Both reach the source as motions, the last at the end, and nothing behind the end is
/// shown: for an end entered on the path's last sample (x = 60, entered from 59), no motion after the path's end is at
/// x < 60; for a repeated end (the request's last point twice, so the path's last two samples are one point), the
/// visits are still real motions. Inside the floor (a short path) and after a path that outlasts it alike.
#[test]
fn on_xtest_routes_each_tail_visit_steps_forward_and_back_and_shows_nothing_behind_the_end() {
    support::fresh_display();
    let cases = [
        (
            "an end entered on the last sample",
            json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}]),
            (60, 20),
            (61, 20),
            "in_floor",
        ),
        (
            "a repeated end",
            json!([{"x": 20, "y": 20}, {"x": 60, "y": 20}, {"x": 60, "y": 20}]),
            (60, 20),
            (61, 20),
            "in_floor",
        ),
        (
            "an outlasting path",
            outlasting_path(),
            (20, 40),
            (20, 39),
            "after_path",
        ),
    ];
    for (case, path, end, forward, schedule) in cases {
        *HELD_PATH.lock().unwrap() = Some(path);
        let drag = held_drag_with(HoldRoute::Desktop, OnRelease::Nothing, None, &[]);
        assert_eq!(drag.answer, Ok(Value::Null), "{case}");
        assert_eq!(drag.stats["route"], json!("desktop"), "{case}: {}", drag.stats);
        let sync = &drag.stats["release_sync"];
        assert_eq!(
            (&sync["schedule"], &sync["motions"], &sync["visits_dropped"]),
            (&json!(schedule), &json!(4), &json!(0)),
            "{case}: {sync}"
        );
        let events = AFTER_TAKE_EVENTS.lock().unwrap().clone();
        let release = events
            .iter()
            .find(|(kind, ..)| *kind == "release")
            .expect("a release")
            .1;
        // what the source read from the path's arrival at its end to the release (the boundary the path gives, the
        // review of 9fb56bdf4, 2): the visits' motions, taken by their order, not by a span of time a loaded machine
        // stretches; the step reached the source, nothing but the end and the step, the end last
        let before: Vec<(i16, i16)> = events
            .iter()
            .filter(|(kind, at, _)| *kind == "motion" && *at <= release)
            .map(|(_, _, p)| *p)
            .collect();
        if let Err(error) = xtest_tail(&before, end, forward) {
            panic!("{case}: {error}");
        }
        let after_end: Vec<(i16, i16)> = events
            .iter()
            .filter(|(kind, at, _)| *kind == "motion" && *at <= release)
            .map(|(_, _, p)| *p)
            .skip_while(|p| *p != end)
            .collect();
        if case == "an end entered on the last sample" {
            assert!(
                after_end.iter().all(|p| p.0 >= 60),
                "{case}: nothing behind the end: {after_end:?}"
            );
        }
    }
    *HELD_PATH.lock().unwrap() = None;
}

/// The re-review of 75718f55 (2): a nonzero release dwell (`--drag-release-dwell-ms`; Gecko's 30 ms is the default
/// family that has one, reached by a foreground drag named for Firefox whose press lands in Chrome) stays on top of the
/// floor, as 0.4.2's: a short taken drag releases 350 ms plus the dwell after its take with the tail inside the floor,
/// within a millisecond of off's, and both of the tail's visits go out before it.
#[test]
fn a_release_dwell_stays_on_top_of_the_floor_with_the_tail_inside_it() {
    support::fresh_display();
    *HELD_PATH.lock().unwrap() = None;
    let released_after_take = |drag: &HeldDrag| drag.stats["after_take"]["release_after_take_ms"].as_f64().unwrap();
    let dwell = ["--drag-release-dwell-ms", "30"];
    let drag = held_drag_with(
        HoldRoute::InFront,
        OnRelease::Nothing,
        None,
        &[&dwell[..], &["--drag-dnd-release-sync", "off"]].concat(),
    );
    let off = released_after_take(&drag);
    assert!((380.0..381.0).contains(&off), "off: released {off} ms after the take");
    let drag = held_drag_with(HoldRoute::InFront, OnRelease::Nothing, None, &dwell);
    let tail = released_after_take(&drag);
    assert!(
        (380.0..381.0).contains(&tail) && (tail - off).abs() < 1.0,
        "the tail: released {tail} ms after the take, off {off}"
    );
    let sync = &drag.stats["release_sync"];
    assert_eq!(
        (&sync["schedule"], &sync["motions"], &sync["visits_dropped"]),
        (&json!("in_floor"), &json!(2), &json!(0)),
        "{sync}"
    );
}

/// Ruling 998 (confirmed by 1026): a Chrome source's `drag_handle` end with its drag and drop under way gets the tail:
/// after the end's rest, the step 1 px forward along the last segment and back to the pointer's place, 8 ms, the same,
/// 8 ms, then the release (a handle's input is XTEST's). `--drag-dnd-release-sync off` gives f9d1f86b's end: the
/// end's rest, then one revisit to the pointer's own place with the release at once after it. Live proof only, no
/// counted rate.
#[test]
fn a_chrome_handle_s_end_with_a_drop_under_way_gets_the_tail_and_off_gives_the_old_end() {
    support::fresh_display();
    let ms = Duration::from_millis;
    // The rests are measured by when the source read each event, on a 1 ms poll a loaded machine can hold up: an
    // attempt whose rests read short or long runs again, and the last attempt is held to every bound.
    const ATTEMPTS: u32 = 3;
    for off in [false, true] {
        for attempt in 1..=ATTEMPTS {
            let (window, stop, recorder) = drag_source(OnRelease::Nothing);
            managed(window);
            let args: &[&str] = if off { &["--drag-dnd-release-sync", "off"] } else { &[] };
            let mut engine = Engine::start_with_stats(args);
            engine
                .request("drag_handle", json!({"action": "start", "x": 20, "y": 20}))
                .unwrap();
            engine
                .request("drag_handle", json!({"action": "move_to", "x": 60, "y": 20}))
                .unwrap();
            let ended = engine.request("drag_handle", json!({"action": "end"}));
            let stats = engine.stats_of(engine.last_id());
            sleep(SETTLE);
            stop.send(()).unwrap();
            recorder.join().unwrap();
            assert_eq!(ended, Ok(Value::Null), "off {off}");
            let tail = &stats["handle"]["release_sync"];
            let events = AFTER_TAKE_EVENTS.lock().unwrap().clone();
            let release = events
                .iter()
                .find(|(kind, ..)| *kind == "release")
                .expect("a release")
                .1;
            let before: Vec<SourceMotion> = events
                .iter()
                .filter(|(kind, at, _)| *kind == "motion" && *at <= release)
                .map(|(_, at, p)| (release - *at, *p))
                .collect();
            let last = before.last().expect("a motion after the take").0;
            if off {
                assert_eq!(
                    (&tail["ran"], &tail["why_not"]),
                    (&json!(false), &json!("the form is off")),
                    "{tail}"
                );
                // f9d1f86b's end: after the end's rest (30 ms, Chrome's held rest) one revisit of the pointer's own
                // place, then the release, and no step. Whether the same-place XTEST revisit reaches the source as a
                // motion of its own depends on the server (on this Xvfb it does; ruling 1001 takes it as no event), so
                // either delivery passes: the revisit read just before the release after the rest, or nothing read
                // after the rest. The request sequence is pinned by the unit tests
                // (`every_end_without_the_tail_keeps_f9d1f86b_s_sequence`)
                // the sequence first, on every attempt (the review of 9fb56bdf4, 4): a stray step is never the load's
                if let Err(error) = off_sequence(&before) {
                    panic!("{error}");
                }
                let tail_of = &before[before.len().saturating_sub(2)..];
                let revisit_read = tail_of.len() == 2 && tail_of[0].0 - tail_of[1].0 >= ms(25) && last < ms(6);
                let nothing_after_rest = last >= ms(25);
                let rests_read = revisit_read || nothing_after_rest;
                if !rests_read && attempt < ATTEMPTS {
                    eprintln!("off, attempt {attempt}: the rest read short ({tail_of:?}); it runs again");
                    continue;
                }
                assert!(
                    rests_read,
                    "off: the rest, then the revisit (delivered or not) and the release: {tail_of:?}"
                );
            } else {
                assert_eq!(
                    (&tail["ran"], &tail["motions"], &tail["form"]),
                    (&json!(true), &json!(4), &json!("tail")),
                    "{tail}"
                );
                // the tail follows the end's revisit and the take read (the re-review of 9fb61c32, 1): read from the
                // move's arrival at the end (the review of 9fb56bdf4, 2), the end's revisits, then exactly the two
                // visits, taken by their order, not by a span of time a loaded machine stretches
                let recent = match handle_visits(&before) {
                    Ok(visits) => visits,
                    Err(error) => panic!("{error}"),
                };
                // the source polls every 1 ms: each time it reads may be up to a poll late, so 6 ms of the 8; and no
                // rest longer than `REST_READ_MAX` (the review of 9fb56bdf4, 3)
                let rests_read = handle_rests_read(recent);
                if !rests_read && attempt < ATTEMPTS {
                    eprintln!(
                        "the tail, attempt {attempt}: a rest read short or long (released {last:?} after the last \
                         motion, {recent:?}); it runs again"
                    );
                    continue;
                }
                assert!(
                    last >= ms(6) && last < REST_READ_MAX,
                    "released {last:?} after the last motion"
                );
                // the two visits a rest apart and no more: each visit's return to the end against the next
                assert!(handle_rests_read(recent), "{recent:?}");
            }
            break;
        }
    }
}
