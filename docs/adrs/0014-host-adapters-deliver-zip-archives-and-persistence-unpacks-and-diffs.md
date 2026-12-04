# ADR 0014: Host Adapters Deliver Zip Archives and Persistence Unpacks and Diffs

## Date

2026-12-04

## Context

Each supported host represents a [[Change]] differently: Azure DevOps serves repository snapshots as root-relative zip
archives, GitHub serves zipballs wrapped in a single `<owner>-<repo>-<sha>/` top-level directory, and local git
repositories live on the local filesystem. Computing diffs inside host adapters duplicates [[Surface]] generation across
every [[External system]] and forces host-specific workarounds when archive layouts diverge.

## Decisions

1. **Host adapters deliver base and head zip archives and never compute diffs.** Every host adapter supplies the base
   and head snapshots of a [[Change]] as opaque archive [[Domain object]]s without creating session directories, writing
   a [[Checkout]], or computing a [[Surface]].

2. **The canonical unpacked layout is a root-relative working tree matching a git checkout.** Unpacked entries use
   POSIX paths relative to the repository root with no leading slash, no backslashes, no parent-directory traversal,
   and no `.git` directory or history.

3. **Archive layout is declared explicitly at the host [[Perimeter]], never guessed heuristically.** Local git and Azure
   DevOps produce root-relative zip entries directly. When the GitHub adapter is implemented, its zipballs declare a
   single-prefix variant so the unpacker strips exactly one shared top-level segment during the single unzip pass,
   avoiding both re-zipping in adapters and heuristic stripping that would corrupt repositories whose only root entry
   is a single folder.

4. **Unpacking, safety checks, and diffing happen once in host-agnostic disk persistence.** One unpacker validates every
   archive path against traversal, strips `.git` metadata, writes the head [[Checkout]] to the session directory, and
   computes the [[Surface]] by diffing base against head.

5. **The plain git adapter reads local repositories directly from the filesystem without mutating them.** Local git
   access uses pure-JavaScript filesystem reads against the source repository rather than HTTP transport or shelling
   out to a git binary.
