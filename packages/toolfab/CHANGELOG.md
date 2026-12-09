# toolfab

## 0.2.0

### Minor Changes

- [#35](https://github.com/mike-north/toolfab/pull/35) [`68a3cd1`](https://github.com/mike-north/toolfab/commit/68a3cd1bcc3abc76753ce3540b8458b4461fe747) Thanks [@mike-north](https://github.com/mike-north)! - Add `toolfab draft <name>`, which creates or updates a draft's registry entry and writes a skeleton script to staging, and `toolfab check "<command>"`, which says whether the hook would redirect a command and to which tool.

### Patch Changes

- [#35](https://github.com/mike-north/toolfab/pull/35) [`648d0dc`](https://github.com/mike-north/toolfab/commit/648d0dc4978918eeab61fcb18e7ddc932b69c2d0) Thanks [@mike-north](https://github.com/mike-north)! - Warn on stderr when the CLI runs on a Node.js version older than 24, the supported minimum.

- [#35](https://github.com/mike-north/toolfab/pull/35) [`5aa8211`](https://github.com/mike-north/toolfab/commit/5aa82118494e88295fc7009b467cc9f496f3a9df) Thanks [@mike-north](https://github.com/mike-north)! - Explain in `toolfab lint` output what the check covers and what it does not, mark a pass as limited when shellcheck or `bash -n` could not run, and name installers for shellcheck on Linux as well as macOS.

- [#35](https://github.com/mike-north/toolfab/pull/35) [`76c73d8`](https://github.com/mike-north/toolfab/commit/76c73d83778746a2ec57afe39582ae6a720a7fd2) Thanks [@mike-north](https://github.com/mike-north)! - Rewrite the package README for people installing the CLI, with working links.

## 0.1.1

### Patch Changes

- [#25](https://github.com/mike-north/toolfab/pull/25) [`bb78343`](https://github.com/mike-north/toolfab/commit/bb783432711a1ee096d64b227b6536287a3d6638) Thanks [@mike-north](https://github.com/mike-north)! - Node.js 24 or later is supported.

- [#31](https://github.com/mike-north/toolfab/pull/31) [`5f46bee`](https://github.com/mike-north/toolfab/commit/5f46bee6602488bfae1434c1ba30202f9caeae16) Thanks [@mike-north](https://github.com/mike-north)! - The package is published as `toolfab`.

- [#23](https://github.com/mike-north/toolfab/pull/23) [`45dde8c`](https://github.com/mike-north/toolfab/commit/45dde8c9f2b98f6876dc458f9965c8212f0a632b) Thanks [@mike-north](https://github.com/mike-north)! - Check proposed Node scripts with Node syntax parsing and reject unsupported interpreters before approval.
