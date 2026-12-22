# Third-party notices

This plugin builds and ships the LP-MDX compiler from LittlePress:

- LittlePress (`BinaryTape/LittlePress`), version 1.2.0, Apache-2.0.
  - `generation/answer-core/crates/core` — LP-MDX compiler kernel
  - `generation/answer-core/crates/ffi` — C ABI used by the WebAssembly wrapper in `crates/lp-answer-wasm`

The WebAssembly module is compiled from that unmodified source in GitHub Actions; see
`.github/workflows/build.yml`. No LittlePress runtime assets or renderer bundles are redistributed here.
