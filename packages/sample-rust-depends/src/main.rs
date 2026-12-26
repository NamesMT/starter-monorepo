use std::process::ExitCode;

use starter_monorepo::{frame, greet};

const USAGE: &str = "Usage: greet [--help] [name]";

fn main() -> ExitCode {
    match run() {
        Ok(output) => {
            println!("{output}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("{message}\n{USAGE}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<String, String> {
    let mut wants_help = false;
    let mut takes_options = true;
    let mut names = Vec::new();
    for arg in std::env::args_os().skip(1) {
        let arg = arg.to_string_lossy().into_owned();
        match arg.as_str() {
            "--" if takes_options => takes_options = false,
            "--help" | "-h" if takes_options => wants_help = true,
            _ if takes_options && arg.len() > 1 && arg.starts_with('-') => {
                return Err(format!("Unknown option {arg}"));
            }
            _ => names.push(arg),
        }
    }

    match names.as_slice() {
        [_, _, ..] => Err("Expected at most one name".to_owned()),
        _ if wants_help => Ok(USAGE.to_owned()),
        names => Ok(frame(&greet(names.first().map_or("", String::as_str)))),
    }
}
