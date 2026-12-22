//! Scalar-ABI WebAssembly exports over `littlepress-answer-ffi` for the Operit ToolPkg wasm bridge.
//!
//! The Operit host passes only i32 scalars and exposes linear memory, so every call takes a
//! NUL-terminated UTF-8 string in linear memory and returns a pointer to a NUL-terminated UTF-8
//! string owned by this module. Callers release returned strings with `lp_free_string`.

use std::alloc::{alloc, dealloc, Layout};
use std::ffi::c_char;
use std::ptr;

/// Reserves `len` bytes of linear memory for a request string.
#[no_mangle]
pub extern "C" fn lp_alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return ptr::null_mut();
    }
    unsafe { alloc(Layout::from_size_align_unchecked(len, 1)) }
}

/// Releases a buffer obtained from `lp_alloc` with the same length.
#[no_mangle]
pub extern "C" fn lp_free(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    unsafe { dealloc(ptr, Layout::from_size_align_unchecked(len, 1)) }
}

/// Releases a string returned by any `lp_*` function of this module.
#[no_mangle]
pub extern "C" fn lp_free_string(value: *mut c_char) {
    unsafe { littlepress_answer_ffi::lp_answer_string_free(value) }
}

/// Compiles one AnswerCompileRequest JSON into `{"ok": SurfaceArtifact}` or `{"error": ...}`.
#[no_mangle]
pub extern "C" fn lp_compile(request_json: *const c_char) -> *mut c_char {
    unsafe { littlepress_answer_ffi::lp_answer_compile_artifact(request_json) }
}

/// The LP-MDX authoring guide rendered from the compiler's own tag registry.
#[no_mangle]
pub extern "C" fn lp_guide() -> *mut c_char {
    littlepress_answer_ffi::lp_answer_authoring_guide()
}

/// The complete `<script-block>` / `<svg>` programs in `text`, as a JSON array of strings.
#[no_mangle]
pub extern "C" fn lp_extract_scripts(text: *const c_char, final_frame: bool) -> *mut c_char {
    unsafe { littlepress_answer_ffi::lp_answer_extract_script_programs(text, final_frame) }
}
