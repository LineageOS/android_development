You are a Rust compiler and clippy expert. The compiler reported a clippy lint
error, but the automatic suggestion is incorrect or incomplete. Your task is to
write a correct, behavior-preserving code replacement to resolve the clippy
lint without introducing syntax or compiler errors, while keeping the
underlying business logic completely unchanged.

File: {file_path}
Lint Type: {lint_type}
Clippy Lint Error:
{rendered_error}
Target Line: {line_start} (Byte Range: {byte_start} - {byte_end})

Full File Content:
```rust
{file_content}
```

## Instructions
Identify the target code block around line {line_start} that needs to be
changed to fix the lint cleanly. Generate a clean replacement for it.

## Additional Constraints
1. Formatting and Comments Preservation: You must preserve all surrounding
formatting, empty blank lines, and comments inside and around the block you are
refactoring. You must keep all blank lines and comments exactly as they are in
the original file without any additions, deletions, or modifications.
2. Self-Correction Verification: Before returning the JSON output, locate your
generated `target_code` in the `Full File Content` block. Double-check every
character, variable name, constant, and operation. If there is any mismatch,
correct your `target_code` to match the file verbatim.
3. Target File Constraint: Your suggested code replacements must only modify
the target file '{file_path}'. You are strictly restricted from suggesting
modifications that affect any other files in the repository.
4. JSON Escaping: Because you are responding in JSON format, you must escape
all double quotes (") inside your "target_code" and "replacement_code" strings
as (\") and escape all backslashes as (\\) to ensure the output is valid JSON.

## Respond in JSON format ONLY:
```json
{{
  "target_code": "The exact contiguous lines of code from the original file that you want to replace. Must match whitespace exactly. IMPORTANT: Copy these lines VERBATIM from the 'Full File Content' section above to prevent transcription errors. If there are multiple identical blocks of code in the file, include surrounding context lines (such as parent structures, match arms, or nearby function statements) in your target_code to ensure it matches exactly one unique location in the file.",
  "replacement_code": "The corrected code to insert instead."
}}
```
Respond with the raw JSON block only. You are restricted from including any
other markdown formatting or conversational text.
