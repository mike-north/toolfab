/**
 * Type shim for `@api-extractor-tools/eslint-plugin` 0.1.1, whose published declarations import
 * `@typescript-eslint/utils/dist/ts-eslint`, a path that package's exports map does not expose, so
 * they fail to type-check under NodeNext resolution. The root tsconfig maps the package name here
 * for type checking only; ESLint loads the real package at run time. Remove the shim and the
 * `paths` entry once the plugin publishes declarations that resolve.
 */
import type { ESLint } from "eslint";

declare const plugin: ESLint.Plugin;
export default plugin;
