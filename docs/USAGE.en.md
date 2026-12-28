# Usage guide

[中文](USAGE.zh-CN.md) | [Project README](../README.md)

## Install and build

Install from crates.io (requires Rust 1.88 or newer), or build this checkout with Rust 1.89 or newer using the committed lockfile. The project uses the Rust 2024 edition.

```sh
cargo install binlog-inspect --locked   # from crates.io, into ~/.cargo/bin
# or from a source checkout
cargo install --path .                  # installs into ~/.cargo/bin
cargo build --locked --release          # or build inside the project only
./target/release/binlog-inspect --help
```

Remote download support is disabled by default and requires the `remote` feature:

```sh
cargo build --locked --release --features remote
```

Alternatively, use `cargo run --locked -- [arguments]`; add `--features remote` before `--` when using URLs. At least one local file or URL is required. Local files are processed in the supplied order, followed by URLs in their supplied order, with independent parser state for each input. A Rotate event does not automatically open the next file; list it explicitly.

## Command-line options

The table matches `binlog-inspect --help`:

| Option | Description |
| --- | --- |
| `[FILES]...` | Local binlog file paths; `-` reads from standard input. |
| `-f, --format <FORMAT>` | Output format: `jsonl` (default), `text`, or `csv`. Ignored when `--stats` is set. |
| `-o, --output <FILE>` | Write to a new file instead of stdout; existing files are not overwritten. |
| `--events <EVENTS>` | Comma-separated event types; repeatable. Omit to include all types. |
| `--table <database.table>` | Filter to `database.table`; repeatable. Omit to include all tables and non-table events. |
| `--start-position <OFFSET>` | Keep events starting at byte offset `OFFSET` (inclusive). |
| `--stop-position <OFFSET>` | Keep events starting before byte offset `OFFSET` (exclusive, mysqlbinlog convention). |
| `--start-datetime <DATETIME>` | Keep events with timestamp at or after `DATETIME`; inclusive. `DATETIME` is `YYYY-MM-DD HH:MM:SS` in the system time zone or an RFC3339 timestamp. |
| `--stop-datetime <DATETIME>` | Keep events with timestamp at or before `DATETIME`; inclusive (note: mysqlbinlog's stop-datetime is exclusive). |
| `--include-gtid <GTID>` | Keep only GTID payload events whose GTID is exactly `GTID` (`uuid:gno` or `uuid:tag:gno`); repeatable; no interval or set algebra. |
| `--stats` | Print one JSON statistics object instead of event lines: counts over the kept events only, after all inputs. |
| `--completions <SHELL>` | Print shell completions for `bash`, `elvish`, `fish`, `powershell` or `zsh` and exit; all other options are ignored and no input is opened. |
| `--max-event-size <BYTES>` | Reject single events larger than `BYTES` bytes as "invalid or oversized" (default 67108864; may not exceed the 1 GiB inspection limit). |
| `--max-inner-events <COUNT>` | Reject a compressed transaction payload carrying more than `COUNT` inner events (default 250000; `0` is rejected). Has no effect with `--stream-payload-events`. |
| `--stream-payload-events` | Stream the inner events of compressed transaction payloads as their own JSONL lines instead of nesting them (JSONL only; see [Streaming compressed transactions](#streaming-compressed-transactions)). |
| `--strict` | Abort on the first error in any input (exit code 1); without it an error stops the current file, remaining files are still processed, and the exit code is 3. |
| `--url <URL>` | HTTP(S) file URL; repeatable and available only when built with `remote`. |
| `--max-download-size <BYTES>` | Abort a download that exceeds `BYTES` bytes (default 4294967296); available only when built with `remote`. |
| `-h, --help` / `-V, --version` | Show help / version. |

All filters (`--events`, `--table`, position, datetime and GTID filters) combine with AND and are applied after parsing, so they cannot affect parser state.

### All --events values

The values map one-to-one to the library `EventType` enum, which is also the set of values the JSON `event_type` field takes:

| Value | Meaning |
| --- | --- |
| `format_description` | Layout description for the rest of the binlog file (includes the server version). |
| `table_map` | Table identifier and its schema (database, table, column count). |
| `write_rows` | Inserted row images. |
| `update_rows` | Updated before/after row image pairs. |
| `delete_rows` | Deleted row images. |
| `partial_update_rows` | Partial JSON updates (WL#2955); the before image is a full row image and the after image's JSON diffs are applied against it (unappliable diffs render as `partial_json`). |
| `query` | SQL statement event. |
| `xid` | Transaction commit identifier. |
| `gtid` | Global transaction identifier, including MySQL 8.4+ tagged GTIDs (`uuid:tag:gno`). |
| `anonymous_gtid` | GTID event of an anonymous transaction (`gtid` is `ANONYMOUS`). |
| `previous_gtids` | GTID set committed before the current binlog file. |
| `rotate` | Log rotation (reported only; the next file is not opened automatically). |
| `stop` | Server shutdown marker. |
| `rows_query` | Original statement for a row event. |
| `incident` | Replication incident report. |
| `intvar` | Statement-time integer variable assignment (AUTO_INCREMENT / LAST_INSERT_ID). |
| `rand` | Random seed for statement-based replication (undecoded: type and length only). |
| `user_var` | User-defined variable assignment (undecoded). |
| `begin_load_query` | Bulk load data carried outside the statement stream (undecoded). |
| `execute_load_query` | Bulk load execution marker (undecoded). |
| `heartbeat` | Replication heartbeat (undecoded; includes code 41). |
| `ignorable` | Event that readers that do not handle it may safely ignore (undecoded). |
| `transaction_context` | Two-phase commit transaction context (undecoded). |
| `view_change` | Group replication view change (undecoded). |
| `xa_prepare` | XA transaction prepare (undecoded). |
| `transaction_payload` | Compressed transaction payload (WL#3549, MySQL 8); decoded with safe decompression limits. |
| `unknown` | Event type this version does not name (including MariaDB-specific 160+ codes and the pre-GA row-event codes 20–22). |

Unknown values also fail at argument parsing (exit code 2); the error message lists every valid value:

```text
error: invalid value 'bogus' for '--events <EVENTS>': unknown event type; valid values: format_description, table_map, write_rows, update_rows, delete_rows, partial_update_rows, query, xid, gtid, anonymous_gtid, previous_gtids, rotate, stop, rows_query, incident, intvar, rand, user_var, begin_load_query, execute_load_query, heartbeat, ignorable, transaction_context, view_change, xa_prepare, transaction_payload, unknown
```

A `--table` value must split at the first `.` into a non-empty database and table (for example `app.orders`); otherwise it fails (exit code 2): `invalid --table value: expected database.table`.

## Common examples

```sh
# Multiple files, event types and tables
./target/release/binlog-inspect mysql-bin.000001 mysql-bin.000002 --events write_rows,update_rows --table app.orders --table app.users --output changes.jsonl
# Human-readable summaries only
./target/release/binlog-inspect mysql-bin.000001 --events query,xid --format text
# Read from standard input
cat mysql-bin.000001 | ./target/release/binlog-inspect - --events xid
# A byte-offset window (start inclusive, stop exclusive)
./target/release/binlog-inspect mysql-bin.000001 --start-position 4 --stop-position 1073741824
# A timestamp window and an exact GTID
./target/release/binlog-inspect mysql-bin.000001 --start-datetime "2026-01-01 00:00:00" --include-gtid 3E11FA47-71CA-11E1-9E33-C80AA9429562:23
# One JSON statistics object instead of event lines
./target/release/binlog-inspect mysql-bin.000001 --stats
# Stream the inner events of compressed transaction payloads (JSONL only)
./target/release/binlog-inspect mysql-bin.000001 --stream-payload-events
# Shell completions (bash, elvish, fish, powershell, zsh)
./target/release/binlog-inspect --completions zsh > ~/.zfunc/_binlog-inspect
# Requires a build with the remote feature
./target/release/binlog-inspect --url https://example.com/mysql-bin.000001 --format csv --output rows.csv
```

## Exit codes

| Exit code | Meaning |
| --- | --- |
| `0` | Success: every input was fully parsed. |
| `1` | Hard error: a file could not be opened, the file header is invalid, the output target already exists, or the first parse error under `--strict`; processing stops immediately and no output file is produced. |
| `2` | CLI usage error: clap argument validation failed (for example an unknown `--events` value or a `--table` without `.`). |
| `3` | Partial parse failure: in the default (non-`--strict`) mode a parse error stops the current file while remaining files are still processed; errors are summarized per file (path and offset) on stderr. |

`--strict` means the first error on any input aborts everything (exit code 1); without it an error only ends the current file. On exit code 3 the output contains the successfully parsed prefix of each file (intentional, useful for triage); an `--output` file is published normally — delete it if it is not wanted. Hard errors (exit code 1) leave no output file behind.

```text
error: the following binlogs could not be fully parsed:
  mysql-bin.000001: binlog error at offset 31: invalid or oversized event
```

## Output formats

- `jsonl`: one JSON object per matching event. Output from multiple inputs does not include source filenames; run each input separately if attribution is needed.
- `text`: one event per line, formatted as `{timestamp} {event_type} server={server_id} pos={log_pos} {payload JSON}`.
- `csv`: header `timestamp,event_type,database,table,before,after`. Decoded row events (`kind` of `rows`) produce one record per row change, and `partial_update_rows` produces one record per row (the full before image and the diff-applied after image, an absent image as JSON `null`); row events without a resolved table map and all non-row events produce no records. Image fields contain CSV-escaped JSON strings.

### Real output samples

The samples below were produced from a synthetic binlog built from the repository's test fixture bytes (not real data): five consecutive events — a GTID (`uuid:gno`), a Query (`SELECT 1`), a Table Map (`app.t`, one `LONG` column), a Write Rows (value `42`) and an XID (`123`); the timestamp is fixed at `1700000000`, the server ID is 7, and the output is the actual result of `binlog-inspect sample.binlog`.

`--format jsonl` (default):

```jsonl
{"offset":4,"timestamp":1700000000,"event_type":"gtid","event_type_code":33,"server_id":7,"event_size":44,"log_pos":48,"payload":{"kind":"gtid","gtid":"11111111-1111-1111-1111-111111111111:1","tag":null}}
{"offset":48,"timestamp":1700000000,"event_type":"query","event_type_code":2,"server_id":7,"event_size":44,"log_pos":92,"payload":{"kind":"query","database":"app","sql":"SELECT 1"}}
{"offset":92,"timestamp":1700000000,"event_type":"table_map","event_type_code":19,"server_id":7,"event_size":39,"log_pos":131,"payload":{"kind":"table_map","table_id":1,"database":"app","table":"t","column_count":1}}
{"offset":131,"timestamp":1700000000,"event_type":"write_rows","event_type_code":30,"server_id":7,"event_size":36,"log_pos":167,"payload":{"kind":"rows","table_id":1,"database":"app","table":"t","changes":[{"before":null,"after":{"columns":[{"index":0,"name":"@0","mysql_type":"LONG","signedness":"unknown","value":{"type":"int","value":42}}]}}]}}
{"offset":167,"timestamp":1700000000,"event_type":"xid","event_type_code":16,"server_id":7,"event_size":27,"log_pos":194,"payload":{"kind":"xid","xid":123}}
```

`--format text`:

```text
1700000000 gtid server=7 pos=48 {"kind":"gtid","gtid":"11111111-1111-1111-1111-111111111111:1","tag":null}
1700000000 query server=7 pos=92 {"kind":"query","database":"app","sql":"SELECT 1"}
1700000000 table_map server=7 pos=131 {"kind":"table_map","table_id":1,"database":"app","table":"t","column_count":1}
1700000000 write_rows server=7 pos=167 {"kind":"rows","table_id":1,"database":"app","table":"t","changes":[{"before":null,"after":{"columns":[{"index":0,"name":"@0","mysql_type":"LONG","signedness":"unknown","value":{"type":"int","value":42}}]}}]}
1700000000 xid server=7 pos=194 {"kind":"xid","xid":123}
```

`--format csv` (only row events produce records):

```csv
timestamp,event_type,database,table,before,after
1700000000,"write_rows","app","t","null","{""columns"":[{""index"":0,""name"":""@0"",""mysql_type"":""LONG"",""signedness"":""unknown"",""value"":{""type"":""int"",""value"":42}}]}"
```

Reading the same file from standard input (filtered with `--events xid`):

```jsonl
{"offset":167,"timestamp":1700000000,"event_type":"xid","event_type_code":16,"server_id":7,"event_size":27,"log_pos":194,"payload":{"kind":"xid","xid":123}}
```

The column name `@0` in the samples is a generated name: the synthetic table map carries no column-name metadata, while real binlogs usually do.

## Data model

Common fields of every JSON object:

| Field | Type | Description |
| --- | --- | --- |
| `offset` | integer | Byte offset of the event header within the file. |
| `timestamp` | integer | Header timestamp (Unix seconds). |
| `event_type` | string | Canonical event type (snake_case; same values as `--events`). |
| `event_type_code` | integer | Raw MySQL event type number. |
| `server_id` | integer | Originating server ID. |
| `event_size` | integer | Total event size including the header. |
| `log_pos` | integer | Position of the next event as recorded in the header. |
| `payload` | object | Decoded event content; `kind` identifies it. |

### Payload fields per payload.kind

| `payload.kind` | Appears with `event_type` | Fields |
| --- | --- | --- |
| `format_description` | `format_description` | `server_version`: string, truncated at the first NUL. |
| `table_map` | `table_map` | `table_id`, `database`, `table` (strings), `column_count`: integer. |
| `rows` | `write_rows` / `update_rows` / `delete_rows` | `table_id`: integer; `database`, `table`: strings; `changes`: array, one `{"before": image or null, "after": image or null}` per row. A write normally has only an `after` image, a delete only a `before` image, and an update both. |
| `partial_update_rows` | `partial_update_rows` | `table_id`, `database`, `table`; `before`: array, one full row image or `null` (when the image is absent) per row; `after`: array, one row image or `null` per row, with the WL#2955 JSON diffs applied against the before values — an applied JSON column is a full document, an unappliable one is a `partial_json` value preserving the diffs and the reason. |
| `unresolved` | `write_rows` / `update_rows` / `delete_rows` / `partial_update_rows` (no table map) | `table_id`: integer. |
| `query` | `query` | `database`, `sql`: strings. |
| `xid` | `xid` | `xid`: integer. |
| `gtid` | `gtid` / `anonymous_gtid` | `gtid`: string, formatted as `uuid:gno` (untagged), `uuid:tag:gno` (tagged, MySQL 8.4+) or `ANONYMOUS` (anonymous transaction); `tag`: string or `null`. |
| `previous_gtids` | `previous_gtids` | `gtid_set`: string, a mysqlbinlog-style set rendering (`uuid[:tag]:interval`, SIDs separated by commas). |
| `rotate` | `rotate` | `next_file`: string; `position`: integer. |
| `stop` | `stop` | No fields (empty object `{}`). |
| `rows_query` | `rows_query` | `sql`: string. |
| `incident` | `incident` | `incident_type`: string (for example `INCIDENT_LOST_EVENTS`; unrecognized codes render as `UNKNOWN(n)`); `message`: string. |
| `intvar` | `intvar` | `var_type`: string (`INVALID_INT_EVENT` / `LAST_INSERT_ID_EVENT` / `INSERT_ID_EVENT`); `value`: integer. |
| `transaction_payload` | `transaction_payload` | `compression`: string (`NONE` or `ZSTD`); `uncompressed_size`: integer as declared in the payload header (`0` for `NONE`); `events`: array of full event objects (same shape as top-level events) whose `offset` counts from the start of the decompressed stream and whose `timestamp`/`server_id` are inherited from the compressed event's header. With `--stream-payload-events` the JSONL shape differs: `events` is omitted and `streamed: true` is added (see [Streaming compressed transactions](#streaming-compressed-transactions)). |
| `unknown` | `rand`, `user_var`, `begin_load_query`, `execute_load_query`, `heartbeat`, `ignorable`, `transaction_context`, `view_change`, `xa_prepare`, `unknown`, and all MariaDB-specific types | `raw_len`: integer, length of the retained event data. |

### Row image structure

A row image (the "image" entries in the table above) follows table-column order:

| Field | Type | Description |
| --- | --- | --- |
| `columns` | array | One entry per table column, including columns omitted by a minimal row image. |

Each column (`ColumnValue`):

| Field | Type | Description |
| --- | --- | --- |
| `index` | integer | Zero-based position in the table. |
| `name` | string or `null` | Column name from binlog metadata; `null` or a generated name (such as `@0`) when metadata is missing. |
| `mysql_type` | string or `null` | Canonical MySQL column type name (for example `LONG`); `null` when the image omits the column. |
| `signedness` | `signed` / `unsigned` / `unknown` or `null` | Signedness metadata for numeric columns; `null` for non-numeric ones. `unknown` means the metadata is missing and the underlying decoder uses a signed default, so check the table schema. |
| `value` | object | The value; see below. |

`value.type` values:

| `value.type` | `value.value` shape | Description |
| --- | --- | --- |
| `absent` | no `value.value` key | The column was omitted from this image. |
| `null` | no `value.value` key | SQL NULL. Distinct from `absent`. |
| `bytes` | lowercase hexadecimal string | Binary and character content; no character set is assumed. |
| `int` | signed integer | Signed integer type. |
| `uint` | unsigned integer | Unsigned integer type. |
| `float` / `double` | string | Rendered as strings to preserve non-finite values. |
| `date` | `{year, month, day, hour, minute, second, micros}` | Date/time components, including zero dates. |
| `time` | `{negative, days, hours, minutes, seconds, micros}` | Signed TIME components, possibly exceeding 24 hours. |
| `json` | any JSON | Fully decoded JSON value; MySQL opaque jsonb members (e.g. `NEWDECIMAL` decimals, date/time opaques) render as their text form, other opaque types as `base64:type<id>:<data>` strings. |
| `partial_json` | `{diffs, reason}` | A JSON column whose binlog diff sequence could not be applied: `diffs` preserves every transmitted diff (`path`, `operation` as `replace`/`insert`/`remove`, `value`), `reason` says why (no before value, missing path, invalid operation, …). |

## Filtering

All filters combine with AND. Filtering happens after parsing and cannot bypass parsing errors or affect parser state.

- `--events`: keeps the listed `event_type` values; omit to keep all types.
- `--table`: keeps only matching table-map, row and partial-update events; non-table events such as Query, XID and GTID are excluded, and row events without a table map (`unresolved`) carry no table name so they never match. The value is split at the first `.` into `(database, table)` and compared exactly, without case normalization.
- `--start-position` / `--stop-position`: keep events whose byte offset is `>= start` and `< stop` (start inclusive, stop exclusive). Unlike mysqlbinlog, which stops reading the file at the stop position, later events still stream through the parser; they are just filtered out.
- `--start-datetime` / `--stop-datetime`: keep events whose timestamp is `>= start` and `<= stop` (both ends inclusive; mysqlbinlog's stop-datetime is exclusive — this tool is inclusive, as its help states). Datetimes are parsed at argument time, so files with pre-epoch or zero timestamps simply never match a realistic window.
- `--include-gtid`: exact-match allowlist for `payload.gtid` of GTID events. The UUID part is normalized to lowercase, tags are case-sensitive and must satisfy the MySQL tag rules (1–32 characters, starting with an ASCII lowercase letter or underscore), and GNOs start at 1. Only the GTID event itself is kept — unlike mysqlbinlog's `--include-gtids`, not the whole transaction.

### Statistics mode

`--stats` replaces event output with a single JSON object summarizing the kept events after all inputs:

```json
{"files":1,"events_total":4,"bytes_total":127,"transactions":0,"by_type":{"table_map":1,"write_rows":1,"xid":2},"by_table":{"d.t":1},"errors":0}
```

(The sample is the real output for a synthetic four-event file: XID, table map, write rows, XID.) Counts cover kept events only, so statistics respect every other filter. `files` counts inputs processed, `bytes_total` sums `event_size` over kept events, `transactions` counts GTID payload events including anonymous ones (XID events are not counted), `by_table` counts row changes (write/update/delete rows plus `partial_update_rows` before images) per `database.table`, and `errors` counts partial parse failures (the process still exits 3 and prints the per-file error summary on stderr). `--format` is accepted but ignored in this mode; the JSON object is written to stdout or to the `--output` file as usual.

### Streaming compressed transactions

By default a compressed transaction payload (code 40) is emitted as one nested record whose `events` array carries the decoded inner events. `--stream-payload-events` changes the JSONL output shape for compressed transactions only:

- the payload itself is emitted once as the outer record, with `payload.streamed: true` and **without** the `events` field — the omission distinguishes a streamed payload from a genuinely empty one, which the default mode still renders as `"events":[]`;
- every inner event becomes its own top-level line with the inner event's real fields plus two markers: `parent_offset` (the file offset of the outer payload event) and `inner_index` (zero-based position within the payload, assigned by the CLI in stream order regardless of any filtering).

The flag is JSONL-only: it requires `--format jsonl` (the default) and rejects `--format text`, `--format csv` and `--stats` with a usage error (exit code 2) before any input is opened: `--stream-payload-events requires --format jsonl`, or `--stream-payload-events cannot be combined with --stats` when `--stats` is the conflicting option.

The example below is the real output for a synthetic binlog of one `NONE` payload carrying an inner table map, write row and XID (server id 99, timestamp 555; the inner events have no checksums, per WL#3549):

```jsonl
{"offset":4,"timestamp":555,"event_type":"format_description","event_type_code":15,"server_id":99,"event_size":121,"log_pos":0,"payload":{"kind":"format_description","server_version":"8.0.30"}}
{"offset":125,"timestamp":555,"event_type":"transaction_payload","event_type_code":40,"server_id":99,"event_size":133,"log_pos":0,"payload":{"kind":"transaction_payload","compression":"NONE","uncompressed_size":0,"streamed":true}}
{"offset":0,"timestamp":555,"event_type":"table_map","event_type_code":19,"server_id":99,"event_size":38,"log_pos":38,"payload":{"kind":"table_map","table_id":5,"database":"db","table":"t","column_count":1},"parent_offset":125,"inner_index":0}
{"offset":38,"timestamp":555,"event_type":"write_rows","event_type_code":30,"server_id":99,"event_size":36,"log_pos":36,"payload":{"kind":"rows","table_id":5,"database":"db","table":"t","changes":[{"before":null,"after":{"columns":[{"index":0,"name":"@0","mysql_type":"LONG","signedness":"unknown","value":{"type":"int","value":42}}]}}]},"parent_offset":125,"inner_index":1}
{"offset":74,"timestamp":555,"event_type":"xid","event_type_code":16,"server_id":99,"event_size":27,"log_pos":27,"payload":{"kind":"xid","xid":77},"parent_offset":125,"inner_index":2}
```

In default mode (without the flag) the same file still emits one nested record, byte for byte as before:

```jsonl
{"offset":125,"timestamp":555,"event_type":"transaction_payload","event_type_code":40,"server_id":99,"event_size":133,"log_pos":0,"payload":{"kind":"transaction_payload","compression":"NONE","uncompressed_size":0,"events":[{"offset":0,"timestamp":555,"event_type":"table_map","event_type_code":19,"server_id":99,"event_size":38,"log_pos":38,"payload":{"kind":"table_map","table_id":5,"database":"db","table":"t","column_count":1}},{"offset":38,"timestamp":555,"event_type":"write_rows","event_type_code":30,"server_id":99,"event_size":36,"log_pos":36,"payload":{"kind":"rows","table_id":5,"database":"db","table":"t","changes":[{"before":null,"after":{"columns":[{"index":0,"name":"@0","mysql_type":"LONG","signedness":"unknown","value":{"type":"int","value":42}}]}}]}},{"offset":74,"timestamp":555,"event_type":"xid","event_type_code":16,"server_id":99,"event_size":27,"log_pos":27,"payload":{"kind":"xid","xid":77}}]}}
```

Filters evaluate each emitted line as its own event: `--events`, `--table`, `--include-gtid` and the datetime bounds evaluate every inner line individually, so `--table db.t` and `--include-gtid` now match inside payloads (in the default mode the filters only ever see the payload record). The position bounds `--start-position`/`--stop-position` gate only the outer payload event: an inner event's `offset` counts from the start of the decompressed stream, not the file, so a position window would be meaningless for an inner line and is not applied to one.

Exit codes are unchanged (0/1/2/3). Because inner events are written as they are decoded, the output is intentionally partial on failure: the lines emitted before an error stay written, and a payload that fails mid-decode leaves the streamed record plus any inner lines already emitted behind (in the default mode a failing payload emits nothing). On exit code 3 an `--output` file is published with that prefix as usual; under `--strict` the process aborts with exit code 1 and the `--output` temporary file is deleted as today. `--max-inner-events` is accepted but has no effect in this mode: streaming never buffers a payload — each inner event is written before the next is decoded, so memory stays bounded by the writer's backpressure instead of the inner-event limit.

## Errors, input and safety

Raw events are read one at a time, with a 64 MiB size cap (adjustable with `--max-event-size`, hard limit 1 GiB). Decoded row images, shared table maps, and collected transaction children use additional memory. Plaintext files begin with `FE 62 69 6E`; encrypted files (`FD 62 69 6E`) are explicitly rejected with a hint to obtain plaintext through the MySQL server using `mysqlbinlog --read-from-remote-server`, taking care to protect the transfer and copy. HTTP(S) downloads are first written to an automatically cleaned temporary file and require sufficient disk space; a download is aborted once it exceeds `--max-download-size` (default 4 GiB). Redirects from an HTTPS URL cannot downgrade to HTTP. Downloading does not decrypt data.

Compressed transaction payloads (code 40) are decoded safely: the compression header is validated before the underlying library parses it (unknown algorithms are a clean error), decompression streams and is bounded (a declaration above 1 GiB is rejected outright, and decompressed output beyond the declared size plus a small slack is rejected), and inner events are pre-validated like outer ones. Inner events that would rewrite parser state (a nested format description, a rotate or another compressed payload) are rejected.

Framing (event sizes, checksums) and decoding errors are reported with the file offset: the SID count declared by previous-GTIDs headers and table-map optional metadata (including ENUM/SET variant counts) are bounds-checked before the underlying decoder runs, so hostile input produces an error instead of a crash. A CRC32 checksum mismatch is an error too. Errors are layered as described in [Exit codes](#exit-codes).

Unknown events retain their type code and `raw_len`; the `previous_gtids` event that every standard MySQL 5.7+/8.0 binlog contains is classified normally. These cases do not necessarily cause a nonzero exit, so success does not mean all content was decoded. Older versions, server variants and all types have not been comprehensively validated.

When the server sets `binlog_row_value_options=PARTIAL_JSON`, table maps carry optional metadata types (14/15) and `partial_update_rows` after images carry JSON diff sequences; both are supported — the metadata is accepted (and stripped for the underlying library after checksum verification), and the diffs are applied against the before image, with unappliable ones preserved as `partial_json` values.

JSON column values are decoded under resource limits: a value nested deeper than MySQL's 100-container limit fails the event with a `jsonb nesting depth` error carrying the file offset, and jsonb decoding is likewise rejected with `jsonb decoding exceeds the node budget of 1000000 nodes` once a hostile document would expand beyond one million decoded nodes; the rows events around those values share a per-event budget (16× the event's wire size, capped at 4,000,000 nodes) reported as `jsonb decoding in this event exceeds the per-event node budget of N nodes`, and NEWDECIMAL column metadata and packed values are validated against the server ranges with `table map column metadata` / `malformed NEWDECIMAL value` errors.

Double-quoted member names in diff paths use JSON string decoding, including `\f` and UTF-16 surrogate pairs such as `\uD83D\uDE00`. Invalid escapes produce a `partial_json` value with the original diffs and an error reason.

`--output` does not overwrite files, but shell `>` redirection is controlled by the shell and can overwrite its target.

## Differences from mysqlbinlog

- Different positioning: this tool is an offline plaintext binlog inspector; it does not implement the MySQL server protocol and does not decrypt. Use `mysqlbinlog --read-from-remote-server` against the server to obtain plaintext.
- Machine-oriented output: JSON Lines / CSV with one record per event, and row images that distinguish absent columns from SQL NULL; suitable for piping and scripting rather than mysqlbinlog's SQL replay output.
- Feature subset: range filters are simpler (position windows filter rather than stop reading, datetime bounds are inclusive on both ends, and GTID selection is exact-match per event rather than per transaction), there is no replay-statement generation, Rotate is not followed, and transactions inside a compressed payload are not decompressed into replayable SQL.
- Verification behavior: CRC32 checksums are verified per event, and hostile event headers and table-map metadata are pre-validated fail-closed; `partial_update_rows` decodes the before image and applies the JSON-diff after image against it.

## Use as a Rust library

In another project's `Cargo.toml`, reference the source using the appropriate path:

```toml
[dependencies]
binlog-inspect = "0.4"        # or { path = "../binlog-inspect" } for a checkout
serde_json = "1"
```

The parser accepts any `Read` input, including a file, standard input or an in-memory buffer. Its default raw-event size cap is 64 MiB. The following example uses the collecting iterator. See the incremental visitor section for per-child delivery from compressed transactions.

```rust,no_run
use binlog_inspect::{event::{EventPayload, EventType}, parser::BinlogParser};
use std::io::Cursor;

// Build a minimal synthetic binlog: the 4-byte magic followed by one XID
// event (a 19-byte event header plus the 8-byte XID body).
fn xid_event(xid: u64) -> Vec<u8> {
    let size = 19u32 + 8;
    let mut event = Vec::new();
    event.extend(1u32.to_le_bytes()); // timestamp
    event.push(16); // XID_EVENT
    event.extend(7u32.to_le_bytes()); // server id
    event.extend(size.to_le_bytes());
    event.extend((4 + size).to_le_bytes()); // log_pos
    event.extend(0u16.to_le_bytes()); // flags
    event.extend(xid.to_le_bytes());
    event
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut bytes = b"\xfebin".to_vec();
    bytes.extend(xid_event(42));

    let mut parser = BinlogParser::from_reader(Cursor::new(bytes))?;
    for result in parser.events() {
        let event = result?;
        assert_eq!(event.event_type, EventType::Xid);
        println!("{}", serde_json::to_string(&event)?);
        if let EventPayload::Xid { xid } = event.payload {
            assert_eq!(xid, 42);
        }
    }
    Ok(())
}
```

Key points:

- `parser::BinlogParser`: `open` (local file, validates the magic and rejects encrypted headers), `from_reader` (any stream), `with_max_event_size` (override the 64 MiB default); `events()` iteration stops at the first error.
- The `event` module defines the output model; every type implements `Serialize` + `Deserialize` (`CellValue::Bytes` serializes to a lowercase hexadecimal string and deserialization expects the same form). `EventType::as_str` gives the snake_case name used in JSON, and `from_raw` maps raw type codes.
- `filter::EventFilter`: combined filtering with `kinds: HashSet<EventType>`, `tables: HashSet<(String, String)>`, `ranges: RangeFilter` (position and datetime windows) and `gtids: HashSet<String>` (exact-match GTID allowlist); `keep(&event)` decides.
- The `formatter` module: the `Formatter` trait writes to a `&mut dyn Write` and returns `Result<bool, FormatterError>` (whether the event produced output); `JsonLinesFormatter`, `TextFormatter` and `CsvFormatter` are provided (`header()` returns the CSV header).

Network downloading is implemented in the CLI and is not a public library API. See [execution and validation](../EXECUTION.md) for development checks and the scope of real-sample validation, and [design](../DESIGN.md) for further details.

Raw `VAR_STRING` and `TYPED_ARRAY` table-map columns return an explicit unsupported-type error. Their metadata representation in the current dependency cannot be decoded reliably. Other column metadata must include the complete type-specific byte span before rows are decoded.

### Incremental compressed-transaction inspection

The unreleased source checkout provides `BinlogParser::visit_events` for consuming inner events individually. `VisitEvent::TransactionPayloadStart` provides outer coordinates and compression metadata, `VisitEvent::Event` provides a borrowed event with an optional `parent_offset`, and `VisitEvent::TransactionPayloadEnd` confirms successful decoding of the complete payload. Inner offsets are relative to the decompressed stream.

The callback returns `io::Result<ControlFlow<()>>`. `Continue(())` processes the next event and `Break(())` ends inspection. Callback errors, parsing errors and callback panics also terminate the parser. Previously delivered callbacks remain observable if decoding fails later, so transaction-atomic consumers should stage their changes until the matching end notification.

Memory includes the outer raw payload, the current decoded inner event, and shared table maps. The `events()` iterator aggregates transaction children into the existing nested event model; the CLI offers the same per-child delivery through `--stream-payload-events` (see [Streaming compressed transactions](#streaming-compressed-transactions)).
