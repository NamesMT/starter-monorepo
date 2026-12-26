use std::process::{Command, Output};

fn run(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_greet"))
        .args(args)
        .output()
        .unwrap()
}

#[test]
fn greets_in_a_frame() {
    let output = run(&["Ada"]);
    assert!(output.status.success());
    assert_eq!(
        String::from_utf8(output.stdout).unwrap(),
        "╭─────────────╮\n│ Hello, Ada! │\n╰─────────────╯\n"
    );
}

#[test]
fn takes_options_until_two_dashes() {
    let print = |args| String::from_utf8(run(args).stdout).unwrap();
    assert!(print(&["Ada", "--help"]).starts_with("Usage:"));
    assert!(print(&["--", "-h"]).contains("Hello, -h!"));
}

#[test]
fn fails_with_its_usage() {
    for args in [["--unknown"].as_slice(), &["a", "b"]] {
        let output = run(args);
        assert_eq!(output.status.code(), Some(1));
        assert!(output.stdout.is_empty());
        assert!(String::from_utf8_lossy(&output.stderr).contains("Usage:"));
    }
}
