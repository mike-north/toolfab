#!/usr/bin/env node
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/constants.js
var require_constants = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/constants.js"(exports, module) {
    "use strict";
    var WIN_SLASH = "\\\\/";
    var WIN_NO_SLASH = `[^${WIN_SLASH}]`;
    var DEFAULT_MAX_EXTGLOB_RECURSION = 0;
    var DOT_LITERAL = "\\.";
    var PLUS_LITERAL = "\\+";
    var QMARK_LITERAL = "\\?";
    var SLASH_LITERAL = "\\/";
    var ONE_CHAR = "(?=.)";
    var QMARK = "[^/]";
    var END_ANCHOR = `(?:${SLASH_LITERAL}|$)`;
    var START_ANCHOR = `(?:^|${SLASH_LITERAL})`;
    var DOTS_SLASH = `${DOT_LITERAL}{1,2}${END_ANCHOR}`;
    var NO_DOT = `(?!${DOT_LITERAL})`;
    var NO_DOTS = `(?!${START_ANCHOR}${DOTS_SLASH})`;
    var NO_DOT_SLASH = `(?!${DOT_LITERAL}{0,1}${END_ANCHOR})`;
    var NO_DOTS_SLASH = `(?!${DOTS_SLASH})`;
    var QMARK_NO_DOT = `[^.${SLASH_LITERAL}]`;
    var STAR = `${QMARK}*?`;
    var SEP = "/";
    var POSIX_CHARS = {
      DOT_LITERAL,
      PLUS_LITERAL,
      QMARK_LITERAL,
      SLASH_LITERAL,
      ONE_CHAR,
      QMARK,
      END_ANCHOR,
      DOTS_SLASH,
      NO_DOT,
      NO_DOTS,
      NO_DOT_SLASH,
      NO_DOTS_SLASH,
      QMARK_NO_DOT,
      STAR,
      START_ANCHOR,
      SEP
    };
    var WINDOWS_CHARS = {
      ...POSIX_CHARS,
      SLASH_LITERAL: `[${WIN_SLASH}]`,
      QMARK: WIN_NO_SLASH,
      STAR: `${WIN_NO_SLASH}*?`,
      DOTS_SLASH: `${DOT_LITERAL}{1,2}(?:[${WIN_SLASH}]|$)`,
      NO_DOT: `(?!${DOT_LITERAL})`,
      NO_DOTS: `(?!(?:^|[${WIN_SLASH}])${DOT_LITERAL}{1,2}(?:[${WIN_SLASH}]|$))`,
      NO_DOT_SLASH: `(?!${DOT_LITERAL}{0,1}(?:[${WIN_SLASH}]|$))`,
      NO_DOTS_SLASH: `(?!${DOT_LITERAL}{1,2}(?:[${WIN_SLASH}]|$))`,
      QMARK_NO_DOT: `[^.${WIN_SLASH}]`,
      START_ANCHOR: `(?:^|[${WIN_SLASH}])`,
      END_ANCHOR: `(?:[${WIN_SLASH}]|$)`,
      SEP: "\\"
    };
    var POSIX_REGEX_SOURCE = {
      __proto__: null,
      alnum: "a-zA-Z0-9",
      alpha: "a-zA-Z",
      ascii: "\\x00-\\x7F",
      blank: " \\t",
      cntrl: "\\x00-\\x1F\\x7F",
      digit: "0-9",
      graph: "\\x21-\\x7E",
      lower: "a-z",
      print: "\\x20-\\x7E ",
      punct: "\\-!\"#$%&'()\\*+,./:;<=>?@[\\]^_`{|}~",
      space: " \\t\\r\\n\\v\\f",
      upper: "A-Z",
      word: "A-Za-z0-9_",
      xdigit: "A-Fa-f0-9"
    };
    module.exports = {
      DEFAULT_MAX_EXTGLOB_RECURSION,
      MAX_LENGTH: 1024 * 64,
      POSIX_REGEX_SOURCE,
      // regular expressions
      REGEX_BACKSLASH: /\\(?![*+?^${}(|)[\]])/g,
      REGEX_NON_SPECIAL_CHARS: /^[^@![\].,$*+?^{}()|\\/]+/,
      REGEX_SPECIAL_CHARS: /[-*+?.^${}(|)[\]]/,
      REGEX_SPECIAL_CHARS_BACKREF: /(\\?)((\W)(\3*))/g,
      REGEX_SPECIAL_CHARS_GLOBAL: /([-*+?.^${}(|)[\]])/g,
      REGEX_REMOVE_BACKSLASH: /(?:\[.*?[^\\]\]|\\(?=.))/g,
      // Replace globs with equivalent patterns to reduce parsing time.
      REPLACEMENTS: {
        __proto__: null,
        "***": "*",
        "**/**": "**",
        "**/**/**": "**"
      },
      // Digits
      CHAR_0: 48,
      /* 0 */
      CHAR_9: 57,
      /* 9 */
      // Alphabet chars.
      CHAR_UPPERCASE_A: 65,
      /* A */
      CHAR_LOWERCASE_A: 97,
      /* a */
      CHAR_UPPERCASE_Z: 90,
      /* Z */
      CHAR_LOWERCASE_Z: 122,
      /* z */
      CHAR_LEFT_PARENTHESES: 40,
      /* ( */
      CHAR_RIGHT_PARENTHESES: 41,
      /* ) */
      CHAR_ASTERISK: 42,
      /* * */
      // Non-alphabetic chars.
      CHAR_AMPERSAND: 38,
      /* & */
      CHAR_AT: 64,
      /* @ */
      CHAR_BACKWARD_SLASH: 92,
      /* \ */
      CHAR_CARRIAGE_RETURN: 13,
      /* \r */
      CHAR_CIRCUMFLEX_ACCENT: 94,
      /* ^ */
      CHAR_COLON: 58,
      /* : */
      CHAR_COMMA: 44,
      /* , */
      CHAR_DOT: 46,
      /* . */
      CHAR_DOUBLE_QUOTE: 34,
      /* " */
      CHAR_EQUAL: 61,
      /* = */
      CHAR_EXCLAMATION_MARK: 33,
      /* ! */
      CHAR_FORM_FEED: 12,
      /* \f */
      CHAR_FORWARD_SLASH: 47,
      /* / */
      CHAR_GRAVE_ACCENT: 96,
      /* ` */
      CHAR_HASH: 35,
      /* # */
      CHAR_HYPHEN_MINUS: 45,
      /* - */
      CHAR_LEFT_ANGLE_BRACKET: 60,
      /* < */
      CHAR_LEFT_CURLY_BRACE: 123,
      /* { */
      CHAR_LEFT_SQUARE_BRACKET: 91,
      /* [ */
      CHAR_LINE_FEED: 10,
      /* \n */
      CHAR_NO_BREAK_SPACE: 160,
      /* \u00A0 */
      CHAR_PERCENT: 37,
      /* % */
      CHAR_PLUS: 43,
      /* + */
      CHAR_QUESTION_MARK: 63,
      /* ? */
      CHAR_RIGHT_ANGLE_BRACKET: 62,
      /* > */
      CHAR_RIGHT_CURLY_BRACE: 125,
      /* } */
      CHAR_RIGHT_SQUARE_BRACKET: 93,
      /* ] */
      CHAR_SEMICOLON: 59,
      /* ; */
      CHAR_SINGLE_QUOTE: 39,
      /* ' */
      CHAR_SPACE: 32,
      /*   */
      CHAR_TAB: 9,
      /* \t */
      CHAR_UNDERSCORE: 95,
      /* _ */
      CHAR_VERTICAL_LINE: 124,
      /* | */
      CHAR_ZERO_WIDTH_NOBREAK_SPACE: 65279,
      /* \uFEFF */
      /**
       * Create EXTGLOB_CHARS
       */
      extglobChars(chars) {
        return {
          "!": { type: "negate", open: "(?:(?!(?:", close: `))${chars.STAR})` },
          "?": { type: "qmark", open: "(?:", close: ")?" },
          "+": { type: "plus", open: "(?:", close: ")+" },
          "*": { type: "star", open: "(?:", close: ")*" },
          "@": { type: "at", open: "(?:", close: ")" }
        };
      },
      /**
       * Create GLOB_CHARS
       */
      globChars(win322) {
        return win322 === true ? WINDOWS_CHARS : POSIX_CHARS;
      }
    };
  }
});

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/utils.js
var require_utils = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/utils.js"(exports) {
    "use strict";
    var {
      REGEX_BACKSLASH,
      REGEX_REMOVE_BACKSLASH,
      REGEX_SPECIAL_CHARS,
      REGEX_SPECIAL_CHARS_GLOBAL
    } = require_constants();
    exports.isObject = (val) => val !== null && typeof val === "object" && !Array.isArray(val);
    exports.hasRegexChars = (str) => REGEX_SPECIAL_CHARS.test(str);
    exports.isRegexChar = (str) => str.length === 1 && exports.hasRegexChars(str);
    exports.escapeRegex = (str) => str.replace(REGEX_SPECIAL_CHARS_GLOBAL, "\\$1");
    exports.toPosixSlashes = (str) => str.replace(REGEX_BACKSLASH, "/");
    exports.isWindows = () => {
      if (typeof navigator !== "undefined" && navigator.platform) {
        const platform = navigator.platform.toLowerCase();
        return platform === "win32" || platform === "windows";
      }
      if (typeof process !== "undefined" && process.platform) {
        return process.platform === "win32";
      }
      return false;
    };
    exports.removeBackslashes = (str) => {
      return str.replace(REGEX_REMOVE_BACKSLASH, (match) => {
        return match === "\\" ? "" : match;
      });
    };
    exports.escapeLast = (input, char, lastIdx) => {
      const idx = input.lastIndexOf(char, lastIdx);
      if (idx === -1) return input;
      if (input[idx - 1] === "\\") return exports.escapeLast(input, char, idx - 1);
      return `${input.slice(0, idx)}\\${input.slice(idx)}`;
    };
    exports.removePrefix = (input, state = {}) => {
      let output = input;
      if (output.startsWith("./")) {
        output = output.slice(2);
        state.prefix = "./";
      }
      return output;
    };
    exports.wrapOutput = (input, state = {}, options = {}) => {
      const prepend = options.contains ? "" : "^";
      const append2 = options.contains ? "" : "$";
      let output = `${prepend}(?:${input})${append2}`;
      if (state.negated === true) {
        output = `(?:^(?!${output}).*$)`;
      }
      return output;
    };
    exports.basename = (path2, { windows } = {}) => {
      const segs = path2.split(windows ? /[\\/]/ : "/");
      const last = segs[segs.length - 1];
      if (last === "") {
        return segs[segs.length - 2];
      }
      return last;
    };
  }
});

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/scan.js
var require_scan = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/scan.js"(exports, module) {
    "use strict";
    var utils = require_utils();
    var {
      CHAR_ASTERISK,
      /* * */
      CHAR_AT,
      /* @ */
      CHAR_BACKWARD_SLASH,
      /* \ */
      CHAR_COMMA,
      /* , */
      CHAR_DOT,
      /* . */
      CHAR_EXCLAMATION_MARK,
      /* ! */
      CHAR_FORWARD_SLASH,
      /* / */
      CHAR_LEFT_CURLY_BRACE,
      /* { */
      CHAR_LEFT_PARENTHESES,
      /* ( */
      CHAR_LEFT_SQUARE_BRACKET,
      /* [ */
      CHAR_PLUS,
      /* + */
      CHAR_QUESTION_MARK,
      /* ? */
      CHAR_RIGHT_CURLY_BRACE,
      /* } */
      CHAR_RIGHT_PARENTHESES,
      /* ) */
      CHAR_RIGHT_SQUARE_BRACKET
      /* ] */
    } = require_constants();
    var isPathSeparator = (code) => {
      return code === CHAR_FORWARD_SLASH || code === CHAR_BACKWARD_SLASH;
    };
    var depth = (token) => {
      if (token.isPrefix !== true) {
        token.depth = token.isGlobstar ? Infinity : 1;
      }
    };
    var scan = (input, options) => {
      const opts = options || {};
      const length = input.length - 1;
      const scanToEnd = opts.parts === true || opts.tokens === true || opts.scanToEnd === true;
      const slashes = [];
      const tokens = [];
      const parts = [];
      let str = input;
      let index = -1;
      let start = 0;
      let lastIndex = 0;
      let isBrace = false;
      let isBracket = false;
      let isGlob = false;
      let isExtglob = false;
      let isGlobstar = false;
      let braceEscaped = false;
      let backslashes = false;
      let negated = false;
      let negatedExtglob = false;
      let finished = false;
      let braces = 0;
      let prev;
      let code;
      let token = { value: "", depth: 0, isGlob: false };
      const eos = () => index >= length;
      const peek = () => str.charCodeAt(index + 1);
      const advance = () => {
        prev = code;
        return str.charCodeAt(++index);
      };
      while (index < length) {
        code = advance();
        let next;
        if (code === CHAR_BACKWARD_SLASH) {
          backslashes = token.backslashes = true;
          code = advance();
          if (code === CHAR_LEFT_CURLY_BRACE) {
            braceEscaped = true;
          }
          continue;
        }
        if (braceEscaped === true || code === CHAR_LEFT_CURLY_BRACE) {
          braces++;
          while (eos() !== true && (code = advance())) {
            if (code === CHAR_BACKWARD_SLASH) {
              backslashes = token.backslashes = true;
              advance();
              continue;
            }
            if (code === CHAR_LEFT_CURLY_BRACE) {
              braces++;
              continue;
            }
            if (braceEscaped !== true && code === CHAR_DOT && (code = advance()) === CHAR_DOT) {
              isBrace = token.isBrace = true;
              isGlob = token.isGlob = true;
              finished = true;
              if (scanToEnd === true) {
                continue;
              }
              break;
            }
            if (braceEscaped !== true && code === CHAR_COMMA) {
              isBrace = token.isBrace = true;
              isGlob = token.isGlob = true;
              finished = true;
              if (scanToEnd === true) {
                continue;
              }
              break;
            }
            if (code === CHAR_RIGHT_CURLY_BRACE) {
              braces--;
              if (braces === 0) {
                braceEscaped = false;
                isBrace = token.isBrace = true;
                finished = true;
                break;
              }
            }
          }
          if (scanToEnd === true) {
            continue;
          }
          break;
        }
        if (code === CHAR_FORWARD_SLASH) {
          slashes.push(index);
          tokens.push(token);
          token = { value: "", depth: 0, isGlob: false };
          if (finished === true) continue;
          if (prev === CHAR_DOT && index === start + 1) {
            start += 2;
            continue;
          }
          lastIndex = index + 1;
          continue;
        }
        if (opts.noext !== true) {
          const isExtglobChar = code === CHAR_PLUS || code === CHAR_AT || code === CHAR_ASTERISK || code === CHAR_QUESTION_MARK || code === CHAR_EXCLAMATION_MARK;
          if (isExtglobChar === true && peek() === CHAR_LEFT_PARENTHESES) {
            isGlob = token.isGlob = true;
            isExtglob = token.isExtglob = true;
            finished = true;
            if (code === CHAR_EXCLAMATION_MARK && index === start) {
              negatedExtglob = true;
            }
            if (scanToEnd === true) {
              let parens = 0;
              while (eos() !== true && (code = advance())) {
                if (code === CHAR_BACKWARD_SLASH) {
                  backslashes = token.backslashes = true;
                  advance();
                  continue;
                }
                if (code === CHAR_LEFT_PARENTHESES) {
                  parens++;
                  continue;
                }
                if (code === CHAR_RIGHT_PARENTHESES && --parens === 0) {
                  finished = true;
                  break;
                }
              }
              continue;
            }
            break;
          }
        }
        if (code === CHAR_ASTERISK) {
          if (prev === CHAR_ASTERISK) isGlobstar = token.isGlobstar = true;
          isGlob = token.isGlob = true;
          finished = true;
          if (scanToEnd === true) {
            continue;
          }
          break;
        }
        if (code === CHAR_QUESTION_MARK) {
          isGlob = token.isGlob = true;
          finished = true;
          if (scanToEnd === true) {
            continue;
          }
          break;
        }
        if (code === CHAR_LEFT_SQUARE_BRACKET) {
          while (eos() !== true && (next = advance())) {
            if (next === CHAR_BACKWARD_SLASH) {
              backslashes = token.backslashes = true;
              advance();
              continue;
            }
            if (next === CHAR_RIGHT_SQUARE_BRACKET) {
              isBracket = token.isBracket = true;
              isGlob = token.isGlob = true;
              finished = true;
              break;
            }
          }
          if (scanToEnd === true) {
            continue;
          }
          break;
        }
        if (opts.nonegate !== true && code === CHAR_EXCLAMATION_MARK && index === start) {
          negated = token.negated = true;
          start++;
          continue;
        }
        if (opts.noparen !== true && code === CHAR_LEFT_PARENTHESES) {
          isGlob = token.isGlob = true;
          if (scanToEnd === true) {
            let parens = 1;
            while (eos() !== true && (code = advance())) {
              if (code === CHAR_BACKWARD_SLASH) {
                backslashes = token.backslashes = true;
                advance();
                continue;
              }
              if (code === CHAR_LEFT_PARENTHESES) {
                parens++;
                continue;
              }
              if (code === CHAR_RIGHT_PARENTHESES && --parens === 0) {
                finished = true;
                break;
              }
            }
            continue;
          }
          break;
        }
        if (isGlob === true) {
          finished = true;
          if (scanToEnd === true) {
            continue;
          }
          break;
        }
      }
      if (opts.noext === true) {
        isExtglob = false;
        isGlob = false;
      }
      let base = str;
      let prefix = "";
      let glob = "";
      if (start > 0) {
        prefix = str.slice(0, start);
        str = str.slice(start);
        lastIndex -= start;
      }
      if (base && isGlob === true && lastIndex > 0) {
        base = str.slice(0, lastIndex);
        glob = str.slice(lastIndex);
      } else if (isGlob === true) {
        base = "";
        glob = str;
      } else {
        base = str;
      }
      if (base && base !== "" && base !== "/" && base !== str) {
        if (isPathSeparator(base.charCodeAt(base.length - 1))) {
          base = base.slice(0, -1);
        }
      }
      if (opts.unescape === true) {
        if (glob) glob = utils.removeBackslashes(glob);
        if (base && backslashes === true) {
          base = utils.removeBackslashes(base);
        }
      }
      const state = {
        prefix,
        input,
        start,
        base,
        glob,
        isBrace,
        isBracket,
        isGlob,
        isExtglob,
        isGlobstar,
        negated,
        negatedExtglob
      };
      if (opts.tokens === true) {
        state.maxDepth = 0;
        if (!isPathSeparator(code)) {
          tokens.push(token);
        }
        state.tokens = tokens;
      }
      if (opts.parts === true || opts.tokens === true) {
        let prevIndex;
        for (let idx = 0; idx < slashes.length; idx++) {
          const n2 = prevIndex !== void 0 ? prevIndex + 1 : start;
          const i = slashes[idx];
          const value2 = input.slice(n2, i);
          if (opts.tokens) {
            if (idx === 0 && start !== 0) {
              tokens[idx].isPrefix = true;
              tokens[idx].value = prefix;
            } else {
              tokens[idx].value = value2;
            }
            depth(tokens[idx]);
            state.maxDepth += tokens[idx].depth;
          }
          if (i >= start) {
            parts.push(value2);
            prevIndex = i;
          }
        }
        const n = prevIndex !== void 0 ? prevIndex + 1 : start;
        const value = input.slice(n);
        parts.push(value);
        if (opts.tokens && prevIndex && prevIndex + 1 < input.length) {
          tokens[tokens.length - 1].value = value;
          depth(tokens[tokens.length - 1]);
          state.maxDepth += tokens[tokens.length - 1].depth;
        }
        state.slashes = slashes;
        state.parts = parts;
      }
      return state;
    };
    module.exports = scan;
  }
});

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/parse.js
var require_parse = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/parse.js"(exports, module) {
    "use strict";
    var constants2 = require_constants();
    var utils = require_utils();
    var {
      MAX_LENGTH,
      POSIX_REGEX_SOURCE,
      REGEX_NON_SPECIAL_CHARS,
      REGEX_SPECIAL_CHARS_BACKREF,
      REPLACEMENTS
    } = constants2;
    var expandRange = (args, options) => {
      if (typeof options.expandRange === "function") {
        return options.expandRange(...args, options);
      }
      args.sort();
      const value = `[${args.join("-")}]`;
      try {
        new RegExp(value);
      } catch (ex) {
        return args.map((v) => utils.escapeRegex(v)).join("..");
      }
      return value;
    };
    var syntaxError = (type, char) => {
      return `Missing ${type}: "${char}" - use "\\\\${char}" to match literal characters`;
    };
    var splitTopLevel = (input) => {
      const parts = [];
      let bracket = 0;
      let paren = 0;
      let quote = 0;
      let value = "";
      let escaped = false;
      for (const ch of input) {
        if (escaped === true) {
          value += ch;
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          value += ch;
          escaped = true;
          continue;
        }
        if (ch === '"') {
          quote = quote === 1 ? 0 : 1;
          value += ch;
          continue;
        }
        if (quote === 0) {
          if (ch === "[") {
            bracket++;
          } else if (ch === "]" && bracket > 0) {
            bracket--;
          } else if (bracket === 0) {
            if (ch === "(") {
              paren++;
            } else if (ch === ")" && paren > 0) {
              paren--;
            } else if (ch === "|" && paren === 0) {
              parts.push(value);
              value = "";
              continue;
            }
          }
        }
        value += ch;
      }
      parts.push(value);
      return parts;
    };
    var isPlainBranch = (branch) => {
      let escaped = false;
      for (const ch of branch) {
        if (escaped === true) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (/[?*+@!()[\]{}]/.test(ch)) {
          return false;
        }
      }
      return true;
    };
    var normalizeSimpleBranch = (branch) => {
      let value = branch.trim();
      let changed = true;
      while (changed === true) {
        changed = false;
        if (/^@\([^\\()[\]{}|]+\)$/.test(value)) {
          value = value.slice(2, -1);
          changed = true;
        }
      }
      if (!isPlainBranch(value)) {
        return;
      }
      return value.replace(/\\(.)/g, "$1");
    };
    var hasRepeatedCharPrefixOverlap = (branches) => {
      const values = branches.map(normalizeSimpleBranch).filter(Boolean);
      for (let i = 0; i < values.length; i++) {
        for (let j = i + 1; j < values.length; j++) {
          const a = values[i];
          const b = values[j];
          const char = a[0];
          if (!char || a !== char.repeat(a.length) || b !== char.repeat(b.length)) {
            continue;
          }
          if (a === b || a.startsWith(b) || b.startsWith(a)) {
            return true;
          }
        }
      }
      return false;
    };
    var parseRepeatedExtglob = (pattern, requireEnd = true) => {
      if (pattern[0] !== "+" && pattern[0] !== "*" || pattern[1] !== "(") {
        return;
      }
      let bracket = 0;
      let paren = 0;
      let quote = 0;
      let escaped = false;
      for (let i = 1; i < pattern.length; i++) {
        const ch = pattern[i];
        if (escaped === true) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          quote = quote === 1 ? 0 : 1;
          continue;
        }
        if (quote === 1) {
          continue;
        }
        if (ch === "[") {
          bracket++;
          continue;
        }
        if (ch === "]" && bracket > 0) {
          bracket--;
          continue;
        }
        if (bracket > 0) {
          continue;
        }
        if (ch === "(") {
          paren++;
          continue;
        }
        if (ch === ")") {
          paren--;
          if (paren === 0) {
            if (requireEnd === true && i !== pattern.length - 1) {
              return;
            }
            return {
              type: pattern[0],
              body: pattern.slice(2, i),
              end: i
            };
          }
        }
      }
    };
    var buildCharClassStar = (chars) => {
      const source = chars.length === 1 ? utils.escapeRegex(chars[0]) : `[${chars.map((ch) => utils.escapeRegex(ch)).join("")}]`;
      return `${source}*`;
    };
    var getStarExtglobSequenceChars = (pattern) => {
      let index = 0;
      const chars = [];
      while (index < pattern.length) {
        const match = parseRepeatedExtglob(pattern.slice(index), false);
        if (!match || match.type !== "*") {
          return;
        }
        const branches = splitTopLevel(match.body).map((branch2) => branch2.trim());
        if (branches.length !== 1) {
          return;
        }
        const branch = normalizeSimpleBranch(branches[0]);
        if (!branch || branch.length !== 1) {
          return;
        }
        chars.push(branch);
        index += match.end + 1;
      }
      if (chars.length < 1) {
        return;
      }
      return chars;
    };
    var repeatedExtglobRecursion = (pattern) => {
      let depth = 0;
      let value = pattern.trim();
      let match = parseRepeatedExtglob(value);
      while (match) {
        depth++;
        value = match.body.trim();
        match = parseRepeatedExtglob(value);
      }
      return depth;
    };
    var analyzeRepeatedExtglob = (body, options) => {
      if (options.maxExtglobRecursion === false) {
        return { risky: false };
      }
      const max = typeof options.maxExtglobRecursion === "number" ? options.maxExtglobRecursion : constants2.DEFAULT_MAX_EXTGLOB_RECURSION;
      const branches = splitTopLevel(body).map((branch) => branch.trim());
      if (branches.length > 1) {
        if (branches.some((branch) => branch === "") || branches.some((branch) => /^[*?]+$/.test(branch)) || hasRepeatedCharPrefixOverlap(branches)) {
          return { risky: true };
        }
      }
      const safeChars = [];
      let sawStarSequence = false;
      let combinable = true;
      for (const branch of branches) {
        const chars = getStarExtglobSequenceChars(branch);
        if (chars) {
          sawStarSequence = true;
          safeChars.push(...chars);
          continue;
        }
        const literal3 = normalizeSimpleBranch(branch);
        if (literal3 && literal3.length === 1) {
          safeChars.push(literal3);
          continue;
        }
        combinable = false;
        if (repeatedExtglobRecursion(branch) > max) {
          return { risky: true };
        }
      }
      if (sawStarSequence) {
        return combinable ? { risky: true, safeOutput: buildCharClassStar([...new Set(safeChars)]) } : { risky: true };
      }
      return { risky: false };
    };
    var parse = (input, options) => {
      if (typeof input !== "string") {
        throw new TypeError("Expected a string");
      }
      input = REPLACEMENTS[input] || input;
      const opts = { ...options };
      const max = typeof opts.maxLength === "number" ? Math.min(MAX_LENGTH, opts.maxLength) : MAX_LENGTH;
      let len = input.length;
      if (len > max) {
        throw new SyntaxError(`Input length: ${len}, exceeds maximum allowed length: ${max}`);
      }
      const bos = { type: "bos", value: "", output: opts.prepend || "" };
      const tokens = [bos];
      const capture = opts.capture ? "" : "?:";
      const PLATFORM_CHARS = constants2.globChars(opts.windows);
      const EXTGLOB_CHARS = constants2.extglobChars(PLATFORM_CHARS);
      const {
        DOT_LITERAL,
        PLUS_LITERAL,
        SLASH_LITERAL,
        ONE_CHAR,
        DOTS_SLASH,
        NO_DOT,
        NO_DOT_SLASH,
        NO_DOTS_SLASH,
        QMARK,
        QMARK_NO_DOT,
        STAR,
        START_ANCHOR
      } = PLATFORM_CHARS;
      const globstar = (opts2) => {
        return `(${capture}(?:(?!${START_ANCHOR}${opts2.dot ? DOTS_SLASH : DOT_LITERAL}).)*?)`;
      };
      const nodot = opts.dot ? "" : NO_DOT;
      const qmarkNoDot = opts.dot ? QMARK : QMARK_NO_DOT;
      let star = opts.bash === true ? globstar(opts) : STAR;
      if (opts.capture) {
        star = `(${star})`;
      }
      if (typeof opts.noext === "boolean") {
        opts.noextglob = opts.noext;
      }
      const state = {
        input,
        index: -1,
        start: 0,
        dot: opts.dot === true,
        consumed: "",
        output: "",
        prefix: "",
        backtrack: false,
        negated: false,
        brackets: 0,
        braces: 0,
        parens: 0,
        quotes: 0,
        globstar: false,
        tokens
      };
      input = utils.removePrefix(input, state);
      len = input.length;
      const extglobs = [];
      const braces = [];
      const stack = [];
      let prev = bos;
      let value;
      const eos = () => state.index === len - 1;
      const peek = state.peek = (n = 1) => input[state.index + n];
      const advance = state.advance = () => input[++state.index] || "";
      const remaining = () => input.slice(state.index + 1);
      const consume = (value2 = "", num = 0) => {
        state.consumed += value2;
        state.index += num;
      };
      const append2 = (token) => {
        state.output += token.output != null ? token.output : token.value;
        consume(token.value);
      };
      const negate = () => {
        let count = 1;
        while (peek() === "!" && (peek(2) !== "(" || peek(3) === "?")) {
          advance();
          state.start++;
          count++;
        }
        if (count % 2 === 0) {
          return false;
        }
        state.negated = true;
        state.start++;
        return true;
      };
      const increment = (type) => {
        state[type]++;
        stack.push(type);
      };
      const decrement = (type) => {
        state[type]--;
        stack.pop();
      };
      const push = (tok) => {
        if (prev.type === "globstar") {
          const isBrace = state.braces > 0 && (tok.type === "comma" || tok.type === "brace");
          const isExtglob = tok.extglob === true || extglobs.length && (tok.type === "pipe" || tok.type === "paren");
          if (tok.type !== "slash" && tok.type !== "paren" && !isBrace && !isExtglob) {
            state.output = state.output.slice(0, -prev.output.length);
            prev.type = "star";
            prev.value = "*";
            prev.output = star;
            state.output += prev.output;
          }
        }
        if (extglobs.length && tok.type !== "paren") {
          extglobs[extglobs.length - 1].inner += tok.value;
        }
        if (tok.value || tok.output) append2(tok);
        if (prev && prev.type === "text" && tok.type === "text") {
          prev.output = (prev.output || prev.value) + tok.value;
          prev.value += tok.value;
          return;
        }
        tok.prev = prev;
        tokens.push(tok);
        prev = tok;
      };
      const extglobOpen = (type, value2) => {
        const token = { ...EXTGLOB_CHARS[value2], conditions: 1, inner: "" };
        token.prev = prev;
        token.parens = state.parens;
        token.output = state.output;
        token.startIndex = state.index;
        token.tokensIndex = tokens.length;
        const output = (opts.capture ? "(" : "") + token.open;
        increment("parens");
        push({ type, value: value2, output: state.output ? "" : ONE_CHAR });
        push({ type: "paren", extglob: true, value: advance(), output });
        extglobs.push(token);
      };
      const extglobClose = (token) => {
        const literal3 = input.slice(token.startIndex, state.index + 1);
        const body = input.slice(token.startIndex + 2, state.index);
        const analysis = analyzeRepeatedExtglob(body, opts);
        if ((token.type === "plus" || token.type === "star") && analysis.risky) {
          const safeOutput = analysis.safeOutput ? (token.output ? "" : ONE_CHAR) + (opts.capture ? `(${analysis.safeOutput})` : analysis.safeOutput) : void 0;
          const open = tokens[token.tokensIndex];
          open.type = "text";
          open.value = literal3;
          open.output = safeOutput || utils.escapeRegex(literal3);
          for (let i = token.tokensIndex + 1; i < tokens.length; i++) {
            tokens[i].value = "";
            tokens[i].output = "";
            delete tokens[i].suffix;
          }
          state.output = token.output + open.output;
          state.backtrack = true;
          push({ type: "paren", extglob: true, value, output: "" });
          decrement("parens");
          return;
        }
        let output = token.close + (opts.capture ? ")" : "");
        let rest;
        if (token.type === "negate") {
          let extglobStar = star;
          if (token.inner && token.inner.length > 1 && token.inner.includes("/")) {
            extglobStar = globstar(opts);
          }
          if (extglobStar !== star || eos() || /^\)+$/.test(remaining())) {
            output = token.close = `)$))${extglobStar}`;
          }
          if (token.inner.includes("*") && (rest = remaining()) && /^\.[^\\/.]+$/.test(rest)) {
            const expression = parse(rest, { ...options, fastpaths: false }).output;
            output = token.close = `)${expression})${extglobStar})`;
          }
          if (token.prev.type === "bos") {
            state.negatedExtglob = true;
          }
        }
        push({ type: "paren", extglob: true, value, output });
        decrement("parens");
      };
      if (opts.fastpaths !== false && !/(^[*!]|[/()[\]{}"])/.test(input)) {
        let backslashes = false;
        let output = input.replace(REGEX_SPECIAL_CHARS_BACKREF, (m, esc, chars, first, rest, index) => {
          if (first === "\\") {
            backslashes = true;
            return m;
          }
          if (first === "?") {
            if (esc) {
              return esc + first + (rest ? QMARK.repeat(rest.length) : "");
            }
            if (index === 0) {
              return qmarkNoDot + (rest ? QMARK.repeat(rest.length) : "");
            }
            return QMARK.repeat(chars.length);
          }
          if (first === ".") {
            return DOT_LITERAL.repeat(chars.length);
          }
          if (first === "*") {
            if (esc) {
              return esc + first + (rest ? star : "");
            }
            return star;
          }
          return esc ? m : `\\${m}`;
        });
        if (backslashes === true) {
          if (opts.unescape === true) {
            output = output.replace(/\\/g, "");
          } else {
            output = output.replace(/\\+/g, (m) => {
              return m.length % 2 === 0 ? "\\\\" : m ? "\\" : "";
            });
          }
        }
        if (output === input && opts.contains === true) {
          state.output = input;
          return state;
        }
        state.output = utils.wrapOutput(output, state, options);
        return state;
      }
      while (!eos()) {
        value = advance();
        if (value === "\0") {
          continue;
        }
        if (value === "\\") {
          const next = peek();
          if (next === "/" && opts.bash !== true) {
            continue;
          }
          if (next === "." || next === ";") {
            continue;
          }
          if (!next) {
            value += "\\";
            push({ type: "text", value });
            continue;
          }
          const match = /^\\+/.exec(remaining());
          let slashes = 0;
          if (match && match[0].length > 2) {
            slashes = match[0].length;
            state.index += slashes;
            if (slashes % 2 !== 0) {
              value += "\\";
            }
          }
          if (opts.unescape === true) {
            value = advance();
          } else {
            value += advance();
          }
          if (state.brackets === 0) {
            push({ type: "text", value });
            continue;
          }
        }
        if (state.brackets > 0 && (value !== "]" || prev.value === "[" || prev.value === "[^")) {
          if (opts.posix !== false && value === ":") {
            const inner = prev.value.slice(1);
            if (inner.includes("[")) {
              prev.posix = true;
              if (inner.includes(":")) {
                const idx = prev.value.lastIndexOf("[");
                const pre = prev.value.slice(0, idx);
                const rest2 = prev.value.slice(idx + 2);
                const posix2 = POSIX_REGEX_SOURCE[rest2];
                if (posix2) {
                  prev.value = pre + posix2;
                  state.backtrack = true;
                  advance();
                  if (!bos.output && tokens.indexOf(prev) === 1) {
                    bos.output = ONE_CHAR;
                  }
                  continue;
                }
              }
            }
          }
          if (value === "[" && peek() !== ":" || value === "-" && peek() === "]") {
            value = `\\${value}`;
          }
          if (value === "]" && (prev.value === "[" || prev.value === "[^")) {
            value = `\\${value}`;
          }
          if (opts.posix === true && value === "!" && prev.value === "[") {
            value = "^";
          }
          prev.value += value;
          append2({ value });
          continue;
        }
        if (state.quotes === 1 && value !== '"') {
          value = utils.escapeRegex(value);
          prev.value += value;
          append2({ value });
          continue;
        }
        if (value === '"') {
          state.quotes = state.quotes === 1 ? 0 : 1;
          if (opts.keepQuotes === true) {
            push({ type: "text", value });
          }
          continue;
        }
        if (value === "(") {
          increment("parens");
          push({ type: "paren", value });
          continue;
        }
        if (value === ")") {
          if (state.parens === 0 && opts.strictBrackets === true) {
            throw new SyntaxError(syntaxError("opening", "("));
          }
          const extglob = extglobs[extglobs.length - 1];
          if (extglob && state.parens === extglob.parens + 1) {
            extglobClose(extglobs.pop());
            continue;
          }
          push({ type: "paren", value, output: state.parens ? ")" : "\\)" });
          decrement("parens");
          continue;
        }
        if (value === "[") {
          if (opts.nobracket === true || !remaining().includes("]")) {
            if (opts.nobracket !== true && opts.strictBrackets === true) {
              throw new SyntaxError(syntaxError("closing", "]"));
            }
            value = `\\${value}`;
          } else {
            increment("brackets");
          }
          push({ type: "bracket", value });
          continue;
        }
        if (value === "]") {
          if (opts.nobracket === true || prev && prev.type === "bracket" && prev.value.length === 1) {
            push({ type: "text", value, output: `\\${value}` });
            continue;
          }
          if (state.brackets === 0) {
            if (opts.strictBrackets === true) {
              throw new SyntaxError(syntaxError("opening", "["));
            }
            push({ type: "text", value, output: `\\${value}` });
            continue;
          }
          decrement("brackets");
          const prevValue = prev.value.slice(1);
          if (prev.posix !== true && prevValue[0] === "^" && !prevValue.includes("/")) {
            value = `/${value}`;
          }
          prev.value += value;
          append2({ value });
          if (opts.literalBrackets === false || utils.hasRegexChars(prevValue)) {
            continue;
          }
          const escaped = utils.escapeRegex(prev.value);
          state.output = state.output.slice(0, -prev.value.length);
          if (opts.literalBrackets === true) {
            state.output += escaped;
            prev.value = escaped;
            continue;
          }
          prev.value = `(${capture}${escaped}|${prev.value})`;
          state.output += prev.value;
          continue;
        }
        if (value === "{" && opts.nobrace !== true) {
          increment("braces");
          const open = {
            type: "brace",
            value,
            output: "(",
            outputIndex: state.output.length,
            tokensIndex: state.tokens.length
          };
          braces.push(open);
          push(open);
          continue;
        }
        if (value === "}") {
          const brace = braces[braces.length - 1];
          if (opts.nobrace === true || !brace) {
            push({ type: "text", value, output: value });
            continue;
          }
          let output = ")";
          if (brace.dots === true) {
            const arr = tokens.slice();
            const range = [];
            for (let i = arr.length - 1; i >= 0; i--) {
              tokens.pop();
              if (arr[i].type === "brace") {
                break;
              }
              if (arr[i].type !== "dots") {
                range.unshift(arr[i].value);
              }
            }
            output = expandRange(range, opts);
            state.backtrack = true;
          }
          if (brace.comma !== true && brace.dots !== true) {
            const out = state.output.slice(0, brace.outputIndex);
            const toks = state.tokens.slice(brace.tokensIndex);
            brace.value = brace.output = "\\{";
            value = output = "\\}";
            state.output = out;
            for (const t of toks) {
              state.output += t.output || t.value;
            }
          }
          push({ type: "brace", value, output });
          decrement("braces");
          braces.pop();
          continue;
        }
        if (value === "|") {
          if (extglobs.length > 0) {
            extglobs[extglobs.length - 1].conditions++;
          }
          push({ type: "text", value });
          continue;
        }
        if (value === ",") {
          let output = value;
          const brace = braces[braces.length - 1];
          if (brace && stack[stack.length - 1] === "braces") {
            brace.comma = true;
            output = "|";
          }
          push({ type: "comma", value, output });
          continue;
        }
        if (value === "/") {
          if (prev.type === "dot" && state.index === state.start + 1) {
            state.start = state.index + 1;
            state.consumed = "";
            state.output = "";
            tokens.pop();
            prev = bos;
            continue;
          }
          push({ type: "slash", value, output: SLASH_LITERAL });
          continue;
        }
        if (value === ".") {
          if (state.braces > 0 && prev.type === "dot") {
            if (prev.value === ".") prev.output = DOT_LITERAL;
            const brace = braces[braces.length - 1];
            prev.type = "dots";
            prev.output += value;
            prev.value += value;
            brace.dots = true;
            continue;
          }
          if (state.braces + state.parens === 0 && prev.type !== "bos" && prev.type !== "slash") {
            push({ type: "text", value, output: DOT_LITERAL });
            continue;
          }
          push({ type: "dot", value, output: DOT_LITERAL });
          continue;
        }
        if (value === "?") {
          const isGroup = prev && prev.value === "(";
          if (!isGroup && opts.noextglob !== true && peek() === "(" && peek(2) !== "?") {
            extglobOpen("qmark", value);
            continue;
          }
          if (prev && prev.type === "paren") {
            const next = peek();
            let output = value;
            if (prev.value === "(" && !/[!=<:]/.test(next) || next === "<" && !/<([!=]|\w+>)/.test(remaining())) {
              output = `\\${value}`;
            }
            push({ type: "text", value, output });
            continue;
          }
          if (opts.dot !== true && (prev.type === "slash" || prev.type === "bos")) {
            push({ type: "qmark", value, output: QMARK_NO_DOT });
            continue;
          }
          push({ type: "qmark", value, output: QMARK });
          continue;
        }
        if (value === "!") {
          if (opts.noextglob !== true && peek() === "(") {
            if (peek(2) !== "?" || !/[!=<:]/.test(peek(3))) {
              extglobOpen("negate", value);
              continue;
            }
          }
          if (opts.nonegate !== true && state.index === 0) {
            negate();
            continue;
          }
        }
        if (value === "+") {
          if (opts.noextglob !== true && peek() === "(" && peek(2) !== "?") {
            extglobOpen("plus", value);
            continue;
          }
          if (prev && prev.value === "(" || opts.regex === false) {
            push({ type: "plus", value, output: PLUS_LITERAL });
            continue;
          }
          if (prev && (prev.type === "bracket" || prev.type === "paren" || prev.type === "brace") || state.parens > 0) {
            push({ type: "plus", value });
            continue;
          }
          push({ type: "plus", value: PLUS_LITERAL });
          continue;
        }
        if (value === "@") {
          if (opts.noextglob !== true && peek() === "(" && peek(2) !== "?") {
            push({ type: "at", extglob: true, value, output: "" });
            continue;
          }
          push({ type: "text", value });
          continue;
        }
        if (value !== "*") {
          if (value === "$" || value === "^") {
            value = `\\${value}`;
          }
          const match = REGEX_NON_SPECIAL_CHARS.exec(remaining());
          if (match) {
            value += match[0];
            state.index += match[0].length;
          }
          push({ type: "text", value });
          continue;
        }
        if (prev && (prev.type === "globstar" || prev.star === true)) {
          prev.type = "star";
          prev.star = true;
          prev.value += value;
          prev.output = star;
          state.backtrack = true;
          state.globstar = true;
          consume(value);
          continue;
        }
        let rest = remaining();
        if (opts.noextglob !== true && /^\([^?]/.test(rest)) {
          extglobOpen("star", value);
          continue;
        }
        if (prev.type === "star") {
          if (opts.noglobstar === true) {
            consume(value);
            continue;
          }
          const prior = prev.prev;
          const before = prior.prev;
          const isStart = prior.type === "slash" || prior.type === "bos";
          const afterStar = before && (before.type === "star" || before.type === "globstar");
          if (opts.bash === true && (!isStart || rest[0] && rest[0] !== "/")) {
            push({ type: "star", value, output: "" });
            continue;
          }
          const isBrace = state.braces > 0 && (prior.type === "comma" || prior.type === "brace");
          const isExtglob = extglobs.length && (prior.type === "pipe" || prior.type === "paren");
          if (!isStart && prior.type !== "paren" && !isBrace && !isExtglob) {
            push({ type: "star", value, output: "" });
            continue;
          }
          while (rest.slice(0, 3) === "/**") {
            const after2 = input[state.index + 4];
            if (after2 && after2 !== "/") {
              break;
            }
            rest = rest.slice(3);
            consume("/**", 3);
          }
          const isEnd = eos() || state.parens > 0 && rest === ")".repeat(state.parens) && !extglobs.some((extglob) => extglob.type === "negate");
          if (prior.type === "bos" && eos()) {
            prev.type = "globstar";
            prev.value += value;
            prev.output = globstar(opts);
            state.output = prev.output;
            state.globstar = true;
            consume(value);
            continue;
          }
          if (prior.type === "slash" && prior.prev.type !== "bos" && !afterStar && isEnd) {
            state.output = state.output.slice(0, -(prior.output + prev.output).length);
            prior.output = `(?:${prior.output}`;
            prev.type = "globstar";
            prev.output = globstar(opts) + (opts.strictSlashes ? ")" : "|$)");
            prev.value += value;
            state.globstar = true;
            state.output += prior.output + prev.output;
            consume(value);
            continue;
          }
          if (prior.type === "slash" && prior.prev.type !== "bos" && rest[0] === "/") {
            const end2 = rest[1] !== void 0 ? "|$" : "";
            state.output = state.output.slice(0, -(prior.output + prev.output).length);
            prior.output = `(?:${prior.output}`;
            prev.type = "globstar";
            prev.output = `${globstar(opts)}${SLASH_LITERAL}|${SLASH_LITERAL}${end2})`;
            prev.value += value;
            state.output += prior.output + prev.output;
            state.globstar = true;
            consume(value + advance());
            push({ type: "slash", value: "/", output: "" });
            continue;
          }
          if (prior.type === "bos" && rest[0] === "/") {
            prev.type = "globstar";
            prev.value += value;
            prev.output = `(?:^|${SLASH_LITERAL}|${globstar(opts)}${SLASH_LITERAL})`;
            state.output = prev.output;
            state.globstar = true;
            consume(value + advance());
            push({ type: "slash", value: "/", output: "" });
            continue;
          }
          state.output = state.output.slice(0, -prev.output.length);
          prev.type = "globstar";
          prev.output = globstar(opts);
          prev.value += value;
          state.output += prev.output;
          state.globstar = true;
          consume(value);
          continue;
        }
        const token = { type: "star", value, output: star };
        if (opts.bash === true) {
          token.output = ".*?";
          if (prev.type === "bos" || prev.type === "slash") {
            token.output = nodot + token.output;
          }
          push(token);
          continue;
        }
        if (prev && (prev.type === "bracket" || prev.type === "paren") && opts.regex === true) {
          token.output = value;
          push(token);
          continue;
        }
        if (state.index === state.start || prev.type === "slash" || prev.type === "dot") {
          if (prev.type === "dot") {
            state.output += NO_DOT_SLASH;
            prev.output += NO_DOT_SLASH;
          } else if (opts.dot === true) {
            state.output += NO_DOTS_SLASH;
            prev.output += NO_DOTS_SLASH;
          } else {
            state.output += nodot;
            prev.output += nodot;
          }
          if (peek() !== "*") {
            state.output += ONE_CHAR;
            prev.output += ONE_CHAR;
          }
        }
        push(token);
      }
      while (state.brackets > 0) {
        if (opts.strictBrackets === true) throw new SyntaxError(syntaxError("closing", "]"));
        state.output = utils.escapeLast(state.output, "[");
        decrement("brackets");
      }
      while (state.parens > 0) {
        if (opts.strictBrackets === true) throw new SyntaxError(syntaxError("closing", ")"));
        state.output = utils.escapeLast(state.output, "(");
        decrement("parens");
      }
      while (state.braces > 0) {
        if (opts.strictBrackets === true) throw new SyntaxError(syntaxError("closing", "}"));
        state.output = utils.escapeLast(state.output, "{");
        decrement("braces");
      }
      if (opts.strictSlashes !== true && (prev.type === "star" || prev.type === "bracket")) {
        push({ type: "maybe_slash", value: "", output: `${SLASH_LITERAL}?` });
      }
      if (state.backtrack === true) {
        state.output = "";
        for (const token of state.tokens) {
          state.output += token.output != null ? token.output : token.value;
          if (token.suffix) {
            state.output += token.suffix;
          }
        }
      }
      return state;
    };
    parse.fastpaths = (input, options) => {
      const opts = { ...options };
      const max = typeof opts.maxLength === "number" ? Math.min(MAX_LENGTH, opts.maxLength) : MAX_LENGTH;
      const len = input.length;
      if (len > max) {
        throw new SyntaxError(`Input length: ${len}, exceeds maximum allowed length: ${max}`);
      }
      input = REPLACEMENTS[input] || input;
      const {
        DOT_LITERAL,
        SLASH_LITERAL,
        ONE_CHAR,
        DOTS_SLASH,
        NO_DOT,
        NO_DOTS,
        NO_DOTS_SLASH,
        STAR,
        START_ANCHOR
      } = constants2.globChars(opts.windows);
      const nodot = opts.dot ? NO_DOTS : NO_DOT;
      const slashDot = opts.dot ? NO_DOTS_SLASH : NO_DOT;
      const capture = opts.capture ? "" : "?:";
      const state = { negated: false, prefix: "" };
      let star = opts.bash === true ? ".*?" : STAR;
      if (opts.capture) {
        star = `(${star})`;
      }
      const globstar = (opts2) => {
        if (opts2.noglobstar === true) return star;
        return `(${capture}(?:(?!${START_ANCHOR}${opts2.dot ? DOTS_SLASH : DOT_LITERAL}).)*?)`;
      };
      const create = (str) => {
        switch (str) {
          case "*":
            return `${nodot}${ONE_CHAR}${star}`;
          case ".*":
            return `${DOT_LITERAL}${ONE_CHAR}${star}`;
          case "*.*":
            return `${nodot}${star}${DOT_LITERAL}${ONE_CHAR}${star}`;
          case "*/*":
            return `${nodot}${star}${SLASH_LITERAL}${ONE_CHAR}${slashDot}${star}`;
          case "**":
            return nodot + globstar(opts);
          case "**/*":
            return `(?:${nodot}${globstar(opts)}${SLASH_LITERAL})?${slashDot}${ONE_CHAR}${star}`;
          case "**/*.*":
            return `(?:${nodot}${globstar(opts)}${SLASH_LITERAL})?${slashDot}${star}${DOT_LITERAL}${ONE_CHAR}${star}`;
          case "**/.*":
            return `(?:${nodot}${globstar(opts)}${SLASH_LITERAL})?${DOT_LITERAL}${ONE_CHAR}${star}`;
          default: {
            const match = /^(.*?)\.(\w+)$/.exec(str);
            if (!match) return;
            const source2 = create(match[1]);
            if (!source2) return;
            return source2 + DOT_LITERAL + match[2];
          }
        }
      };
      const output = utils.removePrefix(input, state);
      let source = create(output);
      if (source && opts.strictSlashes !== true) {
        source += `${SLASH_LITERAL}?`;
      }
      return source;
    };
    module.exports = parse;
  }
});

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/picomatch.js
var require_picomatch = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/lib/picomatch.js"(exports, module) {
    "use strict";
    var scan = require_scan();
    var parse = require_parse();
    var utils = require_utils();
    var constants2 = require_constants();
    var isObject = (val) => val && typeof val === "object" && !Array.isArray(val);
    var picomatch2 = (glob, options, returnState = false) => {
      if (Array.isArray(glob)) {
        const fns = glob.map((input) => picomatch2(input, options, returnState));
        const arrayMatcher = (str) => {
          for (const isMatch of fns) {
            const state2 = isMatch(str);
            if (state2) return state2;
          }
          return false;
        };
        return arrayMatcher;
      }
      const isState = isObject(glob) && glob.tokens && glob.input;
      if (glob === "" || typeof glob !== "string" && !isState) {
        throw new TypeError("Expected pattern to be a non-empty string");
      }
      const opts = options || {};
      const posix2 = opts.windows;
      const regex = isState ? picomatch2.compileRe(glob, options) : picomatch2.makeRe(glob, options, false, true);
      const state = regex.state;
      delete regex.state;
      let isIgnored = () => false;
      if (opts.ignore) {
        const ignoreOpts = { ...options, ignore: null, onMatch: null, onResult: null };
        isIgnored = picomatch2(opts.ignore, ignoreOpts, returnState);
      }
      const matcher = (input, returnObject = false) => {
        const { isMatch, match, output } = picomatch2.test(input, regex, options, { glob, posix: posix2 });
        const result = { glob, state, regex, posix: posix2, input, output, match, isMatch };
        if (typeof opts.onResult === "function") {
          opts.onResult(result);
        }
        if (isMatch === false) {
          result.isMatch = false;
          return returnObject ? result : false;
        }
        if (isIgnored(input)) {
          if (typeof opts.onIgnore === "function") {
            opts.onIgnore(result);
          }
          result.isMatch = false;
          return returnObject ? result : false;
        }
        if (typeof opts.onMatch === "function") {
          opts.onMatch(result);
        }
        return returnObject ? result : true;
      };
      if (returnState) {
        matcher.state = state;
      }
      return matcher;
    };
    picomatch2.test = (input, regex, options, { glob, posix: posix2 } = {}) => {
      if (typeof input !== "string") {
        throw new TypeError("Expected input to be a string");
      }
      if (input === "") {
        return { isMatch: false, output: "" };
      }
      const opts = options || {};
      const format = opts.format || (posix2 ? utils.toPosixSlashes : null);
      let match = input === glob;
      let output = match && format ? format(input) : input;
      if (match === false) {
        output = format ? format(input) : input;
        match = output === glob;
      }
      if (match === false || opts.capture === true) {
        if (opts.matchBase === true || opts.basename === true) {
          match = picomatch2.matchBase(input, regex, options, posix2);
        } else {
          match = regex.exec(output);
        }
      }
      return { isMatch: Boolean(match), match, output };
    };
    picomatch2.matchBase = (input, glob, options, posix2 = options && options.windows) => {
      const regex = glob instanceof RegExp ? glob : picomatch2.makeRe(glob, options);
      return regex.test(utils.basename(input, { windows: posix2 }));
    };
    picomatch2.isMatch = (str, patterns, options) => picomatch2(patterns, options)(str);
    picomatch2.parse = (pattern, options) => {
      if (Array.isArray(pattern)) return pattern.map((p) => picomatch2.parse(p, options));
      return parse(pattern, { ...options, fastpaths: false });
    };
    picomatch2.scan = (input, options) => scan(input, options);
    picomatch2.compileRe = (state, options, returnOutput = false, returnState = false) => {
      if (returnOutput === true) {
        return state.output;
      }
      const opts = options || {};
      const prepend = opts.contains ? "" : "^";
      const append2 = opts.contains ? "" : "$";
      let source = `${prepend}(?:${state.output})${append2}`;
      if (state && state.negated === true) {
        source = `^(?!${source}).*$`;
      }
      const regex = picomatch2.toRegex(source, options);
      if (returnState === true) {
        regex.state = state;
      }
      return regex;
    };
    picomatch2.makeRe = (input, options = {}, returnOutput = false, returnState = false) => {
      if (!input || typeof input !== "string") {
        throw new TypeError("Expected a non-empty string");
      }
      let parsed = { negated: false, fastpaths: true };
      if (options.fastpaths !== false && (input[0] === "." || input[0] === "*")) {
        parsed.output = parse.fastpaths(input, options);
      }
      if (!parsed.output) {
        parsed = parse(input, options);
      }
      return picomatch2.compileRe(parsed, options, returnOutput, returnState);
    };
    picomatch2.toRegex = (source, options) => {
      try {
        const opts = options || {};
        return new RegExp(source, opts.flags || (opts.nocase ? "i" : ""));
      } catch (err) {
        if (options && options.debug === true) throw err;
        return /$^/;
      }
    };
    picomatch2.constants = constants2;
    module.exports = picomatch2;
  }
});

// node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/index.js
var require_picomatch2 = __commonJS({
  "node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/index.js"(exports, module) {
    "use strict";
    var pico = require_picomatch();
    var utils = require_utils();
    function picomatch2(glob, options, returnState = false) {
      if (options && (options.windows === null || options.windows === void 0)) {
        options = { ...options, windows: utils.isWindows() };
      }
      return pico(glob, options, returnState);
    }
    Object.assign(picomatch2, pico);
    module.exports = picomatch2;
  }
});

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}
function isArray(value) {
  return Array.isArray(value);
}
function parseInput(text) {
  const record = parseRecord(text);
  return { tool_name: record["tool_name"], hook_event_name: record["hook_event_name"], cwd: record["cwd"], turn_id: record["turn_id"], ...isRecord(record["tool_input"]) ? { tool_input: record["tool_input"] } : {} };
}
function isTool(value) {
  return isRecord(value) && typeof value["path"] === "string";
}
function metadataText(value) {
  return String(value);
}

// plugins/toolfab/src/user-state-dir.ts
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
function userStateDir(home, env, platform) {
  const path2 = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path2.isAbsolute(value);
  if (xdg && qualified(xdg)) return path2.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path2.join(appData, "toolfab");
  return path2.join(home, ".config", "toolfab");
}
function resolveHome() {
  try {
    return homedir() || null;
  } catch {
    return null;
  }
}
function sameFile(a, b) {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}
function legacyUserStateDir(home) {
  return join(home, ".claude", "toolfab");
}
function userStateSpellings(stateDir, home, path2) {
  const absolute = join(stateDir, path2);
  const insideHome = relative(home, stateDir);
  if (isAbsolute(insideHome) || insideHome === ".." || insideHome.startsWith(`..${sep}`)) return [absolute];
  const suffix = posix.join(insideHome.split(sep).join("/"), path2);
  return [absolute, `~/${suffix}`, `$HOME/${suffix}`];
}

// packages/toolfab/src/lib/invocation-path.ts
import { accessSync, constants, realpathSync, statSync as statSync2 } from "node:fs";
import { basename, delimiter, isAbsolute as isAbsolute2, sep as sep2 } from "node:path";
function pathFrom(cwd, path2) {
  return isAbsolute2(path2) ? path2 : `${cwd}${sep2}${path2}`;
}
function pathCandidates(name, cwd, path2 = process.env["PATH"]) {
  return path2 === void 0 ? [] : path2.split(delimiter).map((directory) => pathFrom(cwd, directory ? `${directory}${sep2}${name}` : name));
}
function _executableRealpath(executable, cwd) {
  if (executable.includes("/")) {
    try {
      return realpathSync.native(pathFrom(cwd, executable));
    } catch {
      return null;
    }
  }
  for (const candidate of pathCandidates(executable, cwd)) {
    try {
      if (!statSync2(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return realpathSync.native(candidate);
    } catch {
    }
  }
  return null;
}
function _scriptRealpath(script, cwd, interpreter, sourcePath) {
  const local = pathFrom(cwd, script);
  const leaf = basename(interpreter);
  let candidates = [local];
  if (!script.includes("/")) {
    if (leaf === "bash" || leaf === "sh") candidates = [local, ...pathCandidates(script, cwd)];
    if (interpreter === "source" || interpreter === ".") {
      candidates = sourcePath === void 0 ? [...pathCandidates(script, cwd), local] : sourcePath === null ? [] : pathCandidates(script, cwd, sourcePath);
    }
  }
  for (const candidate of candidates) {
    try {
      if (!statSync2(candidate).isFile()) continue;
      accessSync(candidate, constants.R_OK);
      return realpathSync.native(candidate);
    } catch {
    }
  }
  return null;
}
function _needsInvocationPathQuoting(path2) {
  return path2.length === 0 || /[^A-Za-z0-9._/+-]/.test(path2);
}
function _formatPathArgument(path2) {
  return _needsInvocationPathQuoting(path2) ? "'" + path2.replaceAll("'", "'\\''") + "'" : path2;
}
function _formatLifecyclePathArgument(path2) {
  return _formatPathArgument(path2.includes("/") ? path2 : `./${path2}`);
}
function _unsupportedInvocationPathNote(userScope) {
  const instruction = userScope ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters." : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}

// packages/toolfab/src/lib/registry.ts
import { readFileSync } from "node:fs";

// packages/toolfab/src/lib/scope.ts
var SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;
var _USER_LIVE_DIR = "use-only-toolfab-to-run";
function _normalizePath(rawPath) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.includes("\\")) return null;
  if (trimmed.startsWith("/")) return null;
  if (/^[A-Za-z]:/.test(trimmed)) return null;
  const stripped = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith("/")) return null;
  if (!SAFE_PATH_CHARS.test(stripped)) return null;
  const segments = stripped.split("/");
  if (segments.some((seg) => seg === ".." || seg === "." || seg === "")) return null;
  return stripped;
}
function _normalizeUserRegistryPath(rawPath) {
  const path2 = _normalizePath(rawPath);
  return path2?.startsWith(_USER_LIVE_DIR + "/") ? path2 : null;
}
function _isLegacyUserRegistryPath(path2) {
  return typeof path2 === "string" && path2.trim().replace(/^\.\//, "").startsWith("tools/");
}
function _isQuarantinedRegistryPath(path2, kind, homeProject = false) {
  return (kind === "user" || homeProject) && _isLegacyUserRegistryPath(path2);
}
function _hookRegistryPath(path2, kind, homeProject = false) {
  if (_isQuarantinedRegistryPath(path2, kind, homeProject)) return null;
  if (kind === "user") return _normalizeUserRegistryPath(path2);
  return typeof path2 === "string" ? path2 : null;
}

// packages/toolfab/src/lib/registry.ts
function _readJsonOrNull(path2) {
  try {
    return JSON.parse(readFileSync(path2, "utf8"));
  } catch {
    return null;
  }
}
function _isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function _readRegistry(path2) {
  const parsed = _readJsonOrNull(path2);
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools = parsed["tools"];
  if (!tools.every((tool) => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}
function _findToolEntry(tools, path2) {
  const byNormalForm = path2.includes("/");
  const matches = [];
  tools.forEach((t, i) => {
    if (!t) return;
    if (t.path === path2 || byNormalForm && _normalizePath(t.path) === path2) matches.push(i);
  });
  const [only] = matches;
  if (matches.length === 1 && only !== void 0) return { index: only, ambiguous: false };
  return { index: -1, ambiguous: matches.length > 1 };
}

// packages/toolfab/src/lib/replaces.ts
import { basename as basename3, relative as relative2, resolve as resolve2 } from "node:path";

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/generated/syntax-schema.js
var SYNTAX_SCHEMA = {
  ArithmCmd: {
    node: true,
    fields: {
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Unsigned: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ArithmExp: {
    node: true,
    fields: {
      Bracket: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Unsigned: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ArrayElem: {
    node: true,
    fields: {
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Value: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  ArrayExpr: {
    node: true,
    fields: {
      Elems: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "ArrayElem"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Assign: {
    node: true,
    fields: {
      Append: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Array: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArrayExpr"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Naked: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Value: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  BinaryArithm: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinAritOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Y: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  BinaryCmd: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinCmdOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Y: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      }
    }
  },
  BinaryTest: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinTestOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      },
      Y: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  Block: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  BraceExp: {
    node: true,
    fields: {
      Elems: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Sequence: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CStyleLoop: {
    node: true,
    fields: {
      Cond: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Init: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Post: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CallExpr: {
    node: true,
    fields: {
      Args: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Assigns: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Assign"
      }
    }
  },
  CaseClause: {
    node: true,
    fields: {
      Braces: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Case: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Esac: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      In: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Items: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "CaseItem"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  CaseItem: {
    node: true,
    fields: {
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "CaseOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Patterns: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  CmdSubst: {
    node: true,
    fields: {
      Backquotes: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ReplyVar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      TempFile: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Comment: {
    node: true,
    fields: {
      Hash: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Text: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CoprocClause: {
    node: true,
    fields: {
      Coproc: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      Stmt: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      }
    }
  },
  DblQuoted: {
    node: true,
    fields: {
      Dollar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Parts: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "WordPart"
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  DeclClause: {
    node: true,
    fields: {
      Args: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Assign"
      },
      Variant: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  },
  Expansion: {
    node: false,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ParExpOperator"
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  ExtGlob: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "GlobOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Pattern: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  },
  File: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Name: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  FlagsArithm: {
    node: true,
    fields: {
      Flags: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ForClause: {
    node: true,
    fields: {
      Braces: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Do: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      DoLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      DoPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      DonePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ForPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Loop: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Loop"
      },
      Select: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  FuncDecl: {
    node: true,
    fields: {
      Body: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Names: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Lit"
      },
      Parens: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      RsrvWord: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  IfClause: {
    node: true,
    fields: {
      Cond: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      CondLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Else: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "IfClause"
      },
      FiPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Then: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      ThenLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      ThenPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  LetClause: {
    node: true,
    fields: {
      Exprs: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "ArithmExpr"
      },
      Let: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Lit: {
    node: true,
    fields: {
      Value: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ValueEnd: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ValuePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  ParamExp: {
    node: true,
    fields: {
      Dollar: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Excl: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Exp: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Expansion"
      },
      Flags: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      GlobSubst: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      IsSet: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Length: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Modifiers: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Lit"
      },
      Names: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ParNamesOperator"
      },
      NestedParam: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "WordPart"
      },
      Param: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Rbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      RcExpand: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Repl: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Replace"
      },
      Short: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Slice: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Slice"
      },
      Split: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Width: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  ParenArithm: {
    node: true,
    fields: {
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ParenTest: {
    node: true,
    fields: {
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  ProcSubst: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ProcOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  Redirect: {
    node: true,
    fields: {
      Hdoc: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      N: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "RedirOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  Replace: {
    node: false,
    fields: {
      All: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Orig: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      With: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  SglQuoted: {
    node: true,
    fields: {
      Dollar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Value: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Slice: {
    node: false,
    fields: {
      Length: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Offset: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  Stmt: {
    node: true,
    fields: {
      Background: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Cmd: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Command"
      },
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Coprocess: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Disown: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Negated: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Redirs: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Redirect"
      },
      Semicolon: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Subshell: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  TestClause: {
    node: true,
    fields: {
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  TestDecl: {
    node: true,
    fields: {
      Body: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Description: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  TimeClause: {
    node: true,
    fields: {
      PosixFormat: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmt: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Time: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  UnaryArithm: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "UnAritOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Post: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  UnaryTest: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "UnTestOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  WhileClause: {
    node: true,
    fields: {
      Cond: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      CondLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Do: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      DoLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      DoPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      DonePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Until: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      WhilePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Word: {
    node: true,
    fields: {
      Parts: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "WordPart"
      }
    }
  },
  WordIter: {
    node: true,
    fields: {
      InPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Items: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  }
};
var SYNTAX_INTERFACES = {
  ArithmExpr: ["BinaryArithm", "FlagsArithm", "ParenArithm", "UnaryArithm", "Word"],
  Command: [
    "ArithmCmd",
    "BinaryCmd",
    "Block",
    "CallExpr",
    "CaseClause",
    "CoprocClause",
    "DeclClause",
    "ForClause",
    "FuncDecl",
    "IfClause",
    "LetClause",
    "Subshell",
    "TestClause",
    "TestDecl",
    "TimeClause",
    "WhileClause"
  ],
  Loop: ["CStyleLoop", "WordIter"],
  Node: [
    "ArithmCmd",
    "ArithmExp",
    "ArrayElem",
    "ArrayExpr",
    "Assign",
    "BinaryArithm",
    "BinaryCmd",
    "BinaryTest",
    "Block",
    "BraceExp",
    "CStyleLoop",
    "CallExpr",
    "CaseClause",
    "CaseItem",
    "CmdSubst",
    "Comment",
    "CoprocClause",
    "DblQuoted",
    "DeclClause",
    "ExtGlob",
    "File",
    "FlagsArithm",
    "ForClause",
    "FuncDecl",
    "IfClause",
    "LetClause",
    "Lit",
    "ParamExp",
    "ParenArithm",
    "ParenTest",
    "ProcSubst",
    "Redirect",
    "SglQuoted",
    "Stmt",
    "Subshell",
    "TestClause",
    "TestDecl",
    "TimeClause",
    "UnaryArithm",
    "UnaryTest",
    "WhileClause",
    "Word",
    "WordIter"
  ],
  TestExpr: ["BinaryTest", "ParenTest", "UnaryTest", "Word"],
  WordPart: [
    "ArithmExp",
    "BraceExp",
    "CmdSubst",
    "DblQuoted",
    "ExtGlob",
    "Lit",
    "ParamExp",
    "ProcSubst",
    "SglQuoted"
  ]
};

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/deep-freeze.js
function deepFreeze(value) {
  if (value !== null && (typeof value === "object" || typeof value === "function")) {
    for (const key of Object.getOwnPropertyNames(value)) {
      const prop = value[key];
      if (prop !== null && typeof prop === "object") {
        deepFreeze(prop);
      }
    }
    Object.freeze(value);
  }
  return value;
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/errors.js
var ShAstError = class extends Error {
};
var ShInternalError = class extends ShAstError {
  code = "SH_AST_INTERNAL";
  constructor(message) {
    super(message);
    this.name = "ShInternalError";
  }
};
var ShParseMaxDepthError = class extends ShAstError {
  code = "SH_AST_PARSE_MAX_DEPTH";
  /** Fixed maximum native node-nesting units; not caller-configurable. */
  maxDepth;
  /**
   * Native node work at the rejected entry, greater than {@link ShParseMaxDepthError.maxDepth}.
   * Units describe native parser work, not a lexical estimate or a count of
   * runtime stack frames.
   */
  estimatedDepth;
  constructor(maxDepth, estimatedDepth) {
    super(`parseSync: native parser node work (${String(estimatedDepth)} units) exceeds the maximum this bridge accepts (${String(maxDepth)}) \u2014 refusing this input without a partial result.`);
    this.name = "ShParseMaxDepthError";
    this.maxDepth = maxDepth;
    this.estimatedDepth = estimatedDepth;
  }
};

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-errors.js
var ParseError = class extends ShAstError {
  Message;
  Filename;
  Pos;
  Text;
  Incomplete;
  File;
  /** Identifies a source grammar failure independently of its display text. */
  code = "SH_AST_SYNTAX_PARSE";
  /**
   * Keeps the original Go fields. Message is the formatted upstream error;
   * Text is its unformatted diagnostic, and File is the result returned with it.
   */
  constructor(Message, Filename, Pos, Text, Incomplete, File) {
    super(displayMessage(Message));
    this.Message = Message;
    this.Filename = Filename;
    this.Pos = Pos;
    this.Text = Text;
    this.Incomplete = Incomplete;
    this.File = File;
    this.name = "ParseError";
  }
};
var LangError = class extends ShAstError {
  Message;
  Filename;
  Pos;
  Feature;
  Langs;
  LangUsed;
  File;
  /** Identifies a dialect-specific syntax failure. */
  code = "SH_AST_SYNTAX_LANG";
  /** Preserves the feature, permitted variants, actual variant and partial tree. */
  constructor(Message, Filename, Pos, Feature, Langs, LangUsed, File) {
    super(displayMessage(Message));
    this.Message = Message;
    this.Filename = Filename;
    this.Pos = Pos;
    this.Feature = Feature;
    this.Langs = Langs;
    this.LangUsed = LangUsed;
    this.File = File;
    this.name = "LangError";
  }
};
var InputError = class extends ShAstError {
  Message;
  /** Identifies caller input that cannot be passed faithfully to the operation. */
  code = "SH_AST_SYNTAX_INPUT";
  /** Retains exact upstream message bytes even when Error.message needs text. */
  constructor(Message) {
    super(displayMessage(Message));
    this.Message = Message;
    this.name = "InputError";
  }
};
function displayMessage(value) {
  return typeof value === "string" ? value : new TextDecoder().decode(value);
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-operator.js
function operatorMaximum(family) {
  return family === "OptState" ? 255 : 4294967295;
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-wire.js
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function assertUnicodeString(value) {
  for (const character of value) {
    const point = character.codePointAt(0);
    if (point !== void 0 && point >= 55296 && point <= 57343) {
      throw new InputError("A string contains an unpaired UTF-16 surrogate; supply exact bytes instead");
    }
  }
}
function encodeWire(value) {
  const ancestors = /* @__PURE__ */ new Set();
  const stack = [];
  const begin2 = (item) => {
    if (typeof item === "string") {
      assertUnicodeString(item);
      return JSON.stringify(item);
    }
    if (typeof item === "bigint")
      return `{"Int":${JSON.stringify(item.toString())}}`;
    if (item instanceof Uint8Array)
      return `{"Bytes":${JSON.stringify(Buffer.from(item).toString("base64"))}}`;
    if (item === null)
      return "null";
    if (typeof item === "boolean")
      return item ? "true" : "false";
    if (typeof item === "number") {
      if (!Number.isSafeInteger(item))
        throw new InputError("Numeric values must be safe integers; use bigint for 64-bit arguments");
      return JSON.stringify(item);
    }
    if (typeof item !== "object")
      throw new InputError("Syntax wire values must be data records, arrays, bytes, or scalar values");
    if (ancestors.has(item))
      throw new InputError("Syntax records cannot contain cycles");
    ancestors.add(item);
    if (Array.isArray(item)) {
      stack.push({
        source: item,
        entries: null,
        length: item.length,
        index: 0,
        text: "["
      });
      return void 0;
    }
    if (!isRecord2(item))
      throw new InputError("Expected a syntax data record");
    const entries = Object.entries(item);
    stack.push({
      source: item,
      entries,
      length: entries.length,
      index: 0,
      text: "{"
    });
    return void 0;
  };
  const root = begin2(value);
  if (root !== void 0)
    return root;
  let result = "";
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index === frame.length) {
      stack.pop();
      ancestors.delete(frame.source);
      const text = frame.text + (frame.entries === null ? "]" : "}");
      if (stack.length === 0) {
        result = text;
        break;
      }
      stack[stack.length - 1].text += text;
      continue;
    }
    const slot = frame.index++;
    const separator = slot === 0 ? "" : ",";
    if (frame.entries === null) {
      const items = frame.source;
      frame.text += separator + (slot in items ? begin2(items[slot]) ?? "" : "null");
    } else {
      const [key, child] = frame.entries[slot];
      frame.text += separator + JSON.stringify(key) + ":" + (begin2(child) ?? "");
    }
  }
  return result;
}
function decodeWire(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    throw new ShInternalError(`Invalid syntax bridge JSON: ${String(cause)}`);
  }
  if (!mayContainBytesTag(text))
    return parsed;
  const stack = [];
  const begin2 = (item) => {
    if (Array.isArray(item)) {
      stack.push({ container: item, keys: null, index: 0 });
      return item;
    }
    if (!isRecord2(item))
      return item;
    const keys = Object.keys(item);
    if (keys.length === 1 && typeof item.Bytes === "string") {
      const bytes = Buffer.from(item.Bytes, "base64");
      if (bytes.toString("base64") !== item.Bytes)
        throw new ShInternalError("Invalid base64 in syntax bridge response");
      return new Uint8Array(bytes);
    }
    stack.push({ container: item, keys, index: 0 });
    return item;
  };
  const root = begin2(parsed);
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.keys === null) {
      const items = frame.container;
      if (frame.index >= items.length) {
        stack.pop();
        continue;
      }
      const index = frame.index++;
      const child = items[index];
      const restored = begin2(child);
      if (restored !== child)
        items[index] = restored;
    } else {
      if (frame.index >= frame.keys.length) {
        stack.pop();
        continue;
      }
      const record = frame.container;
      const key = frame.keys[frame.index++];
      const child = record[key];
      const restored = begin2(child);
      if (restored !== child) {
        Object.defineProperty(record, key, {
          value: restored,
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
    }
  }
  return root;
}
function mayContainBytesTag(text) {
  return text.includes('"Bytes"');
}
function positionFromTuple(tuple) {
  if (tuple.length !== 4)
    return void 0;
  const [Offset, Line, Col, flags] = tuple;
  if (typeof Offset !== "number" || typeof Line !== "number" || typeof Col !== "number" || typeof flags !== "number" || !Number.isInteger(flags) || flags < 0 || flags > 7)
    return void 0;
  return {
    Offset,
    Line,
    Col,
    IsValid: (flags & 1) !== 0,
    IsRecovered: (flags & 2) !== 0,
    OffsetOverflow: (flags & 4) !== 0
  };
}
function isGoString(value) {
  return typeof value === "string" || value instanceof Uint8Array;
}
function isSyntaxPos(value) {
  if (!isRecord2(value))
    return false;
  const uint = (item, maximum2) => typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= maximum2;
  const shape = Object.keys(value).length === 6 && uint(value.Offset, 4294967295 - 11) && uint(value.Line, 262143) && uint(value.Col, 16383) && typeof value.IsValid === "boolean" && typeof value.IsRecovered === "boolean" && typeof value.OffsetOverflow === "boolean";
  if (!shape)
    return false;
  if (value.IsRecovered) {
    return value.OffsetOverflow === true && value.IsValid === false && value.Offset === 0 && value.Line === 0 && value.Col === 0;
  }
  if (value.OffsetOverflow)
    return value.IsValid === false && value.Offset === 0;
  return value.IsValid === (value.Line !== 0 || value.Col !== 0);
}
function isTypedNil(value, implementers) {
  return isRecord2(value) && value.Type === "TypedNil" && typeof value.Kind === "string" && Object.keys(value).length === 2 && implementers.includes(value.Kind);
}
var FIELD_ENTRIES = /* @__PURE__ */ new Map();
function fieldEntries(type) {
  let entries = FIELD_ENTRIES.get(type);
  if (entries === void 0) {
    entries = Object.entries(SYNTAX_SCHEMA[type].fields);
    FIELD_ENTRIES.set(type, entries);
  }
  return entries;
}
function openRecord(value, check, stack) {
  if (!isRecord2(value) || typeof value.Type !== "string" || check.active?.has(value))
    return false;
  if (!Object.hasOwn(SYNTAX_SCHEMA, value.Type))
    return false;
  const fields = fieldEntries(value.Type);
  if (Object.keys(value).length !== fields.length + 1)
    return false;
  check.active?.add(value);
  stack.push({ value, fields, field: 0, items: null, item: 0 });
  return true;
}
function checkScalar(value, field) {
  switch (field.kind) {
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return isGoString(value);
    case "position":
      return isSyntaxPos(value);
    case "operator":
      return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= operatorMaximum(field.type);
    case "struct":
      return isRecord2(value) && value.Type === field.type ? value : false;
    case "interface":
      if (!(isRecord2(value) && typeof value.Type === "string" && field.type !== null && Object.hasOwn(SYNTAX_INTERFACES, field.type)))
        return false;
      if (isTypedNil(value, SYNTAX_INTERFACES[field.type]))
        return true;
      return SYNTAX_INTERFACES[field.type].includes(value.Type) ? value : false;
  }
}
function matchesRecord(root, check) {
  const stack = [];
  if (!openRecord(root, check, stack))
    return false;
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    let descend;
    if (frame.items !== null) {
      const [, field] = frame.fields[frame.field];
      if (frame.item >= frame.items.length) {
        frame.items = null;
        frame.field++;
        continue;
      }
      const item = frame.items[frame.item++];
      if (item === null) {
        if (!field.elementNullable)
          return false;
        continue;
      }
      const outcome = checkScalar(item, field);
      if (outcome === false)
        return false;
      if (outcome !== true)
        descend = outcome;
    } else if (frame.field === frame.fields.length) {
      stack.pop();
      check.active?.delete(frame.value);
      continue;
    } else {
      const [name, field] = frame.fields[frame.field];
      if (!Object.hasOwn(frame.value, name))
        return false;
      let child = frame.value[name];
      if (check.restore && field.kind === "position" && Array.isArray(child)) {
        const position2 = positionFromTuple(child);
        if (position2 === void 0)
          return false;
        frame.value[name] = child = position2;
      }
      if (child === null) {
        if (!field.nullable)
          return false;
        frame.field++;
        continue;
      }
      if (field.slice) {
        if (!Array.isArray(child))
          return false;
        frame.items = child;
        frame.item = 0;
        continue;
      }
      const outcome = checkScalar(child, field);
      if (outcome === false)
        return false;
      frame.field++;
      if (outcome !== true)
        descend = outcome;
    }
    if (descend !== void 0 && !openRecord(descend, check, stack))
      return false;
  }
  return true;
}
function isSyntaxNode(value) {
  if (isTypedNil(value, SYNTAX_INTERFACES.Node))
    return true;
  return isRecord2(value) && typeof value.Type === "string" && Object.hasOwn(SYNTAX_SCHEMA, value.Type) && SYNTAX_SCHEMA[value.Type].node && matchesRecord(value, { active: /* @__PURE__ */ new Set(), restore: false });
}
function isSyntaxFile(value) {
  return isSyntaxNode(value) && value.Type === "File";
}
function restoreSyntaxFile(value) {
  return isRecord2(value) && value.Type === "File" && matchesRecord(value, RESTORING);
}
var RESTORING = { active: null, restore: true };

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/wasm-instance.js
import fs2 from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/shim/wasm_exec.js
(() => {
  const enosys = () => {
    const err = new Error("not implemented");
    err.code = "ENOSYS";
    return err;
  };
  if (!globalThis.fs) {
    let outputBuf = "";
    globalThis.fs = {
      constants: {
        O_WRONLY: -1,
        O_RDWR: -1,
        O_CREAT: -1,
        O_TRUNC: -1,
        O_APPEND: -1,
        O_EXCL: -1,
        O_DIRECTORY: -1
      },
      // unused
      writeSync(fd, buf) {
        outputBuf += decoder2.decode(buf);
        const nl = outputBuf.lastIndexOf("\n");
        if (nl != -1) {
          console.log(outputBuf.substring(0, nl));
          outputBuf = outputBuf.substring(nl + 1);
        }
        return buf.length;
      },
      write(fd, buf, offset, length, position2, callback) {
        if (offset !== 0 || length !== buf.length || position2 !== null) {
          callback(enosys());
          return;
        }
        const n = this.writeSync(fd, buf);
        callback(null, n);
      },
      chmod(path2, mode, callback) {
        callback(enosys());
      },
      chown(path2, uid, gid, callback) {
        callback(enosys());
      },
      close(fd, callback) {
        callback(enosys());
      },
      fchmod(fd, mode, callback) {
        callback(enosys());
      },
      fchown(fd, uid, gid, callback) {
        callback(enosys());
      },
      fstat(fd, callback) {
        callback(enosys());
      },
      fsync(fd, callback) {
        callback(null);
      },
      ftruncate(fd, length, callback) {
        callback(enosys());
      },
      lchown(path2, uid, gid, callback) {
        callback(enosys());
      },
      link(path2, link, callback) {
        callback(enosys());
      },
      lstat(path2, callback) {
        callback(enosys());
      },
      mkdir(path2, perm, callback) {
        callback(enosys());
      },
      open(path2, flags, mode, callback) {
        callback(enosys());
      },
      read(fd, buffer, offset, length, position2, callback) {
        callback(enosys());
      },
      readdir(path2, callback) {
        callback(enosys());
      },
      readlink(path2, callback) {
        callback(enosys());
      },
      rename(from, to, callback) {
        callback(enosys());
      },
      rmdir(path2, callback) {
        callback(enosys());
      },
      stat(path2, callback) {
        callback(enosys());
      },
      symlink(path2, link, callback) {
        callback(enosys());
      },
      truncate(path2, length, callback) {
        callback(enosys());
      },
      unlink(path2, callback) {
        callback(enosys());
      },
      utimes(path2, atime, mtime, callback) {
        callback(enosys());
      }
    };
  }
  if (!globalThis.process) {
    globalThis.process = {
      getuid() {
        return -1;
      },
      getgid() {
        return -1;
      },
      geteuid() {
        return -1;
      },
      getegid() {
        return -1;
      },
      getgroups() {
        throw enosys();
      },
      pid: -1,
      ppid: -1,
      umask() {
        throw enosys();
      },
      cwd() {
        throw enosys();
      },
      chdir() {
        throw enosys();
      }
    };
  }
  if (!globalThis.path) {
    globalThis.path = {
      resolve(...pathSegments) {
        return pathSegments.join("/");
      }
    };
  }
  if (!globalThis.crypto) {
    throw new Error(
      "globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)"
    );
  }
  if (!globalThis.performance) {
    throw new Error(
      "globalThis.performance is not available, polyfill required (performance.now only)"
    );
  }
  if (!globalThis.TextEncoder) {
    throw new Error("globalThis.TextEncoder is not available, polyfill required");
  }
  if (!globalThis.TextDecoder) {
    throw new Error("globalThis.TextDecoder is not available, polyfill required");
  }
  const encoder2 = new TextEncoder("utf-8");
  const decoder2 = new TextDecoder("utf-8");
  globalThis.Go = class {
    constructor() {
      this.argv = ["js"];
      this.env = {};
      this.exit = (code) => {
        if (code !== 0) {
          console.warn("exit code:", code);
        }
      };
      this._exitPromise = new Promise((resolve4) => {
        this._resolveExitPromise = resolve4;
      });
      this._pendingEvent = null;
      this._scheduledTimeouts = /* @__PURE__ */ new Map();
      this._nextCallbackTimeoutID = 1;
      const setInt64 = (addr, v) => {
        this.mem.setUint32(addr + 0, v, true);
        this.mem.setUint32(addr + 4, Math.floor(v / 4294967296), true);
      };
      const setInt32 = (addr, v) => {
        this.mem.setUint32(addr + 0, v, true);
      };
      const getInt64 = (addr) => {
        const low = this.mem.getUint32(addr + 0, true);
        const high = this.mem.getInt32(addr + 4, true);
        return low + high * 4294967296;
      };
      const loadValue = (addr) => {
        const f = this.mem.getFloat64(addr, true);
        if (f === 0) {
          return void 0;
        }
        if (!isNaN(f)) {
          return f;
        }
        const id = this.mem.getUint32(addr, true);
        return this._values[id];
      };
      const storeValue = (addr, v) => {
        const nanHead = 2146959360;
        if (typeof v === "number" && v !== 0) {
          if (isNaN(v)) {
            this.mem.setUint32(addr + 4, nanHead, true);
            this.mem.setUint32(addr, 0, true);
            return;
          }
          this.mem.setFloat64(addr, v, true);
          return;
        }
        if (v === void 0) {
          this.mem.setFloat64(addr, 0, true);
          return;
        }
        let id = this._ids.get(v);
        if (id === void 0) {
          id = this._idPool.pop();
          if (id === void 0) {
            id = this._values.length;
          }
          this._values[id] = v;
          this._goRefCounts[id] = 0;
          this._ids.set(v, id);
        }
        this._goRefCounts[id]++;
        let typeFlag = 0;
        switch (typeof v) {
          case "object":
            if (v !== null) {
              typeFlag = 1;
            }
            break;
          case "string":
            typeFlag = 2;
            break;
          case "symbol":
            typeFlag = 3;
            break;
          case "function":
            typeFlag = 4;
            break;
        }
        this.mem.setUint32(addr + 4, nanHead | typeFlag, true);
        this.mem.setUint32(addr, id, true);
      };
      const loadSlice = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return new Uint8Array(this._inst.exports.mem.buffer, array, len);
      };
      const loadSliceOfValues = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        const a = new Array(len);
        for (let i = 0; i < len; i++) {
          a[i] = loadValue(array + i * 8);
        }
        return a;
      };
      const loadString = (addr) => {
        const saddr = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return decoder2.decode(new DataView(this._inst.exports.mem.buffer, saddr, len));
      };
      const testCallExport = (a, b) => {
        this._inst.exports.testExport0();
        return this._inst.exports.testExport(a, b);
      };
      const timeOrigin = Date.now() - performance.now();
      this.importObject = {
        _gotest: {
          add: (a, b) => a + b,
          callExport: testCallExport
        },
        gojs: {
          // Go's SP does not change as long as no Go code is running. Some operations (e.g. calls, getters and setters)
          // may synchronously trigger a Go event handler. This makes Go code get executed in the middle of the imported
          // function. A goroutine can switch to a new stack if the current stack is too small (see morestack function).
          // This changes the SP, thus we have to update the SP used by the imported function.
          // func wasmExit(code int32)
          "runtime.wasmExit": (sp) => {
            sp >>>= 0;
            const code = this.mem.getInt32(sp + 8, true);
            this.exited = true;
            delete this._inst;
            delete this._values;
            delete this._goRefCounts;
            delete this._ids;
            delete this._idPool;
            this.exit(code);
          },
          // func wasmWrite(fd uintptr, p unsafe.Pointer, n int32)
          "runtime.wasmWrite": (sp) => {
            sp >>>= 0;
            const fd = getInt64(sp + 8);
            const p = getInt64(sp + 16);
            const n = this.mem.getInt32(sp + 24, true);
            fs.writeSync(fd, new Uint8Array(this._inst.exports.mem.buffer, p, n));
          },
          // func resetMemoryDataView()
          "runtime.resetMemoryDataView": (sp) => {
            sp >>>= 0;
            this.mem = new DataView(this._inst.exports.mem.buffer);
          },
          // func nanotime1() int64
          "runtime.nanotime1": (sp) => {
            sp >>>= 0;
            setInt64(sp + 8, (timeOrigin + performance.now()) * 1e6);
          },
          // func walltime() (sec int64, nsec int32)
          "runtime.walltime": (sp) => {
            sp >>>= 0;
            const msec = (/* @__PURE__ */ new Date()).getTime();
            setInt64(sp + 8, msec / 1e3);
            this.mem.setInt32(sp + 16, msec % 1e3 * 1e6, true);
          },
          // func scheduleTimeoutEvent(delay int64) int32
          "runtime.scheduleTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this._nextCallbackTimeoutID;
            this._nextCallbackTimeoutID++;
            this._scheduledTimeouts.set(
              id,
              setTimeout(
                () => {
                  this._resume();
                  while (this._scheduledTimeouts.has(id)) {
                    console.warn("scheduleTimeoutEvent: missed timeout event");
                    this._resume();
                  }
                },
                getInt64(sp + 8)
              )
            );
            this.mem.setInt32(sp + 16, id, true);
          },
          // func clearTimeoutEvent(id int32)
          "runtime.clearTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this.mem.getInt32(sp + 8, true);
            clearTimeout(this._scheduledTimeouts.get(id));
            this._scheduledTimeouts.delete(id);
          },
          // func getRandomData(r []byte)
          "runtime.getRandomData": (sp) => {
            sp >>>= 0;
            crypto.getRandomValues(loadSlice(sp + 8));
          },
          // func finalizeRef(v ref)
          "syscall/js.finalizeRef": (sp) => {
            sp >>>= 0;
            const id = this.mem.getUint32(sp + 8, true);
            this._goRefCounts[id]--;
            if (this._goRefCounts[id] === 0) {
              const v = this._values[id];
              this._values[id] = null;
              this._ids.delete(v);
              this._idPool.push(id);
            }
          },
          // func stringVal(value string) ref
          "syscall/js.stringVal": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, loadString(sp + 8));
          },
          // func valueGet(v ref, p string) ref
          "syscall/js.valueGet": (sp) => {
            sp >>>= 0;
            const result = Reflect.get(loadValue(sp + 8), loadString(sp + 16));
            sp = this._inst.exports.getsp() >>> 0;
            storeValue(sp + 32, result);
          },
          // func valueSet(v ref, p string, x ref)
          "syscall/js.valueSet": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), loadString(sp + 16), loadValue(sp + 32));
          },
          // func valueDelete(v ref, p string)
          "syscall/js.valueDelete": (sp) => {
            sp >>>= 0;
            Reflect.deleteProperty(loadValue(sp + 8), loadString(sp + 16));
          },
          // func valueIndex(v ref, i int) ref
          "syscall/js.valueIndex": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, Reflect.get(loadValue(sp + 8), getInt64(sp + 16)));
          },
          // valueSetIndex(v ref, i int, x ref)
          "syscall/js.valueSetIndex": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), getInt64(sp + 16), loadValue(sp + 24));
          },
          // func valueCall(v ref, m string, args []ref) (ref, bool)
          "syscall/js.valueCall": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const m = Reflect.get(v, loadString(sp + 16));
              const args = loadSliceOfValues(sp + 32);
              const result = Reflect.apply(m, v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, result);
              this.mem.setUint8(sp + 64, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, err);
              this.mem.setUint8(sp + 64, 0);
            }
          },
          // func valueInvoke(v ref, args []ref) (ref, bool)
          "syscall/js.valueInvoke": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.apply(v, void 0, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueNew(v ref, args []ref) (ref, bool)
          "syscall/js.valueNew": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.construct(v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueLength(v ref) int
          "syscall/js.valueLength": (sp) => {
            sp >>>= 0;
            setInt64(sp + 16, parseInt(loadValue(sp + 8).length));
          },
          // valuePrepareString(v ref) (ref, int)
          "syscall/js.valuePrepareString": (sp) => {
            sp >>>= 0;
            const str = encoder2.encode(String(loadValue(sp + 8)));
            storeValue(sp + 16, str);
            setInt64(sp + 24, str.length);
          },
          // valueLoadString(v ref, b []byte)
          "syscall/js.valueLoadString": (sp) => {
            sp >>>= 0;
            const str = loadValue(sp + 8);
            loadSlice(sp + 16).set(str);
          },
          // func valueInstanceOf(v ref, t ref) bool
          "syscall/js.valueInstanceOf": (sp) => {
            sp >>>= 0;
            this.mem.setUint8(sp + 24, loadValue(sp + 8) instanceof loadValue(sp + 16) ? 1 : 0);
          },
          // func copyBytesToGo(dst []byte, src ref) (int, bool)
          "syscall/js.copyBytesToGo": (sp) => {
            sp >>>= 0;
            const dst = loadSlice(sp + 8);
            const src = loadValue(sp + 32);
            if (!(src instanceof Uint8Array || src instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          // func copyBytesToJS(dst ref, src []byte) (int, bool)
          "syscall/js.copyBytesToJS": (sp) => {
            sp >>>= 0;
            const dst = loadValue(sp + 8);
            const src = loadSlice(sp + 16);
            if (!(dst instanceof Uint8Array || dst instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          debug: (value) => {
            console.log(value);
          }
        }
      };
    }
    async run(instance) {
      if (!(instance instanceof WebAssembly.Instance)) {
        throw new Error("Go.run: WebAssembly.Instance expected");
      }
      this._inst = instance;
      this.mem = new DataView(this._inst.exports.mem.buffer);
      this._values = [
        // JS values that Go currently has references to, indexed by reference id
        NaN,
        0,
        null,
        true,
        false,
        globalThis,
        this
      ];
      this._goRefCounts = new Array(this._values.length).fill(Infinity);
      this._ids = /* @__PURE__ */ new Map([
        // mapping from JS values to reference ids
        [0, 1],
        [null, 2],
        [true, 3],
        [false, 4],
        [globalThis, 5],
        [this, 6]
      ]);
      this._idPool = [];
      this.exited = false;
      let offset = 4096;
      const strPtr = (str) => {
        const ptr = offset;
        const bytes = encoder2.encode(str + "\0");
        new Uint8Array(this.mem.buffer, offset, bytes.length).set(bytes);
        offset += bytes.length;
        if (offset % 8 !== 0) {
          offset += 8 - offset % 8;
        }
        return ptr;
      };
      const argc = this.argv.length;
      const argvPtrs = [];
      this.argv.forEach((arg) => {
        argvPtrs.push(strPtr(arg));
      });
      argvPtrs.push(0);
      const keys = Object.keys(this.env).sort();
      keys.forEach((key) => {
        argvPtrs.push(strPtr(`${key}=${this.env[key]}`));
      });
      argvPtrs.push(0);
      const argv = offset;
      argvPtrs.forEach((ptr) => {
        this.mem.setUint32(offset, ptr, true);
        this.mem.setUint32(offset + 4, 0, true);
        offset += 8;
      });
      const wasmMinDataAddr = 4096 + 8192;
      if (offset >= wasmMinDataAddr) {
        throw new Error("total length of command line and environment variables exceeds limit");
      }
      this._inst.exports.run(argc, argv);
      if (this.exited) {
        this._resolveExitPromise();
      }
      await this._exitPromise;
    }
    _resume() {
      if (this.exited) {
        throw new Error("Go program has already exited");
      }
      this._inst.exports.resume();
      if (this.exited) {
        this._resolveExitPromise();
      }
    }
    _makeFuncWrapper(id) {
      const go = this;
      return function() {
        const event = { id, this: this, args: arguments };
        go._pendingEvent = event;
        go._resume();
        return event.result;
      };
    }
  };
})();

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/shim/sh-ast.wasm
var sh_ast_default = "./sh-ast.wasm";

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/wasm-instance.js
var here = path.dirname(fileURLToPath(import.meta.url));
var wasmPath = new URL(sh_ast_default, import.meta.url);
function isShimExports(value) {
  const candidate = value;
  return candidate.mem instanceof WebAssembly.Memory && typeof candidate.alloc === "function" && typeof candidate.free === "function";
}
var wasmModule;
var shimExports;
function ensureInstance() {
  if (shimExports)
    return shimExports;
  wasmModule ??= new WebAssembly.Module(fs2.readFileSync(wasmPath));
  const go = new Go();
  const instance = new WebAssembly.Instance(wasmModule, go.importObject);
  void go.run(instance);
  if (!isShimExports(instance.exports)) {
    throw new ShInternalError("bridge: WASM shim did not export the expected alloc/free/mem linear-memory ABI");
  }
  shimExports = instance.exports;
  return shimExports;
}
function toAddress(raw) {
  return raw >>> 0;
}
function viewMemory(memory, ptr, len) {
  try {
    return len === void 0 ? new Uint8Array(memory.buffer) : new Uint8Array(memory.buffer, ptr, len);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ShInternalError(`The syntax bridge could not address WASM linear memory (address ${String(ptr)}, ${String(len ?? "whole buffer")} bytes); memory may be exhausted: ${error.message}`);
    }
    throw error;
  }
}
var encoder = new TextEncoder();
var decoder = new TextDecoder();
function callSyntax(operation, payload, options = "{}") {
  const exports = ensureInstance();
  const process2 = exports.syntaxProcess;
  if (typeof process2 !== "function") {
    throw new ShInternalError("The installed WASM asset does not export the lossless syntax protocol");
  }
  const allocations = [];
  const write = (bytes) => {
    const ptr = toAddress(exports.alloc(bytes.length));
    allocations.push(ptr);
    if (ptr === 0)
      throw new ShInternalError("The syntax bridge returned a null input allocation");
    viewMemory(exports.mem, ptr, bytes.length).set(bytes);
    return { ptr, len: bytes.length };
  };
  try {
    const op = write(encoder.encode(operation));
    const input = write(payload);
    const opts = write(encoder.encode(options));
    const result = toAddress(process2(op.ptr, op.len, input.ptr, input.len, opts.ptr, opts.len));
    if (result === 0)
      throw new ShInternalError("The syntax bridge returned a null result");
    allocations.push(result);
    const memory = viewMemory(exports.mem, result);
    if (result >= memory.length)
      throw new ShInternalError("The syntax bridge returned an out-of-bounds result");
    const end2 = memory.indexOf(0, result);
    if (end2 === -1)
      throw new ShInternalError("The syntax bridge result has no terminator");
    return decoder.decode(memory.subarray(result, end2));
  } finally {
    for (const ptr of allocations)
      exports.free(ptr);
  }
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax.js
function parseSync(source, options = {}) {
  return invokeParse("parse", source, options).file;
}
function invokeParse(operation, source, options) {
  if (typeof source !== "string" && !(source instanceof Uint8Array))
    throw new InputError("Source must be a string or Uint8Array");
  if (typeof source === "string")
    assertUnicodeString(source);
  const bytes = typeof source === "string" ? new TextEncoder().encode(source) : source;
  validateOptions(options);
  const result = decodeResponse(operation, bytes, encodeWire(options));
  const file = result.File === null ? null : restoreSyntaxFile(result.File) ? result.File : void 0;
  throwResponseError(result, file);
  if (!file)
    throw new ShInternalError("The syntax parser returned an incomplete or invalid File record");
  return { file, response: result };
}
function nodePos(node) {
  return positionOf("pos", node);
}
function nodeEnd(node) {
  return positionOf("end", node);
}
function validateOptions(options) {
  if (!isRecord2(options))
    throw new InputError("Parser options must be a data record");
  const allowed = /* @__PURE__ */ new Set(["Filename", "KeepComments", "Variant", "StopAt", "RecoverErrors"]);
  for (const [name, value] of Object.entries(options)) {
    if (!allowed.has(name))
      throw new InputError(`Unknown parser option: ${name}`);
    if ((name === "Filename" || name === "StopAt") && !isGoString(value))
      throw new InputError(`${name} must be a string or byte array`);
    if (name === "KeepComments" && typeof value !== "boolean")
      throw new InputError("KeepComments must be boolean");
    if ((name === "Variant" || name === "RecoverErrors") && typeof value !== "bigint" && (typeof value !== "number" || !Number.isSafeInteger(value))) {
      throw new InputError(`${name} must be a safe integer or bigint`);
    }
  }
}
function positionOf(operation, node) {
  if (!isSyntaxNode(node))
    throw new InputError("Expected a complete, acyclic upstream Node record");
  const result = invoke(operation, new TextEncoder().encode(encodeWire(node)));
  if (!isSyntaxPos(result.Position))
    throw new ShInternalError("The syntax bridge returned an invalid derived position");
  return result.Position;
}
function invoke(operation, payload, options = "{}") {
  const result = decodeResponse(operation, payload, options);
  throwResponseError(result, result.File === null ? null : isSyntaxFile(result.File) ? result.File : void 0);
  return result;
}
function decodeResponse(operation, payload, options) {
  const result = decodeWire(callSyntax(operation, payload, options));
  if (!isRecord2(result))
    throw new ShInternalError("The syntax bridge returned a non-record response");
  return result;
}
function throwResponseError(result, file) {
  if (result.Error !== void 0) {
    const error = result.Error;
    if (!isRecord2(error) || !isGoString(error.Message))
      throw new ShInternalError("The syntax bridge returned a malformed error");
    if (error.Kind === "InputError")
      throw new InputError(error.Message);
    if (error.Kind === "ParseDepthError") {
      if (typeof error.MaxDepth !== "number" || !Number.isSafeInteger(error.MaxDepth) || error.MaxDepth <= 0 || typeof error.Depth !== "number" || !Number.isSafeInteger(error.Depth) || error.Depth <= error.MaxDepth || Object.hasOwn(result, "File") || Object.hasOwn(result, "Positions") || Object.hasOwn(result, "PositionErrors")) {
        throw new ShInternalError("The syntax bridge returned a malformed parser resource refusal");
      }
      throw new ShParseMaxDepthError(error.MaxDepth, error.Depth);
    }
    if (error.Kind === "InternalError")
      throw new ShInternalError(typeof error.Message === "string" ? error.Message : new TextDecoder().decode(error.Message));
    if (file === void 0 || !isGoString(error.Filename) || !isSyntaxPos(error.Pos))
      throw new ShInternalError("The syntax bridge dropped a partial result or error position");
    if (error.Kind === "ParseError" && isGoString(error.Text) && typeof error.Incomplete === "boolean") {
      throw new ParseError(error.Message, error.Filename, error.Pos, error.Text, error.Incomplete, file);
    }
    if (error.Kind === "LangError" && isGoString(error.Feature) && Array.isArray(error.Langs) && error.Langs.every((lang) => typeof lang === "number" && Number.isSafeInteger(lang)) && typeof error.LangUsed === "number") {
      throw new LangError(error.Message, error.Filename, error.Pos, error.Feature, error.Langs, error.LangUsed, file);
    }
    throw new ShInternalError("The syntax bridge returned an unknown or incomplete upstream error");
  }
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-braces-input.js
var MAX_INPUT_RECORD_DEPTH = 256;
var FIELDS = /* @__PURE__ */ new Map();
function assertSplitBracesInputDepth(root) {
  if (!isRecord2(root) || root.Type !== "Word")
    return;
  const active = /* @__PURE__ */ new Set();
  const stack = [];
  const record = (value, parentDepth) => {
    if (!isRecord2(value) || typeof value.Type !== "string" || !Object.hasOwn(SYNTAX_SCHEMA, value.Type))
      return;
    if (active.has(value))
      throw new InputError("SplitBraces requires a complete, acyclic Word record");
    const depth = parentDepth + 1;
    checkDepth(depth);
    let fields = FIELDS.get(value.Type);
    if (fields === void 0) {
      fields = Object.entries(SYNTAX_SCHEMA[value.Type].fields);
      FIELDS.set(value.Type, fields);
    }
    active.add(value);
    stack.push({ kind: "record", value, fields, depth, next: 0 });
  };
  const scalar = (value, field, depth) => {
    if (field.kind === "position") {
      if (isSyntaxPos(value))
        checkDepth(depth + 1);
      return;
    }
    if (!isRecord2(value) || typeof value.Type !== "string")
      return;
    if (field.kind === "struct" && value.Type === field.type)
      record(value, depth);
    if (field.kind === "interface" && field.type !== null && Object.hasOwn(SYNTAX_INTERFACES, field.type) && SYNTAX_INTERFACES[field.type].includes(value.Type))
      record(value, depth);
  };
  record(root, 0);
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.kind === "slice") {
      if (frame.next >= frame.extent) {
        stack.pop();
        continue;
      }
      const value2 = frame.value[frame.next++];
      scalar(value2, frame.field, frame.depth);
      continue;
    }
    if (frame.next >= frame.fields.length) {
      active.delete(frame.value);
      stack.pop();
      continue;
    }
    const [name, field] = frame.fields[frame.next++];
    if (!Object.hasOwn(frame.value, name))
      continue;
    const value = frame.value[name];
    if (field.slice) {
      if (Array.isArray(value)) {
        stack.push({
          kind: "slice",
          value,
          field,
          depth: frame.depth,
          extent: value.length,
          next: 0
        });
      }
    } else {
      scalar(value, field, frame.depth);
    }
  }
}
function checkDepth(depth) {
  if (depth > MAX_INPUT_RECORD_DEPTH) {
    throw new ShInternalError(`SplitBraces input record depth ${String(depth)} exceeds the bridge transport limit ${String(MAX_INPUT_RECORD_DEPTH)}`);
  }
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-braces.js
function splitBraces(word) {
  const { originalParts, payload } = withinHostStack("input validation and encoding", () => {
    assertSplitBracesInputDepth(word);
    if (!isWordRecord(word)) {
      throw new InputError("SplitBraces requires a complete, acyclic Word record");
    }
    return { originalParts: word.Parts ?? [], payload: new TextEncoder().encode(encodeWire(word)) };
  });
  const response = withinHostStack("native transport", () => callSyntax("split-braces", payload));
  const result = withinHostStack("output decoding", () => decodeWire(response));
  if (!isRecord2(result)) {
    throw new ShInternalError("SplitBraces returned a non-record response");
  }
  if (result.Error !== void 0) {
    const error = result.Error;
    if (!isRecord2(error) || !isGoString(error.Message)) {
      throw new ShInternalError("SplitBraces returned a malformed error");
    }
    if (error.Kind === "InputError") {
      throw new InputError(error.Message);
    }
    if (error.Kind === "InternalError") {
      throw new ShInternalError(typeof error.Message === "string" ? error.Message : new TextDecoder().decode(error.Message));
    }
    throw new ShInternalError("SplitBraces returned an unknown error kind");
  }
  if (result.Changed === false && Object.keys(result).length === 1) {
    return false;
  }
  if (result.Changed !== true || Object.keys(result).length !== 3 || !Array.isArray(result.RetainedParts)) {
    throw new ShInternalError("SplitBraces returned an invalid transformation");
  }
  const transformed = withinHostStack("output validation", () => {
    if (!isWordRecord(result.Word)) {
      throw new ShInternalError("SplitBraces returned an invalid transformation");
    }
    return result.Word;
  });
  restorePartIdentities(transformed, result.RetainedParts, originalParts);
  word.Parts = transformed.Parts;
  return true;
}
function withinHostStack(stage, operation) {
  try {
    return operation();
  } catch (error) {
    if (!(error instanceof RangeError) || error.message !== "Maximum call stack size exceeded") {
      throw error;
    }
    const failure = new ShInternalError(`SplitBraces: host call stack exhausted during ${stage}: ${error.message}`);
    Object.defineProperty(failure, "cause", { value: error, configurable: true, writable: true });
    throw failure;
  }
}
function isWordRecord(value) {
  return isSyntaxNode(value) && value.Type === "Word";
}
function restorePartIdentities(transformed, retainedParts, originalParts) {
  const targets = [];
  const observed = /* @__PURE__ */ new Set();
  for (const retained of retainedParts) {
    if (!isRecord2(retained) || Object.keys(retained).length !== 2 || !isIndex(retained.Input) || retained.Input >= originalParts.length || !isPartPath(retained.Path)) {
      throw new ShInternalError("SplitBraces returned invalid input-part provenance");
    }
    const original = originalParts[retained.Input];
    const key = retained.Path.join("/");
    if (!Object.hasOwn(originalParts, retained.Input) || observed.has(key)) {
      throw new ShInternalError("SplitBraces returned invalid input-part provenance");
    }
    observed.add(key);
    targets.push({ ...retainedTarget(transformed, retained.Path), value: original });
  }
  for (const target of targets) {
    target.parts[target.index] = target.value;
  }
}
function isIndex(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function isPartPath(value) {
  return Array.isArray(value) && value.length % 2 === 1 && value.every(isIndex);
}
function retainedTarget(root, path2) {
  let word = root;
  for (let offset = 0; offset < path2.length; offset += 2) {
    const index = path2[offset];
    const parts = word.Parts;
    if (parts === null || index >= parts.length) {
      throw new ShInternalError("SplitBraces returned an invalid output-part route");
    }
    if (offset === path2.length - 1) {
      return { parts, index };
    }
    const part = parts[index];
    const elementIndex = path2[offset + 1];
    if (part?.Type !== "BraceExp") {
      throw new ShInternalError("SplitBraces returned an invalid output-part route");
    }
    const element = part.Elems?.[elementIndex];
    if (element === null || element === void 0) {
      throw new ShInternalError("SplitBraces returned an invalid output-part route");
    }
    word = element;
  }
  throw new ShInternalError("SplitBraces returned an empty output-part route");
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-walk-errors.js
var WalkPanicError = class extends ShAstError {
  /** Stable discriminator for traversal panics. @public */
  code = "SH_AST_WALK_PANIC";
  /** Exact upstream panic bytes; Error.message is only a display rendering. @public */
  Message;
  /** Retains the upstream panic text separately from its display rendering. @public */
  constructor(message) {
    super(typeof message === "string" ? message : new TextDecoder().decode(message));
    this.Message = message;
    this.name = "WalkPanicError";
  }
};
function nilDereference() {
  throw new WalkPanicError("runtime error: invalid memory address or nil pointer dereference");
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-walk-bounds.js
var OFFSET_MAX = 4294967284;
var ZERO = { offset: 0, lineCol: 0 };
function unpack(pos) {
  return {
    offset: pos.OffsetOverflow ? OFFSET_MAX + 1 : pos.Offset,
    lineCol: (pos.Line << 14 | pos.Col) >>> 0
  };
}
function valid(pos) {
  return pos.offset <= OFFSET_MAX && pos.lineCol !== 0;
}
function add(pos, n) {
  if (!valid(pos)) {
    return pos;
  }
  const previousColumn = pos.lineCol & 16383;
  const column = previousColumn > 0 ? previousColumn + n : 0;
  return {
    offset: Math.min(Math.max(pos.offset + n, 0), OFFSET_MAX),
    lineCol: (pos.lineCol & ~16383 | (column >= 1 && column <= 16383 ? column : 0)) >>> 0
  };
}
function after(left, right) {
  return valid(left) && left.offset > right.offset;
}
function maximum(left, right) {
  return after(right, left) ? right : left;
}
function at(values, index) {
  const length = values?.length ?? 0;
  if (values === null || index < 0 || index >= length) {
    throw new WalkPanicError(index < 0 ? `runtime error: index out of range [${String(index)}]` : `runtime error: index out of range [${String(index)}] with length ${String(length)}`);
  }
  return values[index];
}
function concrete(node) {
  if (node === null || node.Type === "TypedNil") {
    return nilDereference();
  }
  return node;
}
function evaluate(root, bound) {
  const stack = [bound(root)];
  let result = ZERO;
  for (; ; ) {
    const step2 = stack[stack.length - 1].next(result);
    if (step2.done === true) {
      stack.pop();
      result = step2.value;
      if (stack.length === 0) {
        return result;
      }
    } else {
      stack.push(bound(step2.value));
    }
  }
}
function position(value) {
  return evaluate(value, positionOf2);
}
function* positionOf2(value) {
  const node = concrete(value);
  switch (node.Type) {
    case "CaseItem":
      return yield at(node.Patterns, 0);
    case "ArrayElem":
      return yield node.Index ?? node.Value;
    case "Word":
      return yield at(node.Parts, 0);
    case "Lit":
      return unpack(node.ValuePos);
    case "SglQuoted":
    case "DblQuoted":
    case "CmdSubst":
    case "ArithmExp":
      return unpack(node.Left);
    case "ParamExp":
      return node.Dollar.IsValid ? unpack(node.Dollar) : yield node.Param;
    case "ProcSubst":
    case "ExtGlob":
      return unpack(node.OpPos);
    case "BraceExp":
      return add(yield at(node.Elems, 0), -1);
    case "BinaryArithm":
      return yield node.X;
    case "UnaryArithm":
      return node.Post ? yield node.X : unpack(node.OpPos);
    case "ParenArithm":
      return unpack(node.Lparen);
    case "FlagsArithm":
      return add(yield node.Flags, -1);
    default:
      throw new WalkPanicError(`syntax.Walk: unexpected position dependency *syntax.${node.Type}`);
  }
}
function end(value) {
  return evaluate(value, endOf);
}
function* endOf(value) {
  const node = concrete(value);
  switch (node.Type) {
    case "Stmt": {
      if (node.Semicolon.IsValid) {
        const semicolonEnd = add(unpack(node.Semicolon), 1);
        return node.Coprocess || node.Disown ? add(semicolonEnd, 1) : semicolonEnd;
      }
      let result = node.Negated ? add(unpack(node.Position), 1) : unpack(node.Position);
      if (node.Cmd !== null) {
        result = yield node.Cmd;
      }
      if (node.Redirs?.length) {
        result = maximum(result, yield at(node.Redirs, node.Redirs.length - 1));
      }
      return result;
    }
    case "CallExpr":
      return node.Args?.length ? yield at(node.Args, node.Args.length - 1) : yield at(node.Assigns, (node.Assigns?.length ?? 0) - 1);
    case "Assign":
      if (node.Value !== null) {
        return yield node.Value;
      }
      if (node.Array !== null) {
        return yield node.Array;
      }
      if (node.Index !== null) {
        return add(yield node.Index, node.Naked ? 1 : 2);
      }
      return node.Naked ? yield node.Name : add(yield node.Name, 1);
    case "Redirect":
      return yield node.Hdoc ?? node.Word;
    case "Subshell":
    case "ArrayExpr":
    case "ProcSubst":
    case "ParenArithm":
    case "ParenTest":
      return add(unpack(node.Rparen), 1);
    case "Block":
      return add(unpack(node.Rbrace), 1);
    case "IfClause":
      return add(unpack(node.FiPos), 2);
    case "ForClause":
      return add(unpack(node.DonePos), node.Braces ? 1 : 4);
    case "WhileClause":
      return add(unpack(node.DonePos), 4);
    case "BinaryCmd":
    case "BinaryArithm":
    case "BinaryTest":
      return yield node.Y;
    case "FuncDecl":
    case "TestDecl":
      return yield node.Body;
    case "Word":
      return yield at(node.Parts, (node.Parts?.length ?? 0) - 1);
    case "Lit":
      return unpack(node.ValueEnd);
    case "SglQuoted":
    case "DblQuoted":
    case "CmdSubst":
      return add(unpack(node.Right), 1);
    case "ParamExp":
      return !node.Short ? add(unpack(node.Rbrace), 1) : node.Index !== null ? add(yield node.Index, 1) : yield node.Param;
    case "ArithmExp":
      return add(unpack(node.Right), node.Bracket ? 1 : 2);
    case "ArithmCmd":
    case "TestClause":
      return add(unpack(node.Right), 2);
    case "UnaryArithm":
      return node.Post ? add(unpack(node.OpPos), 2) : yield node.X;
    case "UnaryTest":
      return yield node.X;
    case "FlagsArithm":
      return node.X !== null ? yield node.X : add(yield node.Flags, 1);
    case "CaseClause":
      return add(unpack(node.Esac), node.Braces ? 1 : 4);
    case "DeclClause":
      return node.Args?.length ? yield at(node.Args, node.Args.length - 1) : yield node.Variant;
    case "ExtGlob":
      return add(yield node.Pattern, 1);
    case "TimeClause":
      return node.Stmt === null ? add(unpack(node.Time), 4) : yield node.Stmt;
    case "CoprocClause":
      return yield node.Stmt;
    case "LetClause":
      return yield at(node.Exprs, (node.Exprs?.length ?? 0) - 1);
    case "BraceExp":
      return add(node.Elems?.length ? yield at(node.Elems, node.Elems.length - 1) : ZERO, 1);
    default:
      throw new WalkPanicError(`syntax.Walk: unexpected end dependency *syntax.${node.Type}`);
  }
}
function atStatementEnd(node, hash) {
  return !after(end(node), unpack(hash));
}
function afterItemStart(node, hash) {
  return after(unpack(hash), position(node));
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/syntax-walk.js
function walk(node, callback) {
  run(node, callback);
}
function invokeCallback(node, callback) {
  const result = callback(node);
  if (typeof result !== "boolean") {
    throw new InputError("Walk callbacks must return a boolean synchronously");
  }
  return result;
}
var KIND_FILE = 0;
var KIND_STMT = 1;
var KIND_ASSIGN = 2;
var KIND_REDIRECT = 3;
var KIND_CALL_EXPR = 4;
var KIND_STMT_LIST = 5;
var KIND_IF_CLAUSE = 6;
var KIND_WHILE_CLAUSE = 7;
var KIND_FOR_CLAUSE = 8;
var KIND_WORD_ITER = 9;
var KIND_C_STYLE_LOOP = 10;
var KIND_BINARY_CMD = 11;
var KIND_FUNC_DECL = 12;
var KIND_PARTS = 13;
var KIND_PARAM_EXP = 14;
var KIND_OPERAND = 15;
var KIND_OPERANDS = 16;
var KIND_FLAGS_ARITHM = 17;
var KIND_CASE_CLAUSE = 18;
var KIND_CASE_ITEM = 19;
var KIND_ARRAY_ELEM = 20;
var KIND_DECL_CLAUSE = 21;
var KIND_ARRAY_EXPR = 22;
var KIND_EXT_GLOB = 23;
var KIND_TIME_CLAUSE = 24;
var KIND_COPROC_CLAUSE = 25;
var KIND_LET_CLAUSE = 26;
var KIND_TEST_DECL = 27;
var KINDS = /* @__PURE__ */ new Map([
  ["File", KIND_FILE],
  ["Stmt", KIND_STMT],
  ["Assign", KIND_ASSIGN],
  ["Redirect", KIND_REDIRECT],
  ["CallExpr", KIND_CALL_EXPR],
  ["Subshell", KIND_STMT_LIST],
  ["Block", KIND_STMT_LIST],
  ["CmdSubst", KIND_STMT_LIST],
  ["ProcSubst", KIND_STMT_LIST],
  ["IfClause", KIND_IF_CLAUSE],
  ["WhileClause", KIND_WHILE_CLAUSE],
  ["ForClause", KIND_FOR_CLAUSE],
  ["WordIter", KIND_WORD_ITER],
  ["CStyleLoop", KIND_C_STYLE_LOOP],
  ["BinaryCmd", KIND_BINARY_CMD],
  ["FuncDecl", KIND_FUNC_DECL],
  ["Word", KIND_PARTS],
  ["DblQuoted", KIND_PARTS],
  ["ParamExp", KIND_PARAM_EXP],
  ["ArithmExp", KIND_OPERAND],
  ["ArithmCmd", KIND_OPERAND],
  ["UnaryArithm", KIND_OPERAND],
  ["UnaryTest", KIND_OPERAND],
  ["ParenArithm", KIND_OPERAND],
  ["ParenTest", KIND_OPERAND],
  ["TestClause", KIND_OPERAND],
  ["BinaryArithm", KIND_OPERANDS],
  ["BinaryTest", KIND_OPERANDS],
  ["FlagsArithm", KIND_FLAGS_ARITHM],
  ["CaseClause", KIND_CASE_CLAUSE],
  ["CaseItem", KIND_CASE_ITEM],
  ["ArrayElem", KIND_ARRAY_ELEM],
  ["DeclClause", KIND_DECL_CLAUSE],
  ["ArrayExpr", KIND_ARRAY_EXPR],
  ["ExtGlob", KIND_EXT_GLOB],
  ["TimeClause", KIND_TIME_CLAUSE],
  ["CoprocClause", KIND_COPROC_CLAUSE],
  ["LetClause", KIND_LET_CLAUSE],
  ["TestDecl", KIND_TEST_DECL]
]);
var PHASE_RUNNING = 0;
var PHASE_DEFERRING = 1;
var PHASE_UNWINDING = 2;
var RUN_NONE = 0;
var RUN_POINTERS = 1;
var RUN_INTERFACES = 2;
var RUN_STMT_COMMENTS = 3;
var RUN_ITEM_COMMENTS = 4;
function pointer(node, kind) {
  return node ?? { Type: "TypedNil", Kind: kind };
}
var SLICE_PRESENT = 1;
var REPL_PRESENT = 2;
function dereference(value) {
  if (value === null) {
    return nilDereference();
  }
  return value;
}
var typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
function copyComment(node) {
  let text = node.Text;
  if (typeof text !== "string") {
    text = Reflect.get(typedArrayPrototype, "length", text) === 0 ? new Uint8Array(0) : new Uint8Array(text);
  }
  return {
    Type: "Comment",
    Hash: { ...node.Hash },
    Text: text
  };
}
var FIRST_CYCLE_CHECK_DEPTH = 65536;
function orNull(slot) {
  return slot ?? null;
}
var done = Symbol("walk-done");
var stepping = Symbol("walk-stepping");
function run(root, callback) {
  const stack = { frames: [], depth: 0, nextCycleCheck: FIRST_CYCLE_CHECK_DEPTH };
  let failure;
  enter(stack, root, callback);
  while (stack.depth > 0) {
    const frame = stack.frames[stack.depth - 1];
    try {
      if (failure !== void 0) {
        const error = failure;
        failure = void 0;
        if (frame.phase === PHASE_RUNNING && frame.deferred !== void 0) {
          const comment = frame.deferred;
          frame.deferred = void 0;
          frame.pending = error;
          frame.phase = PHASE_UNWINDING;
          enter(stack, comment, callback);
        } else {
          stack.depth--;
          failure = error;
        }
        continue;
      }
      if (frame.phase !== PHASE_RUNNING) {
        stack.depth--;
        failure = frame.pending;
        continue;
      }
      const child = nextChild(frame);
      if (child !== done) {
        enter(stack, child, callback);
      } else {
        invokeCallback(null, callback);
        if (frame.deferred === void 0) {
          stack.depth--;
        } else {
          const comment = frame.deferred;
          frame.deferred = void 0;
          frame.phase = PHASE_DEFERRING;
          enter(stack, comment, callback);
        }
      }
    } catch (error) {
      failure = { error };
    }
  }
  if (failure !== void 0) {
    throw failure.error;
  }
}
function assertNoCycle(frames, depth, node) {
  const path2 = /* @__PURE__ */ new Set([node]);
  for (let level = 0; level < depth; level++) {
    const ancestor = frames[level].node;
    if (path2.has(ancestor)) {
      throw new InputError(`Walk found a cycle: a ${ancestor.Type} node is its own ancestor, so the tree has no end`);
    }
    path2.add(ancestor);
  }
}
function enter(stack, node, callback) {
  if (!invokeCallback(node, callback)) {
    return;
  }
  if (node === null) {
    throw new WalkPanicError("syntax.Walk: unexpected node type <nil>");
  }
  if (node.Type === "TypedNil") {
    if (node.Kind === "BraceExp") {
      throw new WalkPanicError("syntax.Walk: unexpected node type *syntax.BraceExp");
    }
    if (node.Kind !== "Lit" && node.Kind !== "Comment" && node.Kind !== "SglQuoted") {
      nilDereference();
    }
    invokeCallback(null, callback);
    return;
  }
  if (node.Type === "Comment" || node.Type === "Lit" || node.Type === "SglQuoted") {
    invokeCallback(null, callback);
    return;
  }
  if (node.Type === "BraceExp") {
    throw new WalkPanicError("syntax.Walk: unexpected node type *syntax.BraceExp");
  }
  const kind = KINDS.get(node.Type);
  if (kind === void 0) {
    const unexpected = node;
    throw new WalkPanicError(`syntax.Walk: unexpected node type ${String(unexpected)}`);
  }
  const { frames, depth } = stack;
  if (depth === stack.nextCycleCheck) {
    assertNoCycle(frames, depth, node);
    stack.nextCycleCheck = depth * 2;
  }
  if (depth === frames.length) {
    frames.push({
      node,
      kind,
      index: 0,
      phase: PHASE_RUNNING,
      flags: 0,
      run: RUN_NONE,
      items: null,
      cursor: 0,
      extent: 0,
      element: "Stmt",
      deferred: void 0,
      pending: void 0
    });
  } else {
    const frame = frames[depth];
    frame.node = node;
    frame.kind = kind;
    frame.index = 0;
    frame.phase = PHASE_RUNNING;
    frame.flags = 0;
    frame.run = RUN_NONE;
    frame.items = null;
    frame.deferred = void 0;
    frame.pending = void 0;
  }
  stack.depth = depth + 1;
}
function begin(frame, items, mode, element) {
  if (items === null || items.length === 0) {
    return false;
  }
  frame.run = mode;
  frame.items = items;
  frame.cursor = 0;
  frame.extent = items.length;
  frame.element = element;
  return true;
}
function nextChild(frame) {
  for (; ; ) {
    if (frame.run !== RUN_NONE) {
      if (frame.cursor === frame.extent) {
        frame.run = RUN_NONE;
        frame.items = null;
      } else {
        const slot = (frame.items ?? [])[frame.cursor++];
        switch (frame.run) {
          case RUN_POINTERS:
            return pointer(slot, frame.element);
          case RUN_INTERFACES:
            return orNull(slot);
          default: {
            const comment = copyComment(slot);
            const deferral = frame.run === RUN_STMT_COMMENTS ? atStatementEnd(frame.node, comment.Hash) : afterItemStart(frame.node, comment.Hash);
            if (deferral) {
              frame.deferred = comment;
              frame.run = RUN_NONE;
              frame.items = null;
              continue;
            }
            return comment;
          }
        }
      }
    }
    const child = step(frame);
    if (child !== stepping) {
      return child;
    }
  }
}
function step(frame) {
  const { node } = frame;
  switch (frame.kind) {
    case KIND_FILE:
    case KIND_STMT_LIST:
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, node.Stmts, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, node.Last, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    case KIND_STMT: {
      const stmt = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, stmt.Comments, RUN_STMT_COMMENTS, "Comment"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (stmt.Cmd !== null)
            return stmt.Cmd;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, stmt.Redirs, RUN_POINTERS, "Redirect"))
            return stepping;
      }
      return done;
    }
    case KIND_ASSIGN: {
      const assign = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (assign.Name !== null)
            return assign.Name;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (assign.Value !== null)
            return assign.Value;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (assign.Index !== null)
            return assign.Index;
        // falls through
        case 3:
          frame.index = 3 + 1;
          if (assign.Array !== null)
            return assign.Array;
      }
      return done;
    }
    case KIND_REDIRECT: {
      const redirect = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (redirect.N !== null)
            return redirect.N;
        // falls through
        case 1:
          frame.index = 1 + 1;
          return pointer(redirect.Word, "Word");
        case 2:
          frame.index = 2 + 1;
          if (redirect.Hdoc !== null)
            return redirect.Hdoc;
      }
      return done;
    }
    case KIND_CALL_EXPR: {
      const call = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, call.Assigns, RUN_POINTERS, "Assign"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, call.Args, RUN_POINTERS, "Word"))
            return stepping;
      }
      return done;
    }
    case KIND_IF_CLAUSE: {
      const clause = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, clause.Cond, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, clause.CondLast, RUN_POINTERS, "Comment"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, clause.Then, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 3:
          frame.index = 3 + 1;
          if (begin(frame, clause.ThenLast, RUN_POINTERS, "Comment"))
            return stepping;
        // falls through
        case 4:
          frame.index = 4 + 1;
          if (begin(frame, clause.Last, RUN_POINTERS, "Comment"))
            return stepping;
        // falls through
        case 5:
          frame.index = 5 + 1;
          if (clause.Else !== null)
            return clause.Else;
      }
      return done;
    }
    case KIND_WHILE_CLAUSE: {
      const clause = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, clause.Cond, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, clause.CondLast, RUN_POINTERS, "Comment"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, clause.Do, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 3:
          frame.index = 3 + 1;
          if (begin(frame, clause.DoLast, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    }
    case KIND_FOR_CLAUSE: {
      const clause = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return clause.Loop;
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, clause.Do, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, clause.DoLast, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    }
    case KIND_WORD_ITER: {
      const iter = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return pointer(iter.Name, "Lit");
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, iter.Items, RUN_POINTERS, "Word"))
            return stepping;
      }
      return done;
    }
    case KIND_C_STYLE_LOOP: {
      const loop = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (loop.Init !== null)
            return loop.Init;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (loop.Cond !== null)
            return loop.Cond;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (loop.Post !== null)
            return loop.Post;
      }
      return done;
    }
    case KIND_BINARY_CMD: {
      const binary = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return pointer(binary.X, "Stmt");
        case 1:
          frame.index = 1 + 1;
          return pointer(binary.Y, "Stmt");
      }
      return done;
    }
    case KIND_FUNC_DECL: {
      const decl = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (decl.Name !== null)
            return decl.Name;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, decl.Names, RUN_POINTERS, "Lit"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          return pointer(decl.Body, "Stmt");
      }
      return done;
    }
    case KIND_PARTS:
      if (frame.index++ === 0) {
        if (begin(frame, node.Parts, RUN_INTERFACES, "Lit"))
          return stepping;
      }
      return done;
    case KIND_PARAM_EXP: {
      const param = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (param.Flags !== null)
            return param.Flags;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (param.Param !== null)
            return param.Param;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (param.NestedParam !== null)
            return param.NestedParam;
        // falls through
        case 3:
          frame.index = 3 + 1;
          if (param.Index !== null)
            return param.Index;
        // falls through
        case 4:
          frame.index = 4 + 1;
          if (param.Slice !== null) {
            frame.flags |= SLICE_PRESENT;
            if (param.Slice.Offset !== null)
              return param.Slice.Offset;
          }
        // falls through
        case 5:
          frame.index = 5 + 1;
          if ((frame.flags & SLICE_PRESENT) !== 0) {
            const length = dereference(param.Slice).Length;
            if (length !== null)
              return length;
          }
        // falls through
        case 6:
          frame.index = 6 + 1;
          if (param.Repl !== null) {
            frame.flags |= REPL_PRESENT;
            if (param.Repl.Orig !== null)
              return param.Repl.Orig;
          }
        // falls through
        case 7:
          frame.index = 7 + 1;
          if ((frame.flags & REPL_PRESENT) !== 0) {
            const replacement = dereference(param.Repl).With;
            if (replacement !== null)
              return replacement;
          }
        // falls through
        case 8:
          frame.index = 8 + 1;
          if (param.Exp !== null && param.Exp.Word !== null)
            return param.Exp.Word;
      }
      return done;
    }
    case KIND_OPERAND:
      if (frame.index++ === 0)
        return node.X;
      return done;
    case KIND_OPERANDS: {
      const binary = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return binary.X;
        case 1:
          frame.index = 1 + 1;
          return binary.Y;
      }
      return done;
    }
    case KIND_FLAGS_ARITHM: {
      const flags = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return pointer(flags.Flags, "Lit");
        case 1:
          frame.index = 1 + 1;
          if (flags.X !== null)
            return flags.X;
      }
      return done;
    }
    case KIND_CASE_CLAUSE: {
      const clause = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return pointer(clause.Word, "Word");
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, clause.Items, RUN_POINTERS, "CaseItem"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, clause.Last, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    }
    case KIND_CASE_ITEM: {
      const item = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, item.Comments, RUN_ITEM_COMMENTS, "Comment"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, item.Patterns, RUN_POINTERS, "Word"))
            return stepping;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (begin(frame, item.Stmts, RUN_POINTERS, "Stmt"))
            return stepping;
        // falls through
        case 3:
          frame.index = 3 + 1;
          if (begin(frame, item.Last, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    }
    case KIND_ARRAY_ELEM: {
      const elem = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, elem.Comments, RUN_ITEM_COMMENTS, "Comment"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (elem.Index !== null)
            return elem.Index;
        // falls through
        case 2:
          frame.index = 2 + 1;
          if (elem.Value !== null)
            return elem.Value;
      }
      return done;
    }
    case KIND_DECL_CLAUSE:
      if (frame.index++ === 0) {
        if (begin(frame, node.Args, RUN_POINTERS, "Assign"))
          return stepping;
      }
      return done;
    case KIND_ARRAY_EXPR: {
      const expr = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (begin(frame, expr.Elems, RUN_POINTERS, "ArrayElem"))
            return stepping;
        // falls through
        case 1:
          frame.index = 1 + 1;
          if (begin(frame, expr.Last, RUN_POINTERS, "Comment"))
            return stepping;
      }
      return done;
    }
    case KIND_EXT_GLOB:
      if (frame.index++ === 0)
        return pointer(node.Pattern, "Lit");
      return done;
    case KIND_TIME_CLAUSE:
      if (frame.index++ === 0 && node.Stmt !== null) {
        return node.Stmt;
      }
      return done;
    case KIND_COPROC_CLAUSE: {
      const clause = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          if (clause.Name !== null)
            return clause.Name;
        // falls through
        case 1:
          frame.index = 1 + 1;
          return pointer(clause.Stmt, "Stmt");
      }
      return done;
    }
    case KIND_LET_CLAUSE:
      if (frame.index++ === 0) {
        if (begin(frame, node.Exprs, RUN_INTERFACES, "Lit"))
          return stepping;
      }
      return done;
    case KIND_TEST_DECL: {
      const decl = node;
      switch (frame.index++) {
        case 0:
          frame.index = 0 + 1;
          return pointer(decl.Description, "Word");
        case 1:
          frame.index = 1 + 1;
          return pointer(decl.Body, "Stmt");
      }
      return done;
    }
  }
  return done;
}

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/generated/syntax-constants.js
var AlternateUnset = 81;
var AlternateUnsetOrNull = 82;
var AndStmt = 11;
var AssignUnset = 87;
var AssignUnsetOrNull = 88;
var Comma = 98;
var DefaultUnset = 83;
var DefaultUnsetOrNull = 84;
var OptOn = 1;
var OrStmt = 12;
var Pipe = 13;
var PipeAll = 14;

// node_modules/.pnpm/sh-ast@0.13.0/node_modules/sh-ast/dist/index.js
var SYNTAX_SCHEMA2 = deepFreeze(SYNTAX_SCHEMA);
var SYNTAX_INTERFACES2 = deepFreeze(SYNTAX_INTERFACES);

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/errors.js
var ShAnalysisError = class extends Error {
};
var ShAnalyzeMaxDepthError = class extends ShAnalysisError {
  /** Stable category for structural inventory refusal. @public */
  code = "SH_ANALYSIS_MAX_DEPTH";
  /** Maximum supported genuinely nested command frames. @public */
  maxDepth;
  /** Retain the violated budget without prescribing a caller's response. @public */
  constructor(maxDepth) {
    super(`enumerateCommands: exceeded maximum structural nesting depth (${String(maxDepth)} frames); no partial result is returned.`);
    this.name = "ShAnalyzeMaxDepthError";
    this.maxDepth = maxDepth;
  }
};
var ShAnalyzeInvalidWrapperSpecError = class extends ShAnalysisError {
  /** Stable category for rejected caller-supplied interpretation assumptions. @public */
  code = "SH_ANALYSIS_INVALID_WRAPPER_SPEC";
  /** Describe the invalid assumption at its validation boundary. @public */
  constructor(message) {
    super(`resolveArgv0: invalid interpretation specification \u2014 ${message}`);
    this.name = "ShAnalyzeInvalidWrapperSpecError";
  }
};
var ShAnalyzeResourceError = class extends ShAnalysisError {
  /** Stable category for an analysis-owned observed resource refusal. @public */
  code = "SH_ANALYSIS_RESOURCE";
  /** Analysis boundary at which the host refused work. @public */
  operation;
  /** Retain the observed host failure without inventing a fixed acceptance depth. @public */
  constructor(operation, cause) {
    super(`${operation}: host stack exhausted while copying syntax for analysis; no observation was produced.`, { cause });
    this.name = "ShAnalyzeResourceError";
    this.operation = operation;
  }
};

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/brace-observation.js
var COPY_STACK_EXHAUSTION_MESSAGE = "Maximum call stack size exceeded";
function copyWordForBraceObservation(word) {
  try {
    return structuredClone(word);
  } catch (error) {
    if (error instanceof RangeError && error.message === COPY_STACK_EXHAUSTION_MESSAGE) {
      throw new ShAnalyzeResourceError("brace-observation-copy", error);
    }
    throw error;
  }
}
function retainedBrace(part) {
  if (part?.Type === "Lit" && !part.ValuePos.IsValid && !part.ValueEnd.IsValid && (part.Value === "{" || part.Value === "}"))
    return part.Value;
  return void 0;
}
function hasUnplacedBracePunctuation(part) {
  if (part?.Type === "Lit")
    return typeof part.Value === "string" && /[{},]/u.test(part.Value);
  return part?.Type === "BraceExp" && part.Elems?.some((word) => word?.Parts?.some(hasUnplacedBracePunctuation)) === true;
}
function observeRegularBraceGroups(word) {
  let retainedDepth = 0;
  let retainedGroup = false;
  let recognizedList = false;
  for (const part of word.Parts ?? []) {
    const delimiter2 = retainedBrace(part);
    if (delimiter2 === "{") {
      retainedDepth++;
      retainedGroup = true;
    } else if (delimiter2 === "}") {
      if (retainedDepth === 0)
        return "unbounded";
      retainedDepth--;
    } else if (part?.Type === "BraceExp") {
      recognizedList = true;
      if (hasUnplacedBracePunctuation(part))
        return "unbounded";
    } else if (part?.Type === "Lit" && typeof part.Value === "string" && (/[{}]/u.test(part.Value) || retainedDepth === 0 && part.Value.includes(","))) {
      return "unbounded";
    }
  }
  if (retainedDepth !== 0 || retainedGroup && recognizedList)
    return "unbounded";
  return recognizedList ? word : false;
}
function observeMkshBraceGroups(word) {
  let retainedDepth = 0;
  let retainedList = false;
  let expands = false;
  for (const part of word.Parts ?? []) {
    const delimiter2 = retainedBrace(part);
    if (delimiter2 === "{")
      retainedDepth++;
    if (delimiter2 === "}" && retainedDepth > 0)
      retainedDepth--;
    if (part?.Type !== "BraceExp")
      continue;
    if (retainedDepth > 0)
      retainedList = true;
    else {
      expands = true;
      if (part.Elems?.some((element) => element?.Parts?.some((child) => child?.Type === "BraceExp" || retainedBrace(child) === "{")))
        return "unbounded";
    }
  }
  if (!expands)
    return false;
  return retainedList ? "unbounded" : word;
}
function observeBraces(word, enabled = true, dialect) {
  let candidate = false;
  let unquotedClosing = false;
  let unquotedComma = false;
  let escaped = false;
  let escapeCrossesPart = false;
  let protectedNext = false;
  for (const part of word.Parts ?? []) {
    escapeCrossesPart ||= protectedNext;
    if (part?.Type !== "Lit" || typeof part.Value !== "string") {
      protectedNext = false;
      continue;
    }
    for (const character of part.Value) {
      if (protectedNext) {
        protectedNext = false;
      } else if (character === "\\") {
        protectedNext = true;
        escaped = true;
      } else if (character === "{") {
        candidate = true;
      } else if (character === "}") {
        unquotedClosing = true;
      } else if (character === ",") {
        unquotedComma = true;
      }
    }
  }
  if (escapeCrossesPart) {
    return "unsupported";
  }
  if (!enabled)
    return false;
  const checksGroupBoundaries = dialect === "bash" || dialect === "zsh";
  if (!candidate)
    return checksGroupBoundaries && unquotedClosing ? "unbounded" : false;
  if (escaped) {
    if (dialect === "mksh" && !unquotedComma)
      return false;
    return "unsupported";
  }
  const observed = copyWordForBraceObservation(word);
  try {
    splitBraces(observed);
  } catch (error) {
    if (error instanceof InputError) {
      return "unsupported";
    }
    throw error;
  }
  if (checksGroupBoundaries)
    return observeRegularBraceGroups(observed);
  if (dialect === "mksh")
    return observeMkshBraceGroups(observed);
  return observed.Parts?.some((part) => part?.Type === "BraceExp") ? observed : false;
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/ansi-c-escapes.js
function isHexDigit(ch) {
  return /^[0-9a-fA-F]$/.test(ch);
}
function isOctalDigit(ch) {
  return ch.length === 1 && ch >= "0" && ch <= "7";
}
var MAX_UNICODE_CODE_POINT = 1114111;
var SURROGATE_START = 55296;
var SURROGATE_END = 57343;
function isUnicodeScalar(value) {
  return value <= MAX_UNICODE_CODE_POINT && (value < SURROGATE_START || value > SURROGATE_END);
}
function isSupportedByte(value) {
  return value > 0 && value < 128;
}
function readHexDigits(source, start, maxDigits) {
  let digits = "";
  let index = start;
  while (digits.length < maxDigits) {
    const ch = source.charAt(index);
    if (!isHexDigit(ch)) {
      break;
    }
    digits += ch;
    index += 1;
  }
  return {
    value: digits.length > 0 ? parseInt(digits, 16) : 0,
    length: digits.length
  };
}
function readOctalDigits(source, start, maxDigits) {
  let digits = "";
  let index = start;
  while (digits.length < maxDigits) {
    const ch = source.charAt(index);
    if (!isOctalDigit(ch)) {
      break;
    }
    digits += ch;
    index += 1;
  }
  return {
    value: digits.length > 0 ? parseInt(digits, 8) : 0,
    length: digits.length
  };
}
function decodeDialectAnsiCString(raw, dialect) {
  let text = "";
  let failure;
  const nulResult = () => dialect === "mksh" ? { ok: false, reason: "unsupported", truncatesWord: true } : { ok: false, reason: "unsupported" };
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch !== "\\" || i + 1 >= raw.length) {
      if (ch === "\0")
        return nulResult();
      text += ch;
      i += 1;
      continue;
    }
    const next = raw[i + 1];
    if (dialect === "zsh" && (next === "C" || next === "M")) {
      const start = raw[i + 2] === "-" ? i + 3 : i + 2;
      if (start >= raw.length)
        break;
      const operand = raw[start];
      const escapedBackslash = operand === "\\" && raw[start + 1] === "\\";
      if (next === "M" || operand.charCodeAt(0) > 127 || operand === "\\" && !escapedBackslash)
        return { ok: false, reason: "unsupported" };
      const byte = operand === "?" ? 127 : operand.charCodeAt(0) & 31;
      if (byte === 0)
        return nulResult();
      text += String.fromCharCode(byte);
      i = start + (escapedBackslash ? 2 : 1);
      continue;
    }
    switch (next) {
      case "a":
        text += "\x07";
        i += 2;
        break;
      case "b":
        text += "\b";
        i += 2;
        break;
      case "e":
      case "E":
        text += "\x1B";
        i += 2;
        break;
      case "f":
        text += "\f";
        i += 2;
        break;
      case "n":
        text += "\n";
        i += 2;
        break;
      case "r":
        text += "\r";
        i += 2;
        break;
      case "t":
        text += "	";
        i += 2;
        break;
      case "v":
        text += "\v";
        i += 2;
        break;
      case "\\":
        text += "\\";
        i += 2;
        break;
      case "'":
        text += "'";
        i += 2;
        break;
      case '"':
        text += '"';
        i += 2;
        break;
      case "?":
        text += "?";
        i += 2;
        break;
      case "x": {
        const { value, length } = readHexDigits(raw, i + 2, dialect === "mksh" ? raw.length : 2);
        if (length === 0) {
          if (dialect === "zsh")
            return nulResult();
          if (dialect === "bash")
            text += ch;
          i += 1;
          break;
        }
        if (value === 0)
          return nulResult();
        if (!isSupportedByte(value)) {
          if (dialect !== "mksh")
            return { ok: false, reason: "unsupported" };
          failure ??= isUnicodeScalar(value) ? "locale" : "unsupported";
        } else {
          text += String.fromCharCode(value);
        }
        i += 2 + length;
        break;
      }
      case "u":
      case "U": {
        const { value, length } = readHexDigits(raw, i + 2, next === "u" ? 4 : 8);
        if (length === 0) {
          if (dialect === "zsh")
            return nulResult();
          if (dialect === "bash")
            text += ch;
          i += 1;
          break;
        }
        if (value === 0)
          return nulResult();
        if (!isUnicodeScalar(value)) {
          if (dialect !== "mksh")
            return { ok: false, reason: "unsupported" };
          failure ??= "unsupported";
        } else if (!isSupportedByte(value)) {
          if (dialect !== "mksh")
            return { ok: false, reason: "locale" };
          failure ??= "locale";
        } else {
          text += String.fromCharCode(value);
        }
        i += 2 + length;
        break;
      }
      case "c": {
        const operandStart = i + 2;
        const controlChar = raw.charAt(operandStart);
        if (dialect === "zsh" || controlChar === "") {
          if (dialect === "bash")
            text += ch;
          i += 1;
          break;
        }
        const operand = controlChar.charCodeAt(0);
        if (operand > 127) {
          if (dialect !== "mksh")
            return { ok: false, reason: "unsupported" };
          failure ??= "unsupported";
        } else {
          const code = controlChar === "?" ? 127 : operand & 31;
          if (code === 0)
            return nulResult();
          text += String.fromCharCode(code);
        }
        i = operandStart + (controlChar === "\\" && raw[operandStart + 1] === "\\" ? 2 : 1);
        break;
      }
      default:
        if (isOctalDigit(next)) {
          const { value, length } = readOctalDigits(raw, i + 1, 3);
          const byte = value & 255;
          if (byte === 0)
            return nulResult();
          if (!isSupportedByte(byte)) {
            if (dialect !== "mksh")
              return { ok: false, reason: "unsupported" };
            failure ??= "unsupported";
          } else {
            text += String.fromCharCode(byte);
          }
          i += 1 + length;
        } else {
          if (dialect === "bash")
            text += ch;
          i += 1;
        }
    }
  }
  return failure === void 0 ? { ok: true, text } : { ok: false, reason: failure };
}
function decodeAnsiCString(raw, dialect) {
  if (dialect === "posix") {
    return raw.includes("'") ? { ok: false, reason: "unsupported" } : { ok: true, text: "$" + raw };
  }
  return decodeDialectAnsiCString(raw, dialect ?? "bash");
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/decode-lit.js
var GLOB_METACHARACTERS = /* @__PURE__ */ new Set(["*", "?"]);
var BRACKET_CHARACTERS = /* @__PURE__ */ new Set(["[", "]"]);
function decodeUnquotedLit(raw, dialect) {
  let text = "";
  let hasGlob = false;
  let brackets = "";
  const zshPatterns = dialect === void 0 || dialect === "zsh";
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next !== "\n") {
        text += next;
      }
      i += 2;
      continue;
    }
    if (ch === "\\" && (dialect === "zsh" || dialect === "mksh"))
      break;
    if (GLOB_METACHARACTERS.has(ch) || zshPatterns && ch === "(" || dialect === "zsh" && ch === "<" && /^<\d*-\d*>/.test(raw.slice(i))) {
      hasGlob = true;
    }
    if (BRACKET_CHARACTERS.has(ch)) {
      brackets += ch;
    }
    text += ch;
    i += 1;
  }
  return { text, hasGlob, brackets };
}
var DBLQUOTED_ESCAPABLE = /* @__PURE__ */ new Set([
  "$",
  "`",
  '"',
  "\\",
  "\n"
]);
function decodeDblQuotedLit(raw) {
  let text = "";
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (DBLQUOTED_ESCAPABLE.has(next)) {
        if (next !== "\n") {
          text += next;
        }
        i += 2;
        continue;
      }
    }
    text += ch;
    i += 1;
  }
  return text;
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/node-helpers.js
function isSyntaxNode2(value) {
  if (typeof value !== "object" || value === null || !("Type" in value) || typeof value.Type !== "string") {
    return false;
  }
  return Object.hasOwn(SYNTAX_SCHEMA2, value.Type) && SYNTAX_SCHEMA2[value.Type].node;
}
function nodeArray(value) {
  return value?.filter((node) => node !== null) ?? [];
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/resolve-word.js
function bracketAssignmentStarts(parts) {
  const starts = [];
  let bracket = false;
  for (const [index, part] of parts.entries()) {
    if (part.Type === "Lit" && typeof part.Value === "string") {
      const raw = part.Value;
      for (let offset = 0; offset < raw.length; offset++) {
        if (raw[offset] === "[")
          bracket = true;
        if (bracket && raw[offset] === "=")
          starts.push({ part: index, offset: offset + 1 });
      }
    } else if (!bracket && (part.Type === "SglQuoted" || part.Type === "DblQuoted")) {
      const literal3 = resolvePart(part, "unquoted", false);
      bracket = literal3.ok && literal3.text.includes("[");
    }
  }
  return starts;
}
function assignmentArgumentKind(parts) {
  const first = parts.at(0);
  const scalar = scalarAssignmentPrefix(first);
  if (scalar !== void 0)
    return scalar.endsWith("+=") ? "append" : "scalar";
  if (first?.Type === "Lit" && typeof first.Value === "string" && /^[a-zA-Z_][a-zA-Z_0-9]*(?=\\?\[|$)/.test(first.Value) && bracketAssignmentStarts(parts).length > 0)
    return "indexed";
  return void 0;
}
function hasMkshAssignmentEquals(parts) {
  return parts.some((part) => part.Type === "Lit" && typeof part.Value === "string" && part.Value.includes("="));
}
function mkshDeclarationMaySplit(parts) {
  function containsEquals(part) {
    if (part.Type === "DblQuoted")
      return nodeArray(part.Parts).some(containsEquals);
    return (part.Type === "Lit" || part.Type === "SglQuoted") && typeof part.Value === "string" && part.Value.includes("=");
  }
  return parts.some(containsEquals) && !parts.every((part) => (part.Type === "SglQuoted" || part.Type === "DblQuoted") && resolvePart(part, "unquoted", false, "mksh").ok);
}
function zshAssignmentValueStart(parts) {
  let name = "";
  for (const [index, part] of parts.entries()) {
    if (part.Type === "Lit" && typeof part.Value === "string") {
      const raw = part.Value;
      for (let offset = 0; offset < raw.length; offset++) {
        if (raw[offset] === "\\")
          offset++;
        else if (raw[offset] === "=") {
          name += decodeUnquotedLit(raw.slice(0, offset), "zsh").text;
          return /^[\p{L}_][\p{L}\p{N}_]*(?:\[[\s\S]*\])?\+?$/u.test(name) ? { part: index, offset: offset + 1 } : void 0;
        }
      }
    }
    const literal3 = resolvePart(part, "unquoted", false, "zsh");
    if (!literal3.ok)
      return void 0;
    name += literal3.text;
  }
  return void 0;
}
function wordFilenameExpansions(parts, options) {
  const first = parts.at(0);
  const { context, dialect } = options ?? {};
  const starts = [];
  let leading = 0;
  if (dialect === "zsh") {
    while (possiblyEmptyZshQuote(parts.at(leading)))
      leading++;
  }
  const initial = parts.at(leading);
  if (initial?.Type === "Lit" && typeof initial.Value === "string") {
    const raw = initial.Value;
    if (raw.startsWith("~"))
      starts.push({
        part: leading,
        offset: 0,
        assignment: false,
        reason: "tilde"
      });
    if (dialect === "zsh" && raw.startsWith("=") && (raw.length > 1 || leading + 1 < parts.length)) {
      starts.push({
        part: leading,
        offset: 0,
        assignment: false,
        reason: "expansion"
      });
    }
  }
  if (dialect === "mksh" && context === "declaration-argument")
    return starts;
  const declaration = dialect !== void 0 && context === "declaration-argument";
  const acceptsAssignmentPrefix = context !== "assignment-value" && (dialect === void 0 || dialect === "bash" || declaration);
  const scalar = acceptsAssignmentPrefix ? scalarAssignmentPrefix(first) : void 0;
  const values = dialect !== void 0 && context !== "assignment-value" && (dialect === "bash" || declaration && assignmentArgumentKind(parts) === "indexed") ? bracketAssignmentStarts(parts) : [];
  const prefix = scalar !== void 0 ? { part: 0, offset: scalar.length } : (dialect === "zsh" && declaration ? zshAssignmentValueStart(parts) : void 0) ?? values.at(0);
  if ((context === "command-argument" || declaration) && prefix === void 0)
    return starts;
  const zshAssignment = context !== "command-argument" && (dialect === void 0 || dialect === "zsh");
  let valueIndex = 0;
  let value = values.at(0);
  let i = prefix?.offset ?? 0;
  let followsDelimiter = i > 0;
  let pending;
  for (const [index, part] of parts.entries()) {
    if (prefix && index < prefix.part)
      continue;
    if (part.Type !== "Lit") {
      followsDelimiter = dialect === "zsh" && zshAssignment && followsZshAssignmentDelimiter(part, followsDelimiter);
      pending = void 0;
      continue;
    }
    const raw = part.Value;
    if (typeof raw !== "string")
      return starts;
    while (i < raw.length) {
      while (value && (value.part < index || value.part === index && value.offset < i))
        value = values.at(++valueIndex);
      if (value?.part === index && value.offset === i)
        followsDelimiter = true;
      const ch = raw[i];
      if (ch === "\\" && i + 1 < raw.length) {
        followsDelimiter = zshAssignment && raw[i + 1] === ":";
        pending = void 0;
        i += 2;
        continue;
      }
      if (pending && (ch === "/" || ch === ":")) {
        starts.push(pending);
        pending = void 0;
      }
      if (followsDelimiter && ch === "~") {
        const start = {
          part: index,
          offset: i,
          assignment: true,
          reason: "tilde"
        };
        if (zshAssignment)
          starts.push(start);
        else
          pending = start;
      }
      if (followsDelimiter && ch === "=" && zshAssignment && dialect === "zsh" && (i + 1 < raw.length || index + 1 < parts.length))
        starts.push({
          part: index,
          offset: i,
          assignment: true,
          reason: "expansion"
        });
      followsDelimiter = ch === ":";
      i += 1;
    }
    if (value?.part === index && value.offset === i)
      followsDelimiter = true;
    i = 0;
  }
  if (pending)
    starts.push(pending);
  return starts;
}
function possiblyEmptyZshQuote(part) {
  if (part?.Type !== "SglQuoted" && part?.Type !== "DblQuoted")
    return false;
  const literal3 = resolvePart(part, "unquoted", false, "zsh");
  return !literal3.ok || literal3.text === "";
}
function followsZshAssignmentDelimiter(part, before) {
  if (part.Type === "SglQuoted" || part.Type === "DblQuoted") {
    const literal3 = resolvePart(part, "unquoted", false, "zsh");
    return !literal3.ok || literal3.text.endsWith(":") || before && literal3.text === "";
  }
  return part.Type === "ParamExp" || part.Type === "CmdSubst" || part.Type === "ArithmExp";
}
function canExpandBraces(options) {
  if (options?.dialect === void 0)
    return true;
  return options.braceExpansion !== false && options.context !== "assignment-value" && options.dialect !== "posix" && (options.dialect !== "mksh" || options.filenameGeneration !== false);
}
function isProtectedDeclarationAssignment(parts, options) {
  return options?.context === "declaration-argument" && options.dialect === "posix" && assignmentArgumentKind(parts) === "scalar";
}
function scalarAssignmentPrefix(first) {
  if (first?.Type === "Lit" && typeof first.Value === "string") {
    return /^[a-zA-Z_][a-zA-Z_0-9]*\+?=/.exec(first.Value)?.[0];
  }
  return void 0;
}
function hasUnquotedBracketExpression(parts) {
  let brackets = "";
  for (const part of parts) {
    if (part.Type !== "Lit") {
      continue;
    }
    if (typeof part.Value !== "string") {
      return false;
    }
    brackets += decodeUnquotedLit(part.Value).brackets;
  }
  const openIndex = brackets.indexOf("[");
  if (openIndex === -1) {
    return false;
  }
  return brackets.includes("]", openIndex + 1);
}
function resolvePart(part, quoting, filenameGeneration = true, dialect) {
  switch (part.Type) {
    case "TypedNil":
      return { ok: false, reason: "unsupported" };
    case "Lit": {
      const raw = part.Value;
      if (typeof raw !== "string") {
        return { ok: false, reason: "unsupported" };
      }
      if (quoting === "dblquoted") {
        return { ok: true, text: decodeDblQuotedLit(raw) };
      }
      const { text, hasGlob } = decodeUnquotedLit(raw, dialect);
      if (filenameGeneration && hasGlob) {
        return { ok: false, reason: "glob" };
      }
      if (quoting === "unknown" && raw.includes("\\")) {
        return { ok: false, reason: "unsupported" };
      }
      return { ok: true, text };
    }
    case "SglQuoted": {
      const raw = part.Value;
      if (typeof raw !== "string") {
        return { ok: false, reason: "unsupported" };
      }
      if (part.Dollar) {
        const decoded = decodeAnsiCString(raw, dialect);
        return dialect === "bash" && decoded.ok && /[^\x00-\x7f]/u.test(decoded.text) ? { ok: false, reason: "locale" } : decoded;
      }
      return { ok: true, text: raw };
    }
    case "DblQuoted": {
      if (part.Dollar) {
        return { ok: false, reason: "locale" };
      }
      if (part.Parts?.includes(null)) {
        return { ok: false, reason: "unsupported" };
      }
      const parts = nodeArray(part.Parts);
      if (dialect === "zsh" && hasOpaqueZshParameter(parts))
        return { ok: false, reason: "unsupported" };
      let text = "";
      for (const inner of parts) {
        const result = resolvePart(inner, "dblquoted", filenameGeneration, dialect);
        if (!result.ok) {
          return result;
        }
        text += result.text;
      }
      return { ok: true, text };
    }
    case "ParamExp":
    case "CmdSubst":
    case "ArithmExp":
    case "ProcSubst":
      return { ok: false, reason: "expansion" };
    case "ExtGlob":
      return { ok: false, reason: "glob" };
    case "BraceExp":
      return { ok: false, reason: "brace" };
    default:
      return { ok: false, reason: "expansion" };
  }
}
function hasOpaqueZshParameter(parts) {
  let escaped = false;
  let dollar = false;
  let parameter2 = false;
  for (const part of parts) {
    if (part.Type !== "Lit" || typeof part.Value !== "string") {
      escaped = false;
      dollar = false;
      parameter2 = part.Type === "ParamExp";
      continue;
    }
    if (parameter2 && /^[^\x00-\x7f]/u.test(part.Value) && new RegExp("^\\p{L}", "u").test(part.Value))
      return true;
    parameter2 = false;
    for (const character of part.Value) {
      if (dollar && character.charCodeAt(0) > 127)
        return true;
      dollar = !escaped && character === "$";
      escaped = !escaped && character === "\\";
    }
  }
  return false;
}
function measuredPosition(position2) {
  return position2.IsValid && !position2.IsRecovered && !position2.OffsetOverflow;
}
var utf8 = new TextEncoder();
function quotedSpanLosesBytes(value, start, end2, openerBytes = 0) {
  return value.includes("\n") && measuredPosition(start) && measuredPosition(end2) && end2.Line > start.Line && end2.Offset - start.Offset - openerBytes > utf8.encode(value).length;
}
function doubleQuoteLosesBytes(quote) {
  const parts = quote.Parts ?? [];
  for (const [index, part] of parts.entries()) {
    if (part?.Type !== "Lit" || typeof part.Value !== "string" || !part.Value.includes("\n"))
      continue;
    const { ValuePos: start, ValueEnd: end2, Value: value } = part;
    const next = parts.at(index + 1);
    const right = next ? nodePos(next) : quote.Right;
    if (measuredPosition(right) && end2.Offset === right.Offset && end2.Line === right.Line && quotedSpanLosesBytes(value, start, end2))
      return true;
    if (!value.startsWith("\n") || !measuredPosition(start))
      continue;
    const previous = index === 0 ? void 0 : parts.at(index - 1);
    const left = previous ? nodeEnd(previous) : quote.Left;
    const openerBytes = previous ? 0 : quote.Dollar ? 2 : 1;
    if (measuredPosition(left) && start.Line === left.Line && start.Offset === left.Offset + openerBytes + 1)
      return true;
  }
  return false;
}
function hasOmittedQuotedBytes(parts) {
  return parts.some((part) => {
    if (part.Type === "DblQuoted")
      return doubleQuoteLosesBytes(part);
    return part.Type === "SglQuoted" && typeof part.Value === "string" && quotedSpanLosesBytes(part.Value, part.Left, part.Right, part.Dollar ? 2 : 1);
  });
}
function shortParameterStartsAfterContinuation(part) {
  if (!part.Short || !part.Param)
    return false;
  const { Dollar: dollar, Param: { ValuePos: start, ValueEnd: end2 } } = part;
  return measuredPosition(dollar) && measuredPosition(start) && measuredPosition(end2) && start.Line === dollar.Line && start.Col === dollar.Col + 1 && start.Offset === dollar.Offset + 2 && end2.Line > dollar.Line;
}
function hasContinuedDollar(word) {
  let found = false;
  walk(word, (part) => {
    if (found || !part || part.Type === "CmdSubst" || part.Type === "ProcSubst" || part.Type === "BraceExp" || part.Type === "TypedNil")
      return false;
    if (part.Type === "Lit" && part.Value === "$") {
      const { ValuePos: start, ValueEnd: end2 } = part;
      const continuedLines = end2.Line - start.Line;
      found = measuredPosition(start) && measuredPosition(end2) && continuedLines > 0 && end2.Col === 1 && end2.Offset - start.Offset === 1 + 2 * continuedLines;
    } else if (part.Type === "ParamExp") {
      found = shortParameterStartsAfterContinuation(part);
    }
    return !found;
  });
  return found;
}
function hasUnsupportedWordSyntax(word, parts) {
  return hasOmittedQuotedBytes(parts) || hasContinuedDollar(word);
}
function resolveWord(word, options) {
  if (word.Type === "TypedNil") {
    return { static: false, reason: "unsupported" };
  }
  if (word.Type !== "Word") {
    throw new TypeError(`resolveWord expects a "Word" node, got "${word.Type}"`);
  }
  return resolveObservedWord(word, options);
}
function resolveObservedWord(word, options, braces) {
  if (word.Parts?.includes(null)) {
    return { static: false, reason: "unsupported" };
  }
  const parts = nodeArray(word.Parts);
  if (parts.length === 0) {
    return { static: true, text: "" };
  }
  if (options?.dialect !== void 0 && hasUnsupportedWordSyntax(word, parts))
    return { static: false, reason: "unsupported" };
  if (options?.dialect === "zsh" && hasOpaqueZshParameter(parts))
    return { static: false, reason: "unsupported" };
  if (options?.dialect === "mksh" && hasMkshAssignmentEquals(parts))
    return { static: false, reason: "tilde" };
  if (options?.dialect === "mksh" && options.context === "declaration-argument" && mkshDeclarationMaySplit(parts))
    return { static: false, reason: "unsupported" };
  braces ??= observeBraces(word, canExpandBraces(options), options?.dialect);
  if (braces === "unsupported") {
    return { static: false, reason: "unsupported" };
  }
  if (braces) {
    return { static: false, reason: "brace" };
  }
  const filename = wordFilenameExpansions(parts, options).at(0);
  if (filename)
    return { static: false, reason: filename.reason };
  const filenameGeneration = options?.filenameGeneration !== false && !isProtectedDeclarationAssignment(parts, options);
  if (filenameGeneration && hasUnquotedBracketExpression(parts)) {
    return { static: false, reason: "glob" };
  }
  const context = options?.context;
  const quoting = context === void 0 ? "unknown" : "unquoted";
  let text = "";
  for (const part of parts) {
    const result = resolvePart(part, quoting, filenameGeneration, options?.dialect);
    if (!result.ok) {
      return { static: false, reason: result.reason };
    }
    text += result.text;
  }
  return { static: true, text };
}
function singleFieldAssignmentPrefix(word, dialect) {
  if (word?.Type !== "Word" || word.Parts?.includes(null))
    return void 0;
  const parts = nodeArray(word.Parts);
  const prefix = scalarAssignmentPrefix(parts[0]);
  if (prefix === void 0 || dialect !== void 0 && hasUnsupportedWordSyntax(word, parts) || observeBraces(word, dialect !== "posix", dialect) !== false || hasUnquotedBracketExpression(parts)) {
    return void 0;
  }
  for (const part of parts) {
    const result = resolvePart(part, "unquoted", true, dialect);
    if (!result.ok && !(part.Type === "SglQuoted" && part.Dollar && result.reason === "locale")) {
      return void 0;
    }
  }
  return prefix;
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/describe-word.js
var FEATURE_ORDER = [
  "expansion",
  "tilde",
  "glob",
  "brace",
  "locale",
  "unsupported"
];
function literal(text, required = text.length > 0) {
  return { required, many: false, exact: true, prefix: text, suffix: text };
}
function dynamic(required, many = false) {
  return { required, many, exact: false, prefix: "", suffix: "" };
}
function append(left, right) {
  return {
    required: left.required || right.required,
    many: left.many || right.many,
    exact: left.exact && right.exact,
    prefix: left.exact ? left.prefix + right.prefix : left.prefix,
    suffix: right.exact ? left.suffix + right.suffix : right.suffix
  };
}
function valueOperand(part) {
  switch (part.Exp?.Op) {
    case AlternateUnset:
    case AlternateUnsetOrNull:
    case DefaultUnset:
    case DefaultUnsetOrNull:
    case AssignUnset:
    case AssignUnsetOrNull:
      return part.Exp.Word;
    default:
      return null;
  }
}
function forwardsOperandFields(part) {
  switch (part.Exp?.Op) {
    case AlternateUnset:
    case AlternateUnsetOrNull:
    case DefaultUnset:
    case DefaultUnsetOrNull:
      return true;
    default:
      return false;
  }
}
function listSubscript(part) {
  const index = part.Index;
  const literal3 = index?.Type === "Word" && index.Parts?.length === 1 && index.Parts[0];
  return literal3 && literal3.Type === "Lit" && typeof literal3.Value === "string" ? literal3.Value : void 0;
}
function parameter(part, quoting, observation) {
  const quoted = quoting === "dblquoted";
  const { dialect, filenameGeneration } = observation.options;
  const zsh = dialect === "zsh";
  if (zsh) {
    observation.zshParameter = true;
    if (zshParameterContainsBrace(part)) {
      observation.opaqueBraceOperand = true;
      observation.features.add("brace");
    }
  }
  const operand = valueOperand(part);
  const value = operand && summarize(operand, quoting, observation);
  const opaqueQuotedValue = quoted && operand?.Parts?.some((item) => item?.Type === "SglQuoted" && typeof item.Value === "string" && item.Value.includes("$")) === true;
  const operandMayForwardList = forwardsOperandFields(part) && (value?.many === true || opaqueQuotedValue);
  const nested = part.NestedParam && summarizePart(part.NestedParam, quoting, observation, []);
  const subscript = listSubscript(part);
  const zshRange = zsh && !quoted && part.Index?.Type === "BinaryArithm" && part.Index.Op === Comma;
  const special = part.Param?.Value;
  const zshNamedValue = zsh && !quoted && part.Index === null && typeof special === "string" && /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(special);
  const explicitSplit = zsh && part.Split === OptOn;
  const explicitGlob = zsh && part.GlobSubst === OptOn && !quoted;
  if (explicitGlob && filenameGeneration !== false)
    observation.features.add("glob");
  const maySplit = !quoted && !zsh;
  if (maySplit || explicitGlob)
    observation.generatedGlob = true;
  const mayProduceList = zsh && (part.Flags !== null || explicitSplit || part.RcExpand === OptOn) || !part.Length && !part.IsSet && (special === "@" || subscript === "@" || zshRange || zshNamedValue || !quoted && zsh && (special === "*" || subscript === "*") || part.Excl || operandMayForwardList || nested?.many === true);
  return dynamic(quoted && !mayProduceList, maySplit || mayProduceList);
}
function afterFilenamePrefix(raw, start) {
  for (let i = start.offset + 1; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\") {
      if (raw[i + 1] === "/")
        return raw.slice(i);
      i++;
    } else if (ch === "/" || start.assignment && ch === ":") {
      return raw.slice(i);
    }
  }
  return "";
}
function filenameLiteral(raw, starts, quoting, observation) {
  for (const start of starts)
    observation.features.add(start.reason);
  const { dialect } = observation.options;
  const prefix = decodeUnquotedLit(raw.slice(0, starts[0].offset), dialect).text;
  const suffix = decodeUnquotedLit(afterFilenamePrefix(raw, starts[starts.length - 1]), dialect).text;
  const edgesKnown = quoting !== "unknown" || !raw.includes("\\");
  return {
    ...dynamic(prefix !== "" || suffix !== "" || dialect === "bash" || dialect === "zsh"),
    prefix: edgesKnown ? prefix : "",
    suffix: edgesKnown ? suffix : ""
  };
}
function summarizePart(part, quoting, observation, filenameStarts) {
  const { features, options } = observation;
  switch (part.Type) {
    case "Lit":
      if (typeof part.Value === "string" && part.Value.includes("\\"))
        observation.quoted = true;
      if (options.dialect === "mksh" && quoting !== "dblquoted" && typeof part.Value === "string") {
        const equals = part.Value.indexOf("=");
        if (equals !== -1 && (filenameStarts.at(0)?.offset ?? Infinity) > equals) {
          const throughEquals = part.Value.slice(0, equals + 1);
          return {
            ...dynamic(true),
            prefix: quoting === "unknown" && throughEquals.includes("\\") ? "" : decodeUnquotedLit(throughEquals, "mksh").text
          };
        }
      }
      if (typeof part.Value === "string" && filenameStarts.length > 0) {
        return filenameLiteral(part.Value, filenameStarts, quoting, observation);
      }
      break;
    case "SglQuoted":
      observation.quoted = true;
      break;
    case "DblQuoted": {
      observation.quoted = true;
      const inner = summarize(part, "dblquoted", observation);
      if (part.Dollar) {
        features.add("locale");
        return options.dialect === "bash" ? dynamic(false, true) : dynamic(inner.required || !inner.many, inner.many);
      }
      inner.required ||= !inner.many;
      return inner;
    }
    case "ParamExp":
      features.add("expansion");
      return parameter(part, quoting, observation);
    case "CmdSubst":
      features.add("expansion");
      if (quoting !== "dblquoted" && options.dialect !== "zsh")
        observation.generatedGlob = true;
      return dynamic(quoting === "dblquoted", quoting !== "dblquoted");
    case "ArithmExp":
      features.add("expansion");
      return quoting === "dblquoted" || options.dialect === "zsh" ? dynamic(true) : dynamic(false, true);
    case "ProcSubst":
      features.add("expansion");
      return dynamic(true);
    case "BraceExp":
      features.add("brace");
      for (const alternative of part.Elems ?? []) {
        if (alternative)
          summarize(alternative, quoting, observation);
        else
          observation.missing = true;
      }
      return dynamic(false, true);
    case "ExtGlob":
      features.add("glob");
      return dynamic(true);
    case "TypedNil":
      observation.missing = true;
      break;
    default:
      features.add("expansion");
      return dynamic(false, true);
  }
  const result = resolvePart(part, quoting, false, options.dialect);
  if (result.ok)
    return literal(result.text, part.Type === "SglQuoted" || result.text !== "");
  features.add(result.reason);
  observation.truncatesWord ||= result.truncatesWord === true;
  return dynamic(part.Type === "SglQuoted", part.Type !== "SglQuoted");
}
function zshParameterContainsBrace(part) {
  let found = false;
  walk(part, (node) => {
    if (found || node?.Type === "CmdSubst" || node?.Type === "ProcSubst")
      return false;
    found = node?.Type === "BraceExp" || (node?.Type === "Lit" || node?.Type === "SglQuoted") && typeof node.Value === "string" && /[{}]/.test(node.Value);
    return !found;
  });
  return found;
}
function summarize(word, quoting, observation) {
  const parts = nodeArray(word.Parts);
  const filenameStarts = quoting === "dblquoted" ? [] : wordFilenameExpansions(parts, observation.options);
  const { dialect } = observation.options;
  let merged = literal("");
  if (word.Parts?.includes(null)) {
    observation.features.add("unsupported");
    observation.missing = true;
  }
  if (dialect === "zsh" && hasOpaqueZshParameter(parts)) {
    observation.features.add("unsupported");
    observation.missing = true;
  }
  if (dialect === "mksh" && quoting !== "dblquoted" && hasMkshAssignmentEquals(parts)) {
    observation.mkshEquals = true;
    observation.features.add("tilde");
  }
  if (quoting !== "dblquoted" && observation.options.filenameGeneration !== false && hasUnquotedBracketExpression(parts))
    observation.features.add("glob");
  let filenameIndex = 0;
  for (const [index, part] of parts.entries()) {
    if (quoting !== "dblquoted" && observation.options.filenameGeneration !== false && part.Type === "Lit" && typeof part.Value === "string" && decodeUnquotedLit(part.Value, dialect).hasGlob)
      observation.features.add("glob");
    const start = filenameIndex;
    while (filenameStarts[filenameIndex]?.part === index)
      filenameIndex++;
    merged = append(merged, summarizePart(part, quoting, observation, filenameStarts.slice(start, filenameIndex)));
  }
  return merged;
}
function literalAlternatives(parts) {
  let total = 1;
  let empty = 1;
  for (const part of parts ?? []) {
    if (part?.Type === "BraceExp") {
      if (part.Sequence || !part.Elems?.length)
        return void 0;
      let alternatives = 0;
      let unanchored = 0;
      for (const item of part.Elems) {
        const count = item && literalAlternatives(item.Parts);
        if (!count)
          return void 0;
        alternatives += count.total;
        unanchored += count.empty;
      }
      total *= alternatives;
      empty *= unanchored;
      if (!Number.isSafeInteger(total))
        return void 0;
    } else if (part?.Type === "Lit" && typeof part.Value === "string") {
      if (part.Value.includes("~"))
        return void 0;
      if (decodeUnquotedLit(part.Value).text !== "")
        empty = 0;
    } else if (part?.Type === "SglQuoted" || part?.Type === "DblQuoted") {
      if (part.Type === "DblQuoted" && part.Dollar)
        return void 0;
      empty = 0;
    } else {
      return void 0;
    }
  }
  return { total, empty };
}
function braceFields(parts, observation) {
  if ([...observation.features].some((feature) => feature !== "brace" && feature !== "locale")) {
    return { min: 0, max: null };
  }
  const count = literalAlternatives(parts);
  if (!count)
    return { min: 0, max: null };
  const dialect = observation.options.dialect;
  const bashCount = count.total - count.empty;
  if (dialect === "bash")
    return { min: bashCount, max: bashCount };
  return { min: count.total, max: count.total };
}
function missingWordFacts() {
  return {
    resolution: { static: false, reason: "unsupported" },
    features: ["unsupported"],
    fields: { min: 0, max: null },
    knownPrefix: "",
    knownSuffix: "",
    basename: { known: false },
    quoted: false
  };
}
function describeWord(word, options) {
  if (typeof options.dialect !== "string")
    throw new TypeError("describeWord requires a dialect");
  if (word.Type === "TypedNil")
    return missingWordFacts();
  if (word.Type !== "Word") {
    throw new TypeError(`describeWord expects a "Word" node, got "${word.Type}"`);
  }
  const parts = nodeArray(word.Parts);
  if (hasUnsupportedWordSyntax(word, parts))
    return { ...missingWordFacts(), quoted: true };
  const braceExpansion = canExpandBraces(options);
  const braces = word.Parts?.includes(null) ? "unsupported" : observeBraces(word, braceExpansion, options.dialect);
  const resolution = resolveObservedWord(word, options, braces);
  const declarationAssignment = isProtectedDeclarationAssignment(parts, options);
  const observation = {
    options: declarationAssignment ? { ...options, filenameGeneration: false } : options,
    features: /* @__PURE__ */ new Set(),
    quoted: false,
    generatedGlob: false,
    missing: false,
    opaqueBraceOperand: false,
    zshParameter: false,
    mkshEquals: false,
    truncatesWord: false
  };
  const fragment = summarize(word, options.context === void 0 ? "unknown" : "unquoted", observation);
  const { features, quoted } = observation;
  if (!resolution.static)
    features.add(resolution.reason);
  const braceParts = typeof braces === "object" ? braces.Parts : word.Parts;
  const expanded = braceExpansion && (braces !== false && braces !== "unsupported" || (word.Parts?.some((part) => part?.Type === "BraceExp") ?? false));
  const glob = observation.options.filenameGeneration !== false && features.has("glob");
  const nullglobFromExpansion = options.filenameGeneration !== false && observation.generatedGlob && options.dialect === "bash";
  let fields;
  if (resolution.static) {
    const count = fragment.required ? 1 : 0;
    fields = { min: count, max: count };
  } else if (observation.missing || observation.opaqueBraceOperand || options.dialect === "mksh" && options.context === "declaration-argument" && mkshDeclarationMaySplit(parts) || braces === "unsupported" || braces === "unbounded" || glob)
    fields = { min: 0, max: null };
  else if (declarationAssignment)
    fields = { min: 1, max: 1 };
  else if (expanded)
    fields = braceFields(braceParts, observation);
  else
    fields = {
      min: fragment.required && !nullglobFromExpansion ? 1 : 0,
      max: fragment.many ? null : 1
    };
  if (observation.zshParameter)
    fields = { min: 0, max: fields.max };
  const edges = fields.max === 1 && braces !== "unsupported" && !expanded;
  const knownPrefix = resolution.static ? resolution.text : edges ? fragment.prefix : "";
  const knownSuffix = resolution.static ? resolution.text : edges && !observation.truncatesWord && !observation.zshParameter && !observation.mkshEquals ? fragment.suffix : "";
  const slash = knownSuffix.lastIndexOf("/");
  const component = resolution.static || slash !== -1 ? knownSuffix.slice(slash + 1) : "";
  const basename5 = fields.min === 1 && fields.max === 1 && component !== "" ? { known: true, text: component } : { known: false };
  return {
    resolution,
    features: resolution.static ? [] : FEATURE_ORDER.filter((reason) => features.has(reason)),
    fields,
    knownPrefix,
    knownSuffix,
    basename: basename5,
    quoted
  };
}
var declarationUtilities = {
  posix: /* @__PURE__ */ new Set(["export", "readonly", "local"]),
  bash: /* @__PURE__ */ new Set(["export", "readonly", "local", "typeset", "declare"]),
  mksh: /* @__PURE__ */ new Set(["export", "readonly", "local", "typeset", "integer"]),
  zsh: /* @__PURE__ */ new Set([
    "export",
    "readonly",
    "local",
    "typeset",
    "declare",
    "integer"
  ])
};
var zshPrecommands = /* @__PURE__ */ new Set([
  "noglob",
  "nocorrect",
  "-",
  "exec",
  "command",
  "builtin"
]);
function declarationOperands(args, options) {
  const { dialect } = options;
  const text = (index2) => {
    const word = args.at(index2);
    const resolved = word && resolveWord(word, options);
    return resolved?.static ? resolved.text : void 0;
  };
  let index = 0;
  let modifiedFrom = Infinity;
  const ordinary = () => ({ first: Infinity, certain: false, modifiedFrom });
  let utility = text(index);
  while (utility !== void 0 && (utility === "command" || utility === "builtin" || dialect === "zsh" && zshPrecommands.has(utility))) {
    const command = utility === "command";
    const exec = utility === "exec";
    if (utility === "builtin" && dialect === "posix")
      return ordinary();
    if (dialect === "zsh")
      modifiedFrom = Math.min(modifiedFrom, index + 1);
    utility = text(++index);
    while (command && utility !== void 0 && /^-p+$/.test(utility))
      utility = text(++index);
    while (exec && (utility === "-a" || utility === "-c" || utility === "-l")) {
      index += utility === "-a" ? 2 : 1;
      utility = text(index);
    }
    if (utility === "--")
      utility = text(++index);
    if (utility?.startsWith("-") && !(dialect === "zsh" && utility === "-"))
      return ordinary();
  }
  if (index >= args.length - 1)
    return ordinary();
  if (utility === void 0)
    return { first: index + 1, certain: false, modifiedFrom };
  return declarationUtilities[dialect].has(utility) ? { first: index + 1, certain: modifiedFrom === Infinity, modifiedFrom } : ordinary();
}
function sharedEdge(left, right, suffix = false) {
  let length = 0;
  while (length < Math.min(left.length, right.length)) {
    const index = suffix ? -length - 1 : length;
    if (left.at(index) !== right.at(index))
      break;
    length++;
  }
  return suffix ? left.slice(left.length - length) : left.slice(0, length);
}
function combineDeclarationFacts(ordinary, declaration) {
  const ordinaryResolution = ordinary.resolution;
  const declarationResolution = declaration.resolution;
  let resolution = ordinaryResolution.static ? declarationResolution : ordinaryResolution;
  if (ordinaryResolution.static && declarationResolution.static && ordinaryResolution.text !== declarationResolution.text) {
    resolution = { static: false, reason: "unsupported" };
  }
  const fields = {
    min: Math.min(ordinary.fields.min, declaration.fields.min),
    max: ordinary.fields.max === null || declaration.fields.max === null ? null : Math.max(ordinary.fields.max, declaration.fields.max)
  };
  const atMostOne = fields.max !== null && fields.max <= 1;
  const basename5 = ordinary.basename;
  return {
    resolution,
    features: resolution.static ? [] : FEATURE_ORDER.filter((reason) => reason === resolution.reason || ordinary.features.includes(reason) || declaration.features.includes(reason)),
    fields,
    knownPrefix: atMostOne ? sharedEdge(ordinary.knownPrefix, declaration.knownPrefix) : "",
    knownSuffix: atMostOne ? sharedEdge(ordinary.knownSuffix, declaration.knownSuffix, true) : "",
    basename: atMostOne && fields.min === 1 && basename5.known && declaration.basename.known && basename5.text === declaration.basename.text ? basename5 : { known: false },
    quoted: ordinary.quoted || declaration.quoted
  };
}
function commandWordFacts(args, options) {
  const operands = declarationOperands(args, options);
  const declaration = { ...options, context: "declaration-argument" };
  const { dialect } = options;
  return (index) => {
    const word = args.at(index);
    if (word == null)
      return missingWordFacts();
    let facts;
    if (index >= operands.first) {
      const parts = nodeArray(word.Parts);
      const assignment = assignmentArgumentKind(parts);
      if (dialect === "mksh" && mkshDeclarationMaySplit(parts)) {
        facts = describeWord(word, declaration);
      } else if (assignment !== void 0 || dialect === "zsh" && zshAssignmentValueStart(parts)) {
        const declared = describeWord(word, declaration);
        facts = operands.certain && (dialect !== "posix" || assignment === "scalar") ? declared : combineDeclarationFacts(describeWord(word, options), declared);
      }
    }
    facts ??= describeWord(word, options);
    if (index < operands.modifiedFrom)
      return facts;
    return {
      ...facts,
      fields: { min: 0, max: facts.fields.max },
      knownSuffix: facts.resolution.static ? facts.knownSuffix : "",
      basename: { known: false }
    };
  };
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/enumerate-commands.js
function opaqueSubscript(node) {
  return node.X?.Type === "Word" && Boolean(node.X.Parts?.length) && node.X.Parts?.every((part) => part?.Type === "Lit") === true;
}
function isPipeOp(op) {
  return op === Pipe || op === PipeAll;
}
var MAX_STRUCTURAL_DEPTH = 500;
function pushContext(context, frame) {
  return [...context, frame];
}
function scanForHiddenCommands(root, context, inventory, depth) {
  const pending = [root];
  while (pending.length > 0) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index--) {
        pending.push(value[index]);
      }
      continue;
    }
    if (typeof value !== "object" || value === null || value instanceof Uint8Array) {
      continue;
    }
    if (isSyntaxNode2(value) && value.Type === "FlagsArithm" && opaqueSubscript(value)) {
      inventory.uncertainties.push({
        reason: "opaque-zsh-subscript",
        node: value,
        context
      });
    }
    if (isSyntaxNode2(value) && value.Type === "CmdSubst") {
      visitStmtList(nodeArray(value.Stmts), pushContext(context, { kind: "cmdSubst" }), inventory, depth + 1);
      continue;
    }
    if (isSyntaxNode2(value) && value.Type === "ProcSubst") {
      visitStmtList(nodeArray(value.Stmts), pushContext(context, { kind: "procSubst" }), inventory, depth + 1);
      continue;
    }
    const fields = Object.values(value);
    for (let index = fields.length - 1; index >= 0; index--) {
      pending.push(fields[index]);
    }
  }
}
function visitStmtList(stmts, context, inventory, depth) {
  for (const stmt of stmts) {
    visitStmt(stmt, context, inventory, depth);
  }
}
function visitStmt(stmt, context, inventory, depth) {
  if (depth > MAX_STRUCTURAL_DEPTH) {
    throw new ShAnalyzeMaxDepthError(MAX_STRUCTURAL_DEPTH);
  }
  let stmtContext = context;
  if (stmt.Negated) {
    stmtContext = pushContext(stmtContext, { kind: "negated" });
  }
  if (stmt.Background) {
    stmtContext = pushContext(stmtContext, { kind: "background" });
  }
  scanForHiddenCommands(stmt.Redirs, stmtContext, inventory, depth);
  const cmd = stmt.Cmd;
  if (isSyntaxNode2(cmd)) {
    visitCommand(cmd, stmtContext, inventory, depth);
  }
}
function flattenPipelineStages(cmd) {
  const stages = [];
  const workStack = [cmd.Y, cmd.X];
  while (workStack.length > 0) {
    const operandStmt = workStack.pop();
    if (!isSyntaxNode2(operandStmt)) {
      continue;
    }
    const innerCmd = operandStmt.Cmd;
    if (isSyntaxNode2(innerCmd) && innerCmd.Type === "BinaryCmd" && isPipeOp(innerCmd.Op)) {
      workStack.push(innerCmd.Y, innerCmd.X);
    } else {
      stages.push(operandStmt);
    }
  }
  return stages;
}
function visitBinaryCmd(cmd, context, inventory, depth) {
  const op = cmd.Op;
  if (isPipeOp(op)) {
    const stages = flattenPipelineStages(cmd);
    stages.forEach((stage, index) => {
      visitStmt(stage, pushContext(context, { kind: "pipeline", stage: index }), inventory, depth + 1);
    });
    return;
  }
  const rightOperands = [];
  let spine = cmd;
  for (; ; ) {
    const spineOp = spine.Op;
    const frame = spineOp === AndStmt ? { kind: "and", side: "right" } : spineOp === OrStmt ? { kind: "or", side: "right" } : void 0;
    const y = spine.Y;
    if (isSyntaxNode2(y)) {
      rightOperands.push({ stmt: y, frame });
    }
    const x = spine.X;
    if (!isSyntaxNode2(x)) {
      break;
    }
    const innerCmd = x.Cmd;
    if (isSyntaxNode2(innerCmd) && innerCmd.Type === "BinaryCmd" && !isPipeOp(innerCmd.Op)) {
      spine = innerCmd;
      continue;
    }
    visitStmt(x, context, inventory, depth + 1);
    break;
  }
  for (const { stmt, frame } of rightOperands) {
    visitStmt(stmt, frame ? pushContext(context, frame) : context, inventory, depth + 1);
  }
}
function visitIfClause(clause, context, inventory, depth) {
  let current = clause;
  let currentContext = context;
  let currentDepth = depth;
  for (; ; ) {
    visitStmtList(nodeArray(current.Cond), pushContext(currentContext, { kind: "if", branch: "cond" }), inventory, currentDepth);
    visitStmtList(nodeArray(current.Then), pushContext(currentContext, { kind: "if", branch: "then" }), inventory, currentDepth);
    const elseClause = current.Else;
    if (!isSyntaxNode2(elseClause)) {
      return;
    }
    current = elseClause;
    currentContext = pushContext(currentContext, {
      kind: "if",
      branch: "else"
    });
    currentDepth += 1;
  }
}
function visitCommand(cmd, context, inventory, depth) {
  switch (cmd.Type) {
    case "CallExpr": {
      scanForHiddenCommands(cmd.Assigns, context, inventory, depth);
      scanForHiddenCommands(cmd.Args, context, inventory, depth);
      const args = cmd.Args ?? [];
      if (args.length > 0) {
        const { dialect } = inventory;
        if (dialect === void 0) {
          const argv = args.map((word) => word === null ? { static: false, reason: "unsupported" } : resolveWord(word, { context: "command-argument" }));
          inventory.commands.push({ node: cmd, argv0: argv[0], argv, context });
        } else {
          const wordFacts = commandWordFacts(args, {
            context: "command-argument",
            dialect
          });
          const argvFacts = args.map((_, index) => wordFacts(index));
          const argv = argvFacts.map(({ resolution }) => resolution);
          inventory.commands.push({
            node: cmd,
            argv0: argv[0],
            argv,
            dialect,
            argvFacts,
            context
          });
        }
      }
      return;
    }
    case "BinaryCmd":
      visitBinaryCmd(cmd, context, inventory, depth);
      return;
    case "Block":
      visitStmtList(nodeArray(cmd.Stmts), context, inventory, depth + 1);
      return;
    case "Subshell":
      visitStmtList(nodeArray(cmd.Stmts), pushContext(context, { kind: "subshell" }), inventory, depth + 1);
      return;
    case "IfClause":
      visitIfClause(cmd, context, inventory, depth + 1);
      return;
    case "CaseClause":
    case "CaseItem": {
      if (cmd.Type === "CaseClause") {
        scanForHiddenCommands(cmd.Word, context, inventory, depth);
      }
      const items = cmd.Type === "CaseClause" ? nodeArray(cmd.Items) : [cmd];
      for (const item of items) {
        scanForHiddenCommands(item.Patterns, context, inventory, depth);
        visitStmtList(nodeArray(item.Stmts), pushContext(context, { kind: "case" }), inventory, depth + 1);
      }
      return;
    }
    case "ForClause": {
      scanForHiddenCommands(cmd.Loop, context, inventory, depth);
      visitStmtList(nodeArray(cmd.Do), pushContext(context, { kind: "loop", role: "body" }), inventory, depth + 1);
      return;
    }
    case "WhileClause": {
      visitStmtList(nodeArray(cmd.Cond), pushContext(context, { kind: "loop", role: "cond" }), inventory, depth + 1);
      visitStmtList(nodeArray(cmd.Do), pushContext(context, { kind: "loop", role: "body" }), inventory, depth + 1);
      return;
    }
    case "FuncDecl": {
      const body = cmd.Body;
      if (isSyntaxNode2(body)) {
        const names = cmd.Name ? [cmd.Name.Value] : nodeArray(cmd.Names).map((name) => name.Value);
        visitStmt(body, pushContext(context, { kind: "function", names }), inventory, depth + 1);
      }
      return;
    }
    case "CoprocClause": {
      scanForHiddenCommands(cmd.Name, context, inventory, depth);
      const stmt = cmd.Stmt;
      if (isSyntaxNode2(stmt)) {
        visitStmt(stmt, pushContext(context, { kind: "coproc" }), inventory, depth + 1);
      }
      return;
    }
    case "DeclClause":
      scanForHiddenCommands(cmd.Args, context, inventory, depth);
      return;
    case "LetClause":
      scanForHiddenCommands(cmd.Exprs, context, inventory, depth);
      return;
    case "TestClause":
      scanForHiddenCommands(cmd.X, context, inventory, depth);
      return;
    case "ArithmCmd":
      scanForHiddenCommands(cmd.X, context, inventory, depth);
      return;
    case "TestDecl": {
      scanForHiddenCommands(cmd.Description, context, inventory, depth);
      const body = cmd.Body;
      if (isSyntaxNode2(body)) {
        visitStmt(body, context, inventory, depth + 1);
      }
      return;
    }
    case "TimeClause": {
      const stmt = cmd.Stmt;
      if (isSyntaxNode2(stmt)) {
        visitStmt(stmt, context, inventory, depth + 1);
      }
      return;
    }
    default:
      scanForHiddenCommands(cmd, context, inventory, depth);
  }
}
function enumerateCommands(root, options) {
  const inventory = {
    commands: [],
    uncertainties: [],
    dialect: options?.dialect
  };
  if (root.Type === "File") {
    visitStmtList(nodeArray(root.Stmts), [], inventory, 0);
  } else if (root.Type === "Stmt") {
    visitStmt(root, [], inventory, 0);
  } else {
    visitCommand(root, [], inventory, 0);
  }
  inventory.commands = inventory.commands.map((site) => ({ site, offset: nodePos(site.node).Offset })).sort((a, b) => a.offset - b.offset).map(({ site }) => site);
  return {
    commands: inventory.commands,
    uncertainties: inventory.uncertainties
  };
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/deep-freeze.js
function deepFreeze2(value) {
  if (value !== null && (typeof value === "object" || typeof value === "function")) {
    for (const key of Object.getOwnPropertyNames(value)) {
      const prop = Reflect.get(value, key);
      if (prop !== null && typeof prop === "object") {
        deepFreeze2(prop);
      }
    }
    Object.freeze(value);
  }
  return value;
}

// node_modules/.pnpm/sh-analysis@0.4.0/node_modules/sh-analysis/dist/resolve-argv0.js
var DEFAULT_TRANSPARENT_WRAPPERS = deepFreeze2([
  // `command [-pVv] command_name [argument ...]` — Bash Reference Manual
  // §4.1 / POSIX `command`. `-p` takes no operand and doesn't change what
  // runs. `-v`/`-V`, however, make `command` itself *print* information
  // about `command_name` (its path, or a human-readable description)
  // rather than execute it at all — so `command -v rm x` never runs `rm`;
  // the effective command is `command` itself, regardless of what follows
  // (`stopsChainFlags`, not `noArgFlags` — see `WrapperSpec.stopsChainFlags`'s
  // doc comment).
  {
    names: ["command"],
    shellBuiltin: true,
    noArgFlags: ["-p"],
    stopsChainFlags: ["-v", "-V"]
  },
  // `exec [-cl] [-a name] [command [arguments]]` — Bash Reference Manual
  // §4.1. `-c`/`-l` take no operand; `-a name` supplies argv0 for the
  // wrapped command and takes `name` as its operand.
  {
    names: ["exec"],
    shellBuiltin: true,
    noArgFlags: ["-c", "-l"],
    argFlags: ["-a"]
  },
  // `env [-i0v] [-u name] [-C dir] [name=value]... [utility
  // [argument...]]` — POSIX `env` (`-i`) plus GNU coreutils env(1)'s
  // commonly documented long/short forms. `VAR=val` operands preceding the
  // utility are `env`'s own environment-setting mechanism (distinct from
  // `CallExpr.Assigns`). `-S`/`--split-string` is deliberately *not* an
  // `argFlags` entry — see `unresolvableFlags` below.
  {
    names: ["env"],
    // GNU env v9.8 src/env.c and FreeBSD releng/14.3 usr.bin/env/env.c
    // scan strchr(word, '=') after getopt; options never resume afterward.
    // https://github.com/coreutils/coreutils/blob/v9.8/src/env.c#L797
    // https://github.com/freebsd/freebsd-src/blob/releng/14.3/usr.bin/env/env.c#L188
    assignmentOperands: "env",
    loneDashEndsOptions: true,
    noArgFlags: ["-i", "--ignore-environment", "-0", "--null", "-v", "--debug"],
    argFlags: ["-u", "--unset", "-C", "--chdir"],
    // GNU env(1) `-S`/`--split-string=S`: processes and splits `S` into
    // separate arguments, splicing them into the invoked command's argv
    // (documented use: shebang lines with multiple arguments) — verified
    // empirically: `env -S 'echo hello world'` runs `echo` with args
    // `hello`, `world`, not a command literally named by the operand text.
    // The real wrapped command therefore lives *inside* `S`'s own text,
    // not at a fixed "next word" position this table can name — reporting
    // *any* word here as effective (the flag, `S`'s value, or whatever
    // word happens to follow) would be a guess, not a fact. `resolveArgv0`
    // stops here with `reason: 'embedded-command'` instead.
    unresolvableFlags: ["-S", "--split-string"]
  },
  // `nohup utility [argument...]` — POSIX `nohup`. No documented options
  // besides the utility itself; the word right after `nohup` is always
  // the wrapped command.
  { names: ["nohup"] },
  // `nice [-n adjustment] utility [argument...]` (GNU coreutils nice(1))
  // or the POSIX legacy attached form `nice -increment utility` (POSIX
  // `nice`, e.g. `nice -19 cmd`). `noArgFlagPattern` recognizes the
  // attached numeric form; `-n`/`--adjustment` take the adjustment as a
  // separate operand word, or attached (`-n10`, verified empirically
  // against GNU coreutils nice(1) — `nice -n10 cmd` runs `cmd`).
  {
    names: ["nice"],
    argFlags: ["-n", "--adjustment"],
    noArgFlagPattern: /^-\d+$/
  },
  // `time [-p] utility [argument...]` — the *standalone* `time(1)` utility
  // (POSIX), not bash's `time` reserved word: mvdan/sh always parses a
  // statement-initial, unquoted `time` as a `TimeClause` node (see
  // `enumerate-commands.ts`'s doc comment — `enumerateCommands` treats it
  // as transparent and never emits a `CallExpr`/`CommandSite` for it), so
  // this entry only ever matches an argv0 word reading literally `time`
  // that reached `CallExpr.Args` some other way (quoted — `"time" cmd`
  // suppresses reserved-word recognition — or as another wrapper's
  // operand, e.g. `env time cmd`). `-p` (POSIX) and GNU time(1)'s
  // `--verbose`/`--portability` take no operand; `-o file`/`-f format`
  // (GNU) take one.
  {
    names: ["time"],
    noArgFlags: ["-p", "--verbose", "--portability"],
    argFlags: ["-o", "--output", "-f", "--format"]
  },
  // `timeout [OPTION] DURATION COMMAND [ARG]...` — GNU coreutils
  // timeout(1). `--preserve-status`/`--foreground`/`-v` take no operand;
  // `-k`/`-s` take one; `DURATION` is a single mandatory positional
  // operand before the wrapped command, regardless of how many flags
  // precede it.
  {
    names: ["timeout"],
    noArgFlags: ["--preserve-status", "--foreground", "-v", "--verbose"],
    argFlags: ["-k", "--kill-after", "-s", "--signal"],
    positionalOperandsBeforeCommand: 1
  },
  // sudo(8). Only option forms that are documented (verified against real
  // `sudo -h` usage/option output) to still be followed by a command are
  // modeled: `-A`/`-b`/`-E`/`-H`/`-k`/`-n`/`-P`/`-S` take no operand;
  // `-g group`/`-p prompt`/`-u user` take one, in any getopt-standard
  // attached/clustered form (e.g. `-ualice`, `-Eu alice`). Deliberately
  // excludes `-e`/`-i`/`-l`/`-s`/`-v`/`-K` — sudo(8) documents these as
  // changing sudo's *mode* (edit, login shell, list, shell, validate,
  // reset) such that no ordinary "wrapped command" word necessarily
  // follows at all; modeling them as transparent would risk guessing a
  // command that isn't really there. Also deliberately excludes
  // `-D`/`--chdir`, `-C`/`--close-from`, `-R`/`--chroot`,
  // `-T`/`--command-timeout`, `-h`/`--host`, `-U`/`--other-user`,
  // `--preserve-env[=list]`, and every other option `sudo -h` documents
  // that this table doesn't name above — an unrecognized flag-shaped word
  // now correctly makes the whole resolution unresolvable (see
  // `resolveArgv0`'s doc comment) rather than being silently misidentified
  // as the wrapped command, so leaving these unmodeled is safe, not a gap.
  // `VAR=value` operands before the command are sudo's own
  // environment-setting mechanism, "similar to env" per sudo(8).
  {
    names: ["sudo"],
    // is_envar rejects '/' and '=' prefixes; !got_end_of_args prevents
    // assignments after --, while the enclosing loop resumes getopt.
    // https://github.com/sudo-project/sudo/blob/v1.9.17p2/src/parse_args.c#L263
    assignmentOperands: "sudo",
    noArgFlags: ["-A", "-b", "-E", "-H", "-k", "-n", "-P", "-S"],
    argFlags: ["-g", "-p", "-u"]
  }
]);
var BASH_SINGLE_DASH_FLAGS = [
  "-debug",
  "-debugger",
  "-dump-po-strings",
  "-dump-strings",
  "-help",
  "-login",
  "-noediting",
  "-noprofile",
  "-norc",
  "-posix",
  "-pretty-print",
  "-protected",
  "-restricted",
  "-verbose",
  "-version",
  "-wordexp"
];
var DEFAULT_EMBEDDED_COMMAND_INTERPRETERS = deepFreeze2([
  // bash(1) INVOCATION/OPTIONS: `-o option` and `-O shopt_option` each take
  // the next word, and in a cluster the operands are taken in order from
  // the following words (`-oc errexit 'cmd'` runs `cmd`). `--rcfile` and
  // `--init-file` take a file. `+c` is accepted as `-c`.
  {
    names: ["bash"],
    operandOptions: ["o", "O"],
    operandAttachment: "separate-word",
    operandLongOptions: ["--rcfile", "--init-file", "-rcfile", "-init-file"],
    noOperandLongOptions: BASH_SINGLE_DASH_FLAGS,
    plusCSelectsCommand: true
  },
  // POSIX `sh`: `-o option` is the only portable operand option. `sh` is
  // bash, dash or another shell depending on the system, so this entry
  // models the superset: `-O` and bash's `--rcfile`/`--init-file` take an
  // operand so that a bash-backed `sh -O extglob -c` or `sh --rcfile f -c`
  // is not misread (dash rejects them, and rejecting means nothing runs).
  {
    names: ["sh"],
    operandOptions: ["o", "O"],
    operandAttachment: "separate-word",
    operandLongOptions: ["--rcfile", "--init-file", "-rcfile", "-init-file"],
    noOperandLongOptions: BASH_SINGLE_DASH_FLAGS,
    plusCSelectsCommand: true
  },
  // dash(1): `-o option` takes the next word, even within a cluster.
  {
    names: ["dash"],
    operandOptions: ["o"],
    operandAttachment: "separate-word",
    plusCSelectsCommand: true
  },
  // zsh 5.9: `-o option` takes an attached or separate name; --emulate
  // and +-emulate consume a mode. Native -b/+b end options after their
  // cluster; a stacked '-' and the whole words '+' / '+-' also end them.
  {
    names: ["zsh"],
    operandOptions: ["o"],
    operandAttachment: "rest-of-cluster",
    operandLongOptions: ["--emulate", "+-emulate"],
    optionTerminatorLetters: ["b", "-"],
    optionTerminatorWords: ["+", "+-"],
    plusCSelectsCommand: true
  },
  // ksh93u+ AJM 2012-08-01: a separate -o/+o name is omitted when the
  // next word starts with either sign. Attached names still consume the
  // rest of the cluster. +c disables command mode rather than selecting a
  // string (Apple 93u+ and Linux 93u+m); clearing a prior -c is unmodeled.
  // Apple -R consumes a cross-reference database path; Linux rejects -R.
  {
    names: ["ksh", "ksh93"],
    operandOptions: ["o", "R"],
    operandAttachment: "rest-of-cluster",
    optionalOperandOptions: ["o"],
    optionTerminatorWords: ["+"],
    plusCSelectsCommand: false
  },
  // mksh R59: -o names attach to the cluster or consume the next word;
  // +c does not select a command string. No omitted-operand rule is assumed.
  {
    names: ["mksh"],
    operandOptions: ["o"],
    operandAttachment: "rest-of-cluster"
  }
]);
function isAssignmentShapedText(text) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(text);
}
function matchesAttachedLongFlag(text, flags) {
  return flags.some((flag) => flag.startsWith("--") && text.startsWith(`${flag}=`));
}
function looksLikeFlag(text) {
  return text.length > 1 && text.startsWith("-") && text !== "--";
}
function matchesWholeOrAttachedFlag(text, flags) {
  return flags.some((flag) => {
    if (text === flag) {
      return true;
    }
    if (flag.startsWith("--")) {
      return text.startsWith(`${flag}=`);
    }
    return flag.length === 2 && text.startsWith(flag) && text.length > flag.length;
  });
}
function matchShortFlagCluster(text, spec) {
  if (!text.startsWith("-") || text.startsWith("--") || text.length < 2) {
    return "no-match";
  }
  const chars = text.slice(1);
  for (let i = 0; i < chars.length; i += 1) {
    const flagToken = `-${chars[i]}`;
    if (spec.noArgFlags?.includes(flagToken) === true) {
      continue;
    }
    if (spec.argFlags?.includes(flagToken) === true) {
      return chars.slice(i + 1).length > 0 ? "one" : "two";
    }
    return "no-match";
  }
  return "one";
}
function findWrapperSpec(wrappers, text) {
  const exact = wrappers.find((spec) => spec.names.includes(text));
  if (exact !== void 0 || !text.startsWith("/")) {
    return exact;
  }
  const name = text.slice(text.lastIndexOf("/") + 1);
  if (name === "") {
    return void 0;
  }
  return wrappers.find((spec) => spec.shellBuiltin !== true && spec.names.includes(name));
}
function advancePastWrapperOperands(site, argv, startIndex, spec, dialect, originalIndex) {
  let index = startIndex;
  let positionalSeen = 0;
  let optionsEnded = false;
  const assignmentGrammar = spec.assignmentOperands;
  const requiredPositional = spec.positionalOperandsBeforeCommand ?? 0;
  while (index < argv.length) {
    const word = argv[index];
    const text = word.static ? word.text : assignmentGrammar !== void 0 && (assignmentGrammar === "env" || !optionsEnded) && (word.reason === "tilde" || word.reason === "locale") ? singleFieldAssignmentPrefix(site.node.Args?.[originalIndex(index)], dialect) : void 0;
    if (text === void 0) {
      return { kind: "next", index };
    }
    if (!optionsEnded && text === "--") {
      optionsEnded = true;
      index += 1;
      if (spec.loneDashEndsOptions === true) {
        const operand = argv.at(index);
        if (operand?.static === true && operand.text === "-") {
          index += 1;
        }
      }
      continue;
    }
    const canRecognizeAssignment = (assignmentGrammar === "env" || !optionsEnded) && (assignmentGrammar === "shell-identifier" || optionsEnded || !looksLikeFlag(text));
    if (canRecognizeAssignment && assignmentGrammar === "env" && text.startsWith("=")) {
      return { kind: "unresolvable", reason: "ambiguous-assignment", index };
    }
    const isAssignment = assignmentGrammar === "shell-identifier" ? isAssignmentShapedText(text) : text.includes("=") && (assignmentGrammar === "env" || assignmentGrammar === "sudo" && !text.startsWith("/") && !text.startsWith("="));
    if (canRecognizeAssignment && isAssignment) {
      if (assignmentGrammar === "env") {
        optionsEnded = true;
      }
      index += 1;
      continue;
    }
    if (!word.static)
      return { kind: "next", index };
    if (!optionsEnded) {
      if (spec.unresolvableFlags !== void 0 && matchesWholeOrAttachedFlag(text, spec.unresolvableFlags)) {
        return { kind: "unresolvable", reason: "embedded-command", index };
      }
      if (spec.stopsChainFlags !== void 0 && matchesWholeOrAttachedFlag(text, spec.stopsChainFlags)) {
        return { kind: "truncated" };
      }
      if (spec.noArgFlags?.includes(text) === true) {
        index += 1;
        continue;
      }
      if (spec.noArgFlagPattern?.test(text) === true) {
        index += 1;
        continue;
      }
      if (spec.argFlags?.includes(text) === true) {
        index += 2;
        continue;
      }
      if (spec.argFlags !== void 0 && matchesAttachedLongFlag(text, spec.argFlags)) {
        index += 1;
        continue;
      }
      const clusterMatch = matchShortFlagCluster(text, spec);
      if (clusterMatch === "one") {
        index += 1;
        continue;
      }
      if (clusterMatch === "two") {
        index += 2;
        continue;
      }
      if (text === "-" && spec.loneDashEndsOptions === true) {
        optionsEnded = true;
        index += 1;
        continue;
      }
      if (looksLikeFlag(text)) {
        return { kind: "unresolvable", reason: "unknown-flag", index };
      }
    }
    if (positionalSeen < requiredPositional) {
      positionalSeen += 1;
      index += 1;
      continue;
    }
    return { kind: "next", index };
  }
  return { kind: "truncated" };
}
function findInterpreterSpec(interpreters, text) {
  const name = text.slice(text.lastIndexOf("/") + 1);
  return interpreters.find((spec) => spec.names.includes(name));
}
function findCommandStringOption(argv, startIndex, spec) {
  let index = startIndex;
  let selected;
  while (index < argv.length) {
    const word = argv[index];
    if (!word.static) {
      return selected;
    }
    const text = word.text;
    const sign = text[0];
    if (text === "--" || text === "-" || spec.optionTerminatorWords?.includes(text) === true) {
      return selected !== void 0 && index + 1 < argv.length ? selected : void 0;
    }
    if (text.length < 2 || sign !== "-" && sign !== "+") {
      return selected;
    }
    if (spec.operandLongOptions?.includes(text) === true) {
      const operand = argv.at(index + 1);
      if (operand?.static !== true) {
        return void 0;
      }
      index += 2;
      continue;
    }
    if (spec.noOperandLongOptions?.includes(text) === true || text.startsWith("--") || text.startsWith("+-")) {
      index += 1;
      continue;
    }
    let nextIndex = index + 1;
    let optionsEnded = false;
    for (let i = 1; i < text.length; i += 1) {
      const letter = text[i];
      if (letter === "c") {
        if ((sign === "-" || spec.plusCSelectsCommand === true) && selected === void 0) {
          selected = index;
        }
      } else if (spec.operandOptions.includes(letter)) {
        if (spec.operandAttachment === "rest-of-cluster" && i < text.length - 1) {
          break;
        }
        const operand = argv.at(nextIndex);
        if (operand?.static !== true) {
          return void 0;
        }
        if (spec.optionalOperandOptions?.includes(letter) === true) {
          if (operand.text.startsWith("-") || operand.text.startsWith("+")) {
            continue;
          }
        }
        nextIndex += 1;
      } else if (spec.optionTerminatorLetters?.includes(letter) === true) {
        optionsEnded = true;
      }
    }
    if (optionsEnded) {
      return selected !== void 0 && nextIndex < argv.length ? selected : void 0;
    }
    index = nextIndex;
  }
  return void 0;
}
function isNonEmptyStringArray(value) {
  return Array.isArray(value) && value.length > 0 && Array.from(value).every((item) => typeof item === "string" && item.length > 0);
}
function validateWrapperSpec(spec, index) {
  const context = `transparentWrappers[${String(index)}]`;
  const entry = spec;
  if (typeof entry !== "object" || entry === null) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context} must be a non-null object`);
  }
  if (!isNonEmptyStringArray(spec.names)) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.names must be a non-empty array of non-empty strings`);
  }
  const stringArrayFields = [
    "noArgFlags",
    "argFlags",
    "unresolvableFlags",
    "stopsChainFlags"
  ];
  for (const field of stringArrayFields) {
    const value = spec[field];
    if (value !== void 0 && !(Array.isArray(value) && Array.from(value).every((item) => typeof item === "string"))) {
      throw new ShAnalyzeInvalidWrapperSpecError(`${context}.${field} must be an array of strings when present`);
    }
  }
  if ("skipAssignmentOperands" in spec) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.skipAssignmentOperands was removed; use assignmentOperands`);
  }
  if (spec.shellBuiltin !== void 0 && typeof spec.shellBuiltin !== "boolean") {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.shellBuiltin must be a boolean when present`);
  }
  if (spec.loneDashEndsOptions !== void 0 && typeof spec.loneDashEndsOptions !== "boolean") {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.loneDashEndsOptions must be a boolean when present`);
  }
  const assignmentOperands = spec.assignmentOperands;
  if (assignmentOperands !== void 0 && assignmentOperands !== "shell-identifier" && assignmentOperands !== "env" && assignmentOperands !== "sudo") {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.assignmentOperands must be shell-identifier, env, or sudo when present`);
  }
  if (spec.noArgFlagPattern !== void 0 && !(spec.noArgFlagPattern instanceof RegExp)) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.noArgFlagPattern must be a RegExp when present`);
  }
  if (spec.positionalOperandsBeforeCommand !== void 0 && !(typeof spec.positionalOperandsBeforeCommand === "number" && Number.isInteger(spec.positionalOperandsBeforeCommand) && spec.positionalOperandsBeforeCommand >= 0)) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.positionalOperandsBeforeCommand must be a non-negative integer when present`);
  }
}
function validateInterpreterSpec(spec, index) {
  const context = `embeddedCommandInterpreters[${String(index)}]`;
  const entry = spec;
  if (typeof entry !== "object" || entry === null) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context} must be a non-null object`);
  }
  if (!isNonEmptyStringArray(spec.names)) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.names must be a non-empty array of non-empty strings`);
  }
  if (spec.names.some((name) => name.includes("/"))) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.names must contain basenames without '/'`);
  }
  if (!Array.isArray(spec.operandOptions) || !Array.from(spec.operandOptions).every((item) => typeof item === "string" && item.length === 1)) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.operandOptions must be an array of single-character strings`);
  }
  if (spec.operandOptions.includes("c")) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.operandOptions must not contain the command selector 'c'`);
  }
  const attachment = spec.operandAttachment;
  if (attachment !== "separate-word" && attachment !== "rest-of-cluster") {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.operandAttachment must be separate-word or rest-of-cluster`);
  }
  const letterFields = [
    "optionalOperandOptions",
    "optionTerminatorLetters"
  ];
  for (const field of letterFields) {
    const value = spec[field];
    if (value !== void 0 && !(Array.isArray(value) && Array.from(value).every((item) => typeof item === "string" && item.length === 1))) {
      throw new ShAnalyzeInvalidWrapperSpecError(`${context}.${field} must be an array of single-character strings`);
    }
  }
  if (spec.optionalOperandOptions?.some((letter) => !spec.operandOptions.includes(letter)) === true) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.optionalOperandOptions must be a subset of operandOptions`);
  }
  if (spec.optionTerminatorLetters?.some((letter) => letter === "c" || spec.operandOptions.includes(letter)) === true) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.optionTerminatorLetters must contain only no-operand letters other than 'c'`);
  }
  if (spec.optionTerminatorWords !== void 0 && !(Array.isArray(spec.optionTerminatorWords) && Array.from(spec.optionTerminatorWords).every((item) => typeof item === "string" && item.length > 0))) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.optionTerminatorWords must be an array of non-empty strings`);
  }
  if (spec.optionTerminatorWords?.includes("-c") === true) {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.optionTerminatorWords must not contain the command selector '-c'`);
  }
  for (const field of ["operandLongOptions", "noOperandLongOptions"]) {
    const value = spec[field];
    if (value !== void 0 && !(Array.isArray(value) && Array.from(value).every((item) => typeof item === "string" && item.length > 0))) {
      throw new ShAnalyzeInvalidWrapperSpecError(`${context}.${field} must be an array of non-empty strings when present`);
    }
    if (value?.includes("-c") === true) {
      throw new ShAnalyzeInvalidWrapperSpecError(`${context}.${field} must not contain the command selector '-c'`);
    }
  }
  if (spec.plusCSelectsCommand !== void 0 && typeof spec.plusCSelectsCommand !== "boolean") {
    throw new ShAnalyzeInvalidWrapperSpecError(`${context}.plusCSelectsCommand must be a boolean when present`);
  }
}
function resolveArgv0(site, options) {
  if (site.argv.length === 0) {
    throw new TypeError("resolveArgv0 expects a CommandSite with at least one argv word");
  }
  const suppliedWrappers = options?.transparentWrappers;
  const wrappers = (
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- JavaScript null must reach container validation rather than select defaults.
    suppliedWrappers === void 0 ? DEFAULT_TRANSPARENT_WRAPPERS : suppliedWrappers
  );
  if (suppliedWrappers !== void 0) {
    const table = suppliedWrappers;
    if (!Array.isArray(table)) {
      throw new ShAnalyzeInvalidWrapperSpecError("transparentWrappers must be an array");
    }
    for (let index2 = 0; index2 < wrappers.length; index2++) {
      validateWrapperSpec(wrappers[index2], index2);
    }
  }
  const interpreters = options?.embeddedCommandInterpreters ?? DEFAULT_EMBEDDED_COMMAND_INTERPRETERS;
  if (options?.embeddedCommandInterpreters !== void 0) {
    const table = options.embeddedCommandInterpreters;
    if (!Array.isArray(table)) {
      throw new ShAnalyzeInvalidWrapperSpecError("embeddedCommandInterpreters must be an array");
    }
    for (const [index2, spec] of interpreters.entries()) {
      validateInterpreterSpec(spec, index2);
    }
  }
  const assignmentsSkipped = nodeArray(site.node.Assigns).length;
  const dialect = options?.dialect ?? site.dialect;
  let argv = site.argv;
  let indices;
  if (dialect !== void 0) {
    const args = site.node.Args ?? [];
    const wordFacts = commandWordFacts(args, {
      context: "command-argument",
      dialect
    });
    const observed = dialect === site.dialect ? site.argvFacts : void 0;
    const present = site.argv.flatMap((resolution, index2) => {
      const word = args[index2];
      const facts = observed?.[index2] ?? (word ? wordFacts(index2) : void 0);
      return facts?.fields.max === 0 ? [] : [{ index: index2, resolution: facts?.resolution ?? resolution }];
    });
    if (present.length === 0) {
      const effective2 = { static: false, reason: "unsupported" };
      return {
        chain: [effective2],
        chainIndices: [0],
        effective: effective2,
        assignmentsSkipped
      };
    }
    argv = present.map(({ resolution }) => resolution);
    indices = present.map(({ index: index2 }) => index2);
  }
  const originalIndex = (index2) => indices?.[index2] ?? index2;
  const chain = [];
  const chainIndices = [];
  let index = 0;
  while (index < argv.length) {
    const word = argv[index];
    chain.push(word);
    chainIndices.push(originalIndex(index));
    if (!word.static) {
      break;
    }
    const spec = findWrapperSpec(wrappers, word.text);
    if (spec === void 0) {
      const firstOption = argv.at(index + 1);
      if (firstOption?.static !== true || firstOption.text.length < 2 || !firstOption.text.startsWith("-") && !firstOption.text.startsWith("+")) {
        break;
      }
      const interpreter = findInterpreterSpec(interpreters, word.text);
      const optionIndex = interpreter === void 0 ? void 0 : findCommandStringOption(argv, index + 1, interpreter);
      if (optionIndex !== void 0) {
        chain.push({ static: false, reason: "embedded-command" });
        chainIndices.push(originalIndex(optionIndex));
      }
      break;
    }
    const result = advancePastWrapperOperands(site, argv, index + 1, spec, dialect, originalIndex);
    if (result.kind === "truncated") {
      break;
    }
    if (result.kind === "unresolvable") {
      chain.push({ static: false, reason: result.reason });
      chainIndices.push(originalIndex(result.index));
      break;
    }
    index = result.index;
  }
  const effective = chain[chain.length - 1];
  return { chain, chainIndices, effective, assignmentsSkipped };
}

// packages/toolfab/src/lib/runtime-word.ts
var import_picomatch = __toESM(require_picomatch2(), 1);
function _optionSpelling(word) {
  if (typeof word === "string") return word;
  const prefix = word?.fragments[0] ?? "";
  return /^(?:--[^=]+=|[+-][^+-])/.test(prefix) ? `${prefix}\uE000` : null;
}
var RUNTIME = "\0";
var PATHNAME_OPTIONS = {
  maxLength: 65536,
  windows: false,
  fastpaths: false,
  nonegate: true,
  noextglob: true,
  nobrace: true,
  noglobstar: true,
  regex: false,
  posix: true,
  literalBrackets: false
};
function literal2(value, origin) {
  return { Type: "Lit", Value: value, ValuePos: nodePos(origin), ValueEnd: nodeEnd(origin) };
}
function pathnameParts(word, parts) {
  const unquoted = parts.flatMap((part) => part.Type === "Lit" && typeof part.Value === "string" ? [part.Value] : []);
  let marker = "\uE000";
  while (unquoted.some((value) => value.includes(marker))) marker += "\uE000";
  const opaque = /* @__PURE__ */ new Map();
  const slotFor = (part) => {
    const slot = `${marker}${String(opaque.size)}${marker}`;
    opaque.set(slot, part);
    return slot;
  };
  const pattern = parts.map((part) => {
    if (part.Type !== "Lit" || typeof part.Value !== "string") return slotFor(part);
    return part.Value.replaceAll(/\\{2}/g, (pair) => slotFor(literal2(pair, part)));
  }).join("");
  const { tokens } = import_picomatch.default.parse(`_${pattern}_`, PATHNAME_OPTIONS);
  const projected = tokens.map(
    ({ type, value }) => type === "star" || type === "globstar" || type === "qmark" || type === "bracket" && value.startsWith("[") ? RUNTIME : value
  ).join("").slice(1, -1);
  const slots = new RegExp(`(${marker}[0-9]+${marker})`, "u");
  return projected.split(slots).map((text) => opaque.get(text) ?? literal2(text, word));
}
function mask(part) {
  if (part.Type === "Lit" || part.Type === "SglQuoted") return part;
  if (part.Type === "DblQuoted" && !part.Dollar) {
    return { ...part, Parts: part.Parts?.map((child) => child && mask(child)) ?? null };
  }
  return literal2(RUNTIME, part);
}
function _projectRuntimeWord(word, facts) {
  if (!word?.Parts || !facts?.features.some((feature) => feature !== "unsupported")) return null;
  const projected = { ...word };
  if (facts.features.includes("brace")) splitBraces(projected);
  const parts = projected.Parts?.filter((part) => part !== null) ?? [];
  if (parts.length !== projected.Parts?.length) return null;
  let segments;
  try {
    segments = facts.features.includes("glob") ? pathnameParts(projected, parts) : parts;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  projected.Parts = segments.map(mask);
  const options = { dialect: "bash", context: "command-argument", filenameGeneration: false, braceExpansion: false };
  const decoded = resolveWord(projected, options);
  let text;
  if (decoded.static) {
    text = decoded.text;
  } else if (decoded.reason === "tilde") {
    const edges = describeWord(projected, options);
    text = `${edges.knownPrefix}${RUNTIME}${edges.knownSuffix}`;
  } else {
    return null;
  }
  return text.includes(RUNTIME) ? { fragments: text.split(RUNTIME) } : null;
}

// packages/toolfab/src/lib/batch-launchers.ts
var XARGS_REQUIRED = /* @__PURE__ */ new Set([
  "-a",
  "-d",
  "-E",
  "-I",
  "-J",
  "-L",
  "-n",
  "-P",
  "-R",
  "-s",
  "-S",
  "--arg-file",
  "--delimiter",
  "--max-args",
  "--max-chars",
  "--max-procs",
  "--process-slot-var"
]);
var XARGS_OPTIONAL = /* @__PURE__ */ new Set(["-e", "-i", "-l", "--eof", "--replace", "--max-lines"]);
var XARGS_FLAGS = /* @__PURE__ */ new Set([
  "-0",
  "-o",
  "-p",
  "-r",
  "-t",
  "-x",
  "--null",
  "--open-tty",
  "--interactive",
  "--no-run-if-empty",
  "--verbose",
  "--exit",
  "--show-limits"
]);
function xargsInvocation(words) {
  let input;
  let start = 1;
  for (; start < words.length; start++) {
    const word = words[start];
    const spelling = _optionSpelling(word);
    if (spelling === "--") {
      start++;
      break;
    }
    if (!spelling?.startsWith("-") || spelling === "-") break;
    const long = spelling.startsWith("--");
    const equals = long ? spelling.indexOf("=") : -1;
    const options = long ? [equals === -1 ? spelling : spelling.slice(0, equals)] : Array.from(spelling.slice(1), (letter) => `-${letter}`);
    for (const [offset, option] of options.entries()) {
      const attached = long ? equals !== -1 : offset < options.length - 1;
      if (XARGS_FLAGS.has(option)) {
        if (long && attached) return [];
        continue;
      }
      const required = XARGS_REQUIRED.has(option);
      if (!required && !XARGS_OPTIONAL.has(option)) return [];
      const value = attached ? typeof word === "string" ? word.slice(long ? equals + 1 : offset + 2) : null : required ? words[++start] : option === "-i" || option === "--replace" ? "{}" : void 0;
      if (required && value === void 0) return [];
      if (option === "-I" || option === "-i" || option === "--replace" || option === "-J") {
        input = typeof value === "string" && value.length > 0 ? { marker: value, wholeWord: option === "-J" } : void 0;
      }
      if (input && !input.wholeWord && (option === "-L" || option === "-l" || option === "--max-lines" || (option === "-n" || option === "--max-args") && value !== "1")) input = void 0;
      break;
    }
  }
  if (words[start] == null) return [];
  const replacement = input && words.findIndex((word, index) => index > start && typeof word === "string" && (input.wholeWord ? word === input.marker : word.includes(input.marker)));
  return [{ start, end: replacement === void 0 || replacement < 0 ? words.length : replacement }];
}
var FIND_TEST_OPERANDS = /* @__PURE__ */ new Set([
  "-amin",
  "-anewer",
  "-atime",
  "-Bmin",
  "-Bnewer",
  "-Btime",
  "-cmin",
  "-cnewer",
  "-ctime",
  "-context",
  "-files0-from",
  "-flags",
  "-fls",
  "-fprint",
  "-fprint0",
  "-fstype",
  "-gid",
  "-group",
  "-ilname",
  "-iname",
  "-inum",
  "-ipath",
  "-iregex",
  "-iwholename",
  "-level",
  "-links",
  "-lname",
  "-maxdepth",
  "-mindepth",
  "-mmin",
  "-mtime",
  "-name",
  "-newer",
  "-path",
  "-perm",
  "-printf",
  "-regex",
  "-regextype",
  "-samefile",
  "-size",
  "-type",
  "-uid",
  "-used",
  "-user",
  "-wholename",
  "-xattrname",
  "-xtype"
]);
var FIND_STANDALONE_TERMS = /* @__PURE__ */ new Set([
  "!",
  "(",
  ")",
  ",",
  "-a",
  "-and",
  "-o",
  "-or",
  "-not",
  "-acl",
  "-daystart",
  "-delete",
  "-empty",
  "-executable",
  "-false",
  "-follow",
  "-ignore_readdir_race",
  "-ls",
  "-mount",
  "-noignore_readdir_race",
  "-nogroup",
  "-noleaf",
  "-nouser",
  "-nowarn",
  "-print",
  "-print0",
  "-prune",
  "-quit",
  "-readable",
  "-true",
  "-warn",
  "-writable",
  "-xattr",
  "-xdev"
]);
var FIND_EXEC_ACTIONS = /* @__PURE__ */ new Set(["-exec", "-execdir", "-ok", "-okdir"]);
var FIND_GLOBAL_FLAGS = /* @__PURE__ */ new Set(["-H", "-L", "-P", "-E", "-X", "-d", "-s", "-x", "--"]);
function findExpressionStart(words) {
  let index = 1;
  for (; index < words.length; index++) {
    const word = words[index];
    if (word === "-D" || word === "-f") {
      if (words[index + 1] == null || word === "-D" && words[index + 1] === "help") return words.length;
      index++;
    } else if (word === "-O" || typeof word === "string" && /^-O[0-3]$/.test(word)) {
      if (word === "-O") index++;
    } else if (!FIND_GLOBAL_FLAGS.has(typeof word === "string" ? word : "")) {
      break;
    }
    if (word === "--") {
      index++;
      break;
    }
  }
  return index;
}
function findInvocations(words) {
  const children = [];
  let inExpression = false;
  let groups = 0;
  for (let index = findExpressionStart(words); index < words.length; index++) {
    const word = words[index];
    if (!inExpression && !(typeof word === "string" && (word.startsWith("-") || word === "(" || word === "!"))) continue;
    inExpression = true;
    if (typeof word !== "string") return [];
    if (word === "(") groups++;
    if (word === ")" && --groups < 0) return [];
    if (FIND_STANDALONE_TERMS.has(word)) continue;
    if (word === "-depth") {
      const depth = words[index + 1];
      if (typeof depth === "string" && /^[+-]?\d+$/.test(depth)) index++;
      continue;
    }
    if (FIND_TEST_OPERANDS.has(word) || /^-newer[aBcm][aBcmt]$/.test(word)) {
      if (++index >= words.length) return [];
      continue;
    }
    if (word === "-fprintf") {
      index += 2;
      if (index >= words.length) return [];
      continue;
    }
    if (!FIND_EXEC_ACTIONS.has(word)) return [];
    const start = index + 1;
    const exec = word === "-exec" || word === "-execdir";
    let placeholder = -1;
    let repeated = false;
    for (index = start; index < words.length; index++) {
      const argument = words[index];
      if (argument === ";" || exec && argument === "+" && words[index - 1] === "{}") break;
      if (typeof argument === "string" && argument.includes("{}")) {
        repeated ||= placeholder !== -1;
        if (placeholder === -1) placeholder = index;
      }
    }
    if (index === start || index >= words.length) return [];
    if (words[index] === "+" && (placeholder !== index - 1 || repeated)) return [];
    const end2 = placeholder < 0 ? index : placeholder;
    if (exec && end2 > start) children.push({ start, end: end2, ...word === "-execdir" ? { usesMatchedDirectory: true } : {} });
  }
  return groups === 0 ? children : [];
}
function _batchInvocations(name, words) {
  if (name === "xargs" || name === "gxargs") return xargsInvocation(words);
  if (name === "find" || name === "gfind") return findInvocations(words);
  return [];
}

// packages/toolfab/src/lib/download-exemption.ts
import { basename as basename2 } from "node:path";
var CURL_BOOLEAN_OPTIONS = [
  "--alpn",
  "--append",
  "--basic",
  "--buffer",
  "--ca-native",
  "--cert-status",
  "--clobber",
  "--compressed",
  "--compressed-ssh",
  "--create-dirs",
  "--crlf",
  "--digest",
  "--disable",
  "--disable-eprt",
  "--disable-epsv",
  "--disallow-username-in-url",
  "--doh-cert-status",
  "--doh-insecure",
  "--eprt",
  "--epsv",
  "--fail",
  "--fail-early",
  "--fail-with-body",
  "--false-start",
  "--form-escape",
  "--ftp-create-dirs",
  "--ftp-pasv",
  "--ftp-pret",
  "--ftp-skip-pasv-ip",
  "--ftp-ssl",
  "--ftp-ssl-ccc",
  "--ftp-ssl-control",
  "--ftp-ssl-reqd",
  "--get",
  "--globoff",
  "--haproxy-protocol",
  "--head",
  "--http0.9",
  "--ignore-content-length",
  "--include",
  "--insecure",
  "--junk-session-cookies",
  "--keepalive",
  "--list-only",
  "--location",
  "--location-trusted",
  "--mail-rcpt-allowfails",
  "--manual",
  "--metalink",
  "--mptcp",
  "--negotiate",
  "--netrc",
  "--netrc-optional",
  "--npn",
  "--ntlm",
  "--ntlm-wb",
  "--parallel",
  "--parallel-immediate",
  "--path-as-is",
  "--post301",
  "--post302",
  "--post303",
  "--progress-bar",
  "--progress-meter",
  "--proxy-anyauth",
  "--proxy-basic",
  "--proxy-ca-native",
  "--proxy-digest",
  "--proxy-http2",
  "--proxy-insecure",
  "--proxy-negotiate",
  "--proxy-ntlm",
  "--proxy-ssl-allow-beast",
  "--proxy-ssl-auto-client-cert",
  "--proxytunnel",
  "--raw",
  "--remote-header-name",
  "--remote-name",
  "--remote-name-all",
  "--remote-time",
  "--remove-on-error",
  "--retry-all-errors",
  "--retry-connrefused",
  "--sasl-ir",
  "--sessionid",
  "--show-error",
  "--show-headers",
  "--silent",
  "--skip-existing",
  "--socks5-basic",
  "--socks5-gssapi",
  "--socks5-gssapi-nec",
  "--ssl",
  "--ssl-allow-beast",
  "--ssl-auto-client-cert",
  "--ssl-no-revoke",
  "--ssl-reqd",
  "--ssl-revoke-best-effort",
  "--styled-output",
  "--suppress-connect-headers",
  "--tcp-fastopen",
  "--tcp-nodelay",
  "--tftp-no-options",
  "--tls-earlydata",
  "--tr-encoding",
  "--trace-ids",
  "--trace-time",
  "--use-ascii",
  "--verbose",
  "--version",
  "--wdebug",
  "--xattr"
];
var WGET_BOOLEAN_OPTIONS = [
  "--adjust-extension",
  "--ask-password",
  "--auth-no-challenge",
  "--background",
  "--backup-converted",
  "--cache",
  "--check-certificate",
  "--continue",
  "--convert-file-only",
  "--convert-links",
  "--content-disposition",
  "--content-on-error",
  "--cookies",
  "--debug",
  "--delete-after",
  "--directories",
  "--dns-cache",
  "--follow-ftp",
  "--force-directories",
  "--force-html",
  "--ftp-stmlf",
  "--ftps-clear-data-connection",
  "--ftps-fallback-to-ftp",
  "--ftps-implicit",
  "--ftps-resume-ssl",
  "--glob",
  "--host-directories",
  "--hsts",
  "--html-extension",
  "--htmlify",
  "--http-keep-alive",
  "--https-only",
  "--ignore-case",
  "--ignore-length",
  "--if-modified-since",
  "--inet4-only",
  "--inet6-only",
  "--iri",
  "--keep-badhash",
  "--keep-session-cookies",
  "--mirror",
  "--netrc",
  "--page-requisites",
  "--passive-ftp",
  "--preserve-permissions",
  "--protocol-directories",
  "--proxy",
  "--quiet",
  "--random-wait",
  "--recursive",
  "--relative",
  "--remove-listing",
  "--retr-symlinks",
  "--retry-connrefused",
  "--retry-on-host-error",
  "--save-headers",
  "--server-response",
  "--show-progress",
  "--span-hosts",
  "--spider",
  "--strict-comments",
  "--timestamping",
  "--trust-server-names",
  "--unlink",
  "--use-server-timestamps",
  "--verbose",
  "--warc-cdx",
  "--warc-compression",
  "--warc-digests",
  "--warc-keep-log",
  "--wdebug",
  "--xattr"
];
var DOWNLOAD_OPTIONS = {
  curl: {
    // curl 8.14.1 `--help all` supplies the long names and their short aliases.
    // --url introduces a URL operand. --config and --metalink can introduce
    // transfers outside the explicit URL list, and --help ends transfer parsing.
    values: /* @__PURE__ */ new Set([
      "--abstract-unix-socket",
      "--alt-svc",
      "--aws-sigv4",
      "--cacert",
      "--capath",
      "--cert",
      "--cert-type",
      "--ciphers",
      "--connect-timeout",
      "--connect-to",
      "--continue-at",
      "--cookie",
      "--cookie-jar",
      "--create-file-mode",
      "--crlfile",
      "--curves",
      "--data",
      "--data-ascii",
      "--data-binary",
      "--data-raw",
      "--data-urlencode",
      "--delegation",
      "--dns-interface",
      "--dns-ipv4-addr",
      "--dns-ipv6-addr",
      "--dns-servers",
      "--doh-url",
      "--dump-header",
      "--ech",
      "--egd-file",
      "--engine",
      "--etag-compare",
      "--etag-save",
      "--expect100-timeout",
      "--form",
      "--form-string",
      "--ftp-account",
      "--ftp-alternative-to-user",
      "--ftp-method",
      "--ftp-port",
      "--ftp-ssl-ccc-mode",
      "--happy-eyeballs-timeout-ms",
      "--haproxy-clientip",
      "--header",
      "--hostpubmd5",
      "--hostpubsha256",
      "--hsts",
      "--interface",
      "--ip-tos",
      "--ipfs-gateway",
      "--json",
      "--keepalive-cnt",
      "--keepalive-time",
      "--key",
      "--key-type",
      "--krb",
      "--libcurl",
      "--limit-rate",
      "--local-port",
      "--login-options",
      "--mail-auth",
      "--mail-from",
      "--mail-rcpt",
      "--max-filesize",
      "--max-redirs",
      "--max-time",
      "--netrc-file",
      "--noproxy",
      "--oauth2-bearer",
      "--output",
      "--output-dir",
      "--parallel-max",
      "--pass",
      "--pinnedpubkey",
      "--preproxy",
      "--proto",
      "--proto-default",
      "--proto-redir",
      "--proxy",
      "--proxy-cacert",
      "--proxy-capath",
      "--proxy-cert",
      "--proxy-cert-type",
      "--proxy-ciphers",
      "--proxy-crlfile",
      "--proxy-header",
      "--proxy-key",
      "--proxy-key-type",
      "--proxy-pass",
      "--proxy-pinnedpubkey",
      "--proxy-service-name",
      "--proxy-tls13-ciphers",
      "--proxy-tlsauthtype",
      "--proxy-tlspassword",
      "--proxy-tlsuser",
      "--proxy-user",
      "--proxy1.0",
      "--pubkey",
      "--quote",
      "--random-file",
      "--range",
      "--rate",
      "--referer",
      "--request",
      "--request-target",
      "--resolve",
      "--retry",
      "--retry-delay",
      "--retry-max-time",
      "--sasl-authzid",
      "--service-name",
      "--sigalgs",
      "--socks4",
      "--socks4a",
      "--socks5",
      "--socks5-gssapi-service",
      "--socks5-hostname",
      "--speed-limit",
      "--speed-time",
      "--ssl-sessions",
      "--stderr",
      "--telnet-option",
      "--tftp-blksize",
      "--time-cond",
      "--tls-max",
      "--tls13-ciphers",
      "--tlsauthtype",
      "--tlspassword",
      "--tlsuser",
      "--trace",
      "--trace-ascii",
      "--trace-config",
      "--unix-socket",
      "--upload-file",
      "--upload-flags",
      "--url-query",
      "--user",
      "--user-agent",
      "--variable",
      "--vlan-priority",
      "--write-out",
      "-E",
      "-C",
      "-b",
      "-c",
      "-d",
      "-D",
      "-F",
      "-P",
      "-H",
      "-m",
      "-o",
      "-x",
      "-U",
      "-Q",
      "-r",
      "-e",
      "-X",
      "-Y",
      "-y",
      "-t",
      "-z",
      "-T",
      "-u",
      "-A",
      "-w"
    ]),
    flags: /* @__PURE__ */ new Set([
      ...CURL_BOOLEAN_OPTIONS.filter((flag) => flag !== "--metalink"),
      ...CURL_BOOLEAN_OPTIONS.map((flag) => `--no-${flag.slice(2)}`),
      "--anyauth",
      "--dump-ca-embed",
      "--http1.0",
      "--http1.1",
      "--http2",
      "--http2-prior-knowledge",
      "--http3",
      "--http3-only",
      "--ipv4",
      "--ipv6",
      "--next",
      "--proxy-tlsv1",
      "--sslv2",
      "--sslv3",
      "--tlsv1",
      "--tlsv1.0",
      "--tlsv1.1",
      "--tlsv1.2",
      "--tlsv1.3",
      "-a",
      "-q",
      "-f",
      "-G",
      "-g",
      "-I",
      "-0",
      "-k",
      "-4",
      "-6",
      "-j",
      "-l",
      "-L",
      "-M",
      "-n",
      "-:",
      "-N",
      "-Z",
      "-#",
      "-p",
      "-J",
      "-O",
      "-R",
      "-S",
      "-i",
      "-s",
      "-2",
      "-3",
      "-1",
      "-B",
      "-v",
      "-V"
    ])
  },
  wget: {
    // Explicit config, command-file and URL-list inputs can add transfers
    // that are invisible in argv. They remain outside the exemption.
    values: /* @__PURE__ */ new Set([
      "--accept",
      "--accept-regex",
      "--append-output",
      "--backups",
      "--base",
      "--bind-address",
      "--bind-dns-address",
      "--body-data",
      "--body-file",
      "--ca-certificate",
      "--ca-directory",
      "--certificate",
      "--certificate-type",
      "--ciphers",
      "--compression",
      "--connect-timeout",
      "--crl-file",
      "--cut-dirs",
      "--default-page",
      "--directory-prefix",
      "--dns-servers",
      "--dns-timeout",
      "--domains",
      "--dot-style",
      "--egd-file",
      "--exclude-directories",
      "--exclude-domains",
      "--follow-tags",
      "--ftp-password",
      "--ftp-user",
      "--header",
      "--hsts-file",
      "--http-passwd",
      "--http-password",
      "--http-user",
      "--ignore-tags",
      "--include-directories",
      "--level",
      "--limit-rate",
      "--load-cookies",
      "--local-encoding",
      "--max-redirect",
      "--metalink-index",
      "--method",
      "--no",
      "--output-document",
      "--output-file",
      "--password",
      "--pinnedpubkey",
      "--post-data",
      "--post-file",
      "--prefer-family",
      "--preferred-location",
      "--private-key",
      "--private-key-type",
      "--progress",
      "--proxy-passwd",
      "--proxy-password",
      "--proxy-user",
      "--quota",
      "--random-file",
      "--read-timeout",
      "--referer",
      "--regex-type",
      "--reject",
      "--reject-regex",
      "--rejected-log",
      "--remote-encoding",
      "--report-speed",
      "--restrict-file-names",
      "--retry-on-http-error",
      "--save-cookies",
      "--secure-protocol",
      "--start-pos",
      "--timeout",
      "--tries",
      "--use-askpass",
      "--user",
      "--user-agent",
      "--wait",
      "--waitretry",
      "--warc-dedup",
      "--warc-file",
      "--warc-header",
      "--warc-max-size",
      "--warc-tempdir",
      "-A",
      "-a",
      "-B",
      "-D",
      "-I",
      "-l",
      "-n",
      "-O",
      "-o",
      "-P",
      "-Q",
      "-R",
      "-T",
      "-t",
      "-U",
      "-w",
      "-X",
      "-Y"
    ]),
    flags: /* @__PURE__ */ new Set([
      ...WGET_BOOLEAN_OPTIONS,
      ...WGET_BOOLEAN_OPTIONS.map((flag) => `--no-${flag.slice(2)}`),
      "--clobber",
      "--dont-remove-listing",
      "--no-clobber",
      "--no-config",
      "--no-parent",
      "--parent",
      "-4",
      "-6",
      "-b",
      "-c",
      "-d",
      "-E",
      "-F",
      "-H",
      "-k",
      "-K",
      "-L",
      "-m",
      "-N",
      "-p",
      "-q",
      "-r",
      "-S",
      "-v",
      "-x"
    ]),
    optionalAttached: /* @__PURE__ */ new Set([...WGET_BOOLEAN_OPTIONS, "--clobber", "--parent"])
  }
};
var LOOPBACK_URL_PREFIX = /^(?:[a-z][\da-z+.-]*:\/\/)?(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])[:/?#]/i;
var URL_SCHEME = /^[a-z][\da-z+.-]*:\/\//i;
function isLoopbackUrl(word) {
  if (!word) return false;
  if (typeof word !== "string" && !LOOPBACK_URL_PREFIX.test(word.fragments[0] ?? "")) return false;
  const text = typeof word === "string" ? word : word.fragments.join("1");
  const scheme = URL_SCHEME.exec(text)?.[0] ?? "";
  const schemeless = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?:[:/?#]|$)/i.test(text);
  if (!scheme && !schemeless) return false;
  const authority = text.slice(scheme.length).split(/[/?#]/, 1)[0];
  if (!authority || /[\s{}\\]/.test(authority)) return false;
  const url = URL.parse(`${scheme || "http://"}${authority}`);
  return url?.hostname === "localhost" || url?.hostname === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(url?.hostname ?? "");
}
function attachedUrl(word) {
  const offset = "--url=".length;
  if (typeof word === "string") return word.slice(offset);
  const [prefix = "", ...fragments] = word.fragments;
  return { fragments: [prefix.slice(offset), ...fragments] };
}
function optionOperands(word, { values, flags, optionalAttached }) {
  if (flags.has(word)) return 0;
  if (values.has(word)) return 1;
  if (word.startsWith("--")) {
    const equals = word.indexOf("=");
    if (equals === -1) return void 0;
    const name = word.slice(0, equals);
    return values.has(name) || optionalAttached?.has(name) ? 0 : void 0;
  }
  for (let index = 1; index < word.length; index++) {
    const flag = `-${word.charAt(index)}`;
    if (values.has(flag)) return index === word.length - 1 ? 1 : 0;
    if (!flags.has(flag)) return void 0;
  }
  return word.length > 1 ? 0 : void 0;
}
function _hasInheritedDownloadExemption(argv) {
  const [executable, ...args] = argv;
  if (typeof executable !== "string" || !executable) return false;
  const command = basename2(executable);
  if (command !== "curl" && command !== "wget") return false;
  let optionsEnded = false;
  let hasUrl = false;
  for (let index = 0; index < args.length; index++) {
    const word = args[index];
    if (word == null) return false;
    const option = optionsEnded ? null : _optionSpelling(word);
    if (!optionsEnded && word === "--") {
      optionsEnded = true;
      continue;
    }
    if (command === "curl" && (option === "--url" || option?.startsWith("--url="))) {
      if (!isLoopbackUrl(option === "--url" ? args[++index] : attachedUrl(word))) return false;
    } else if (option?.startsWith("-")) {
      const operands = optionOperands(option, DOWNLOAD_OPTIONS[command]);
      if (operands === void 0 || index + operands >= args.length) return false;
      index += operands;
      continue;
    } else if (!isLoopbackUrl(word)) {
      return false;
    }
    hasUrl = true;
  }
  return hasUrl;
}

// packages/toolfab/src/lib/node-script-options.ts
var _NODE_NON_SCRIPT_MODE = /^(?:-[ep]|-[chv]$|--(?:eval|print|run|check|help|version|v8-options|completion-bash|prof-process|build-sea|experimental-sea-config)(?:=|$))/;
var _NODE_SCRIPT_OPTION_OPERANDS = /* @__PURE__ */ new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--env-file",
  "-C",
  "--conditions",
  "--allow-fs-read",
  "--allow-fs-write",
  "--bench-isolation",
  "--bench-name-pattern",
  "--bench-reporter",
  "--bench-reporter-destination",
  "--bench-samples",
  "--bench-warmup",
  "--build-snapshot-config",
  "--cpu-prof-dir",
  "--cpu-prof-interval",
  "--cpu-prof-name",
  "--debug-port",
  "--inspect-port",
  "--inspect-publish-uid",
  "--diagnostic-dir",
  "--disable-proto",
  "--disable-warning",
  "--dns-result-order",
  "--env-file-if-exists",
  "--experimental-config-file",
  "--experimental-default-type",
  "--experimental-loader",
  "--experimental-package-map",
  "--experimental-test-isolation",
  "--experimental-test-tag-filter",
  "--heap-prof-dir",
  "--heap-prof-interval",
  "--heap-prof-name",
  "--heapsnapshot-near-heap-limit",
  "--heapsnapshot-signal",
  "--icu-data-dir",
  "--input-type",
  "--localstorage-file",
  "--max-http-header-size",
  "--max-old-space-size",
  "--max-old-space-size-percentage",
  "--max-semi-space-size",
  "--network-family-autoselection-attempt-timeout",
  "--openssl-config",
  "--process-timeout",
  "--redirect-warnings",
  "--report-dir",
  "--report-directory",
  "--report-filename",
  "--report-signal",
  "--secure-heap",
  "--secure-heap-min",
  "--snapshot-blob",
  "--stack-trace-limit",
  "--test-concurrency",
  "--test-coverage-branches",
  "--test-coverage-exclude",
  "--test-coverage-functions",
  "--test-coverage-include",
  "--test-coverage-lines",
  "--test-global-setup",
  "--test-isolation",
  "--test-name-pattern",
  "--test-random-seed",
  "--test-reporter",
  "--test-reporter-destination",
  "--test-rerun-failures",
  "--test-shard",
  "--test-skip-pattern",
  "--test-timeout",
  "--title",
  "--tls-cipher-list",
  "--tls-keylog",
  "--trace-event-categories",
  "--trace-event-file-pattern",
  "--trace-require-module",
  "--unhandled-rejections",
  "--use-largepages",
  "--v8-pool-size",
  "--vfs-load",
  "--watch-kill-signal",
  "--watch-path"
]);

// packages/toolfab/src/lib/package-runners.ts
var HELP = ["-h", "--help"];
var PNPM_INFO = [...HELP, "-v", "--version"];
var PNPM = {
  required: [
    "-C",
    "--dir",
    "--store-dir",
    "--state-dir",
    "--env-file",
    "--npmrc-auth-file",
    "--userconfig",
    "--workspace-packages",
    "--registry",
    "--http-proxy",
    "--https-proxy",
    "--no-proxy",
    "--reporter",
    "--loglevel",
    "-F",
    "--filter",
    "--filter-prod",
    "--workspace-concurrency",
    "--test-pattern",
    "--changed-files-ignore-pattern"
  ],
  flags: [
    "-r",
    "--recursive",
    "-w",
    "--workspace-root",
    "-c",
    "--shell-mode",
    "-y",
    "--yes",
    "-s",
    "--silent",
    "--color",
    "--no-color",
    "--ignore-workspace",
    "--no-progress",
    "--stream",
    "--aggregate-output",
    "--use-stderr",
    "--fail-if-no-match",
    "--no-fail-if-no-match",
    "--include-workspace-root",
    "--no-include-workspace-root",
    "--sort",
    "--no-sort",
    "--reverse",
    "--parallel"
  ],
  attached: /^--(?:color|config\.[^=]+)=/,
  stops: PNPM_INFO,
  shortClusters: true
};
var PNPM_DLX = {
  ...PNPM,
  required: [...PNPM.required ?? [], "--package", "--allow-build", "--cpu", "--os", "--libc"]
};
var YARN_EXEC = { stops: HELP };
var YARN_DLX = {
  required: ["-p", "--package"],
  flags: ["-q", "--quiet", "--no-quiet"],
  attached: /^--quiet=(?:true|false)$/,
  stops: HELP
};
var BUN_X = {
  required: [
    "-p",
    "--package",
    "--cwd",
    "--env-file",
    "--minimum-release-age",
    "--min-release-age",
    "--registry",
    "--reg",
    "--config.registry",
    "--ca",
    "--cafile"
  ],
  flags: [
    "-b",
    "--bun",
    "--no-install",
    "--no",
    "--no-yes",
    "--yes",
    "--yes=false",
    "-n",
    "--offline",
    "--use-system-ca",
    "--use-openssl-ca",
    "--use-bundled-ca",
    "--trust",
    "--ignore-scripts",
    "--ignore-scripts=true",
    "--ignore-scripts=false",
    "--verbose",
    "--silent",
    "-v",
    "--version",
    "--revision"
  ],
  stops: HELP,
  skipSeparators: true
};
var NPM_VALUES = /* @__PURE__ */ new Set([
  "_auth",
  "access",
  "allow-directory",
  "allow-file",
  "allow-git",
  "allow-remote",
  "allow-scripts",
  "also",
  "audit-level",
  "auth-type",
  "before",
  "ca",
  "cache",
  "cache-max",
  "cache-min",
  "cafile",
  "call",
  "cert",
  "cidr",
  "cpu",
  "depth",
  "diff",
  "diff-dst-prefix",
  "diff-src-prefix",
  "diff-unified",
  "editor",
  "expect-result-count",
  "expires",
  "fetch-retries",
  "fetch-retry-factor",
  "fetch-retry-maxtimeout",
  "fetch-retry-mintimeout",
  "fetch-timeout",
  "git",
  "globalconfig",
  "heading",
  "https-proxy",
  "include",
  "init-author-email",
  "init-author-name",
  "init-author-url",
  "init-license",
  "init-module",
  "init-type",
  "init-version",
  "init.author.email",
  "init.author.name",
  "init.author.url",
  "init.license",
  "init.module",
  "init.version",
  "install-strategy",
  "key",
  "libc",
  "local-address",
  "location",
  "lockfile-version",
  "loglevel",
  "logs-dir",
  "logs-max",
  "maxsockets",
  "message",
  "min-release-age",
  "min-release-age-exclude",
  "name",
  "node-gyp",
  "node-options",
  "noproxy",
  "omit",
  "only",
  "orgs",
  "orgs-permission",
  "os",
  "otp",
  "pack-destination",
  "package",
  "packages",
  "packages-and-scopes-permission",
  "password",
  "prefix",
  "preid",
  "provenance-file",
  "proxy",
  "registry",
  "replace-registry-host",
  "save-prefix",
  "sbom-format",
  "sbom-type",
  "scope",
  "scopes",
  "script-shell",
  "searchexclude",
  "searchlimit",
  "searchopts",
  "searchstaleness",
  "shell",
  "tag",
  "tag-version-prefix",
  "token-description",
  "umask",
  "user-agent",
  "userconfig",
  "viewer",
  "which",
  "workspace"
]);
var NPM_BOOLEANS = /* @__PURE__ */ new Set([
  "all",
  "allow-same-version",
  "allow-scripts-pending",
  "allow-scripts-pin",
  "audit",
  "bin-links",
  "browser",
  "bypass-2fa",
  "color",
  "commit-hooks",
  "dangerously-allow-all-scripts",
  "description",
  "dev",
  "diff-ignore-all-space",
  "diff-name-only",
  "diff-no-prefix",
  "diff-text",
  "dry-run",
  "engine-strict",
  "expect-results",
  "force",
  "foreground-scripts",
  "format-package-lock",
  "fund",
  "git-tag-version",
  "global",
  "global-style",
  "if-present",
  "ignore-scripts",
  "include-attestations",
  "include-staged",
  "include-workspace-root",
  "init-private",
  "install-links",
  "json",
  "legacy-bundling",
  "legacy-peer-deps",
  "link",
  "long",
  "offline",
  "omit-lockfile-registry-resolved",
  "optional",
  "package-lock",
  "package-lock-only",
  "packages-all",
  "parseable",
  "prefer-dedupe",
  "prefer-offline",
  "prefer-online",
  "production",
  "progress",
  "provenance",
  "read-only",
  "rebuild-bundle",
  "save",
  "save-bundle",
  "save-dev",
  "save-exact",
  "save-optional",
  "save-peer",
  "save-prod",
  "shrinkwrap",
  "sign-git-commit",
  "sign-git-tag",
  "strict-allow-scripts",
  "strict-peer-deps",
  "strict-ssl",
  "timing",
  "unicode",
  "update-notifier",
  "usage",
  "version",
  "versions",
  "workspaces",
  "workspaces-update",
  "yes"
]);
var NPM_ALIASES = /* @__PURE__ */ new Map([
  ["enjoy-by", ["before"]],
  ["d", ["loglevel", "info"]],
  ["dd", ["loglevel", "verbose"]],
  ["ddd", ["loglevel", "silly"]],
  ["quiet", ["loglevel", "warn"]],
  ["q", ["loglevel", "warn"]],
  ["s", ["loglevel", "silent"]],
  ["silent", ["loglevel", "silent"]],
  ["verbose", ["loglevel", "verbose"]],
  ["desc", ["description"]],
  ["help", ["usage"]],
  ["local", ["no-global"]],
  ["n", ["no-yes"]],
  ["no", ["no-yes"]],
  ["porcelain", ["parseable"]],
  ["readonly", ["read-only"]],
  ["reg", ["registry"]],
  ["iwr", ["include-workspace-root"]],
  ["ws", ["workspaces"]],
  ["a", ["all"]],
  ["c", ["call"]],
  ["f", ["force"]],
  ["g", ["global"]],
  ["L", ["location"]],
  ["l", ["long"]],
  ["m", ["message"]],
  ["p", ["parseable"]],
  ["C", ["prefix"]],
  ["S", ["save"]],
  ["B", ["save-bundle"]],
  ["D", ["save-dev"]],
  ["E", ["save-exact"]],
  ["O", ["save-optional"]],
  ["P", ["save-prod"]],
  ["?", ["usage"]],
  ["H", ["usage"]],
  ["h", ["usage"]],
  ["v", ["version"]],
  ["w", ["workspace"]],
  ["y", ["yes"]]
]);
var NPM_NAMES = [...NPM_VALUES, ...NPM_BOOLEANS];
var NPM_INFO = /* @__PURE__ */ new Set(["usage", "version", "versions"]);
var PACKAGE_OPTION = /* @__PURE__ */ new Set(["--package", "-p"]);
function runnerOption(word) {
  if (typeof word === "string") return word.startsWith("-") && word !== "-" ? word : null;
  const prefix = word?.fragments[0] ?? "";
  return prefix.startsWith("-") ? _optionSpelling(word) ?? prefix : null;
}
function shortOptions(word, grammar) {
  if (!grammar.shortClusters || !/^-[^-][^=]+$/.test(word)) return [word];
  const options = [];
  for (let index = 1; index < word.length; index++) {
    const key = `-${word[index] ?? ""}`;
    if (grammar.required?.includes(key)) {
      const attached = word.slice(index + 1);
      options.push(attached ? `${key}=${attached}` : key);
      break;
    }
    options.push(key);
  }
  return options;
}
function prefixOperands(words, start, grammar) {
  let explicitPackage = false;
  for (let index = start; index < words.length; index++) {
    const word = words[index];
    if (word == null || word === "") return null;
    const option = runnerOption(word);
    if (option === null) return { first: index, explicitPackage };
    if (option === "--") {
      if (grammar.skipSeparators) continue;
      return { first: index + 1, explicitPackage };
    }
    let following = 0;
    for (const token of shortOptions(option, grammar)) {
      const [name = ""] = token.split("=", 1);
      if (grammar.stops.includes(name)) return null;
      if (grammar.attached?.test(token) || grammar.flags?.includes(token)) {
        if (grammar.skipSeparators && token === "--yes" && words[index + 1] === "false") following = 1;
        continue;
      }
      if (!grammar.required?.includes(name)) return null;
      explicitPackage ||= PACKAGE_OPTION.has(name);
      if (token === name) following = 1;
    }
    index += following;
    if (words[index] == null) return null;
  }
  return null;
}
function registryBin(word) {
  if (typeof word === "string") {
    return /^(?:@[a-z\d._-]+\/)?([a-z\d][a-z\d._-]*)(?:@[^\r\n]+)?$/i.exec(word)?.[1];
  }
  return /^(?:@[a-z\d._-]+\/)?([a-z\d][a-z\d._-]*)@/i.exec(word?.fragments[0] ?? "")?.[1];
}
function project(words, indices, packageSpec) {
  const first = indices[0];
  if (first === void 0 || words[first] == null || words[first] === "") return null;
  const packageBin = packageSpec ? registryBin(words[first]) : void 0;
  return packageBin === void 0 || packageBin === words[first] ? { indices } : { indices, packageBin };
}
function projectTail(words, start, grammar, mode) {
  const operands = prefixOperands(words, start, grammar);
  if (!operands) return null;
  const indices = words.slice(operands.first).map((_word, index) => operands.first + index);
  return project(words, indices, mode === "descriptor" || mode === "package" && !operands.explicitPackage);
}
function projectPnpm(words) {
  const outer = prefixOperands(words, 1, PNPM);
  if (!outer) return null;
  switch (words[outer.first]) {
    case "exec":
      return projectTail(words, outer.first + 1, PNPM, "command");
    case "dlx":
      return projectTail(words, outer.first + 1, PNPM_DLX, "package");
    default:
      return null;
  }
}
function projectYarn(words) {
  const option = runnerOption(words[1]);
  const subcommand = option === "--cwd" ? 3 : option?.startsWith("--cwd=") ? 2 : 1;
  switch (words[subcommand]) {
    case "exec":
      return projectTail(words, subcommand + 1, YARN_EXEC, "command");
    case "dlx":
      return projectTail(words, subcommand + 1, YARN_DLX, "descriptor");
    default:
      return null;
  }
}
function projectBun(words) {
  const selector = words[1] === "--" ? 2 : 1;
  return words[selector] === "x" ? projectTail(words, selector + 1, BUN_X, "package") : null;
}
function npmOptionNames(name, npx) {
  if (npx && name === "p") return [["package"]];
  if (npx && name === "shell") return [["script-shell"]];
  if (npx && name === "no-install") return [["yes", "false"]];
  const alias = NPM_ALIASES.get(name);
  if (alias) return [alias];
  if (NPM_VALUES.has(name) || NPM_BOOLEANS.has(name) || name.startsWith("no-")) return [[name]];
  const shorts = Array.from(name, (letter) => NPM_ALIASES.get(letter));
  if (shorts.length > 1 && shorts.every((part) => part !== void 0)) return shorts;
  const matches = NPM_NAMES.filter((option) => option.startsWith(name));
  return [[matches.length === 1 ? matches[0] ?? name : name]];
}
function npmOperands(words, npx) {
  const indices = [];
  const controls = /* @__PURE__ */ new Map();
  let explicitPackage = false;
  for (let index = 1; index < words.length; index++) {
    const word = words[index];
    const option = runnerOption(word);
    if (option !== null && /^--+$/.test(option)) {
      for (let tail = index + 1; tail < words.length; tail++) indices.push(tail);
      break;
    }
    if (option === null) {
      indices.push(index);
      if (!npx) continue;
      for (let tail = index + 1; tail < words.length; tail++) indices.push(tail);
      break;
    }
    const spelling = option.replace(/^-+/, "");
    const equals = spelling.indexOf("=");
    const key = equals === -1 ? spelling : spelling.slice(0, equals);
    const attached = equals === -1 ? void 0 : spelling.slice(equals + 1);
    const names = npmOptionNames(key, npx);
    for (const [position2, [fullName = "", preset]] of names.entries()) {
      let name = fullName;
      let negated = false;
      while (name.startsWith("no-")) {
        negated = !negated;
        name = name.slice(3);
      }
      let value = preset ?? (position2 === names.length - 1 ? attached : void 0);
      const next = words[index + 1];
      if (NPM_VALUES.has(name) && !negated) {
        if (value === void 0 && next != null && next !== "--") value = words[++index];
        if (name === "call") controls.set(name, value !== "");
        if (name === "package" && value !== "") explicitPackage = true;
      } else {
        if (value === void 0 && (next === "true" || next === "false" || name === "color" && next === "always" || name === "browser" && next != null && runnerOption(next) === null)) value = words[++index];
        if (NPM_INFO.has(name)) controls.set(name, negated ? value === "false" : value !== "false");
      }
    }
  }
  if ([...controls.values()].some(Boolean)) return null;
  return { explicitPackage, indices };
}
function projectNpm(words, npx) {
  const operands = npmOperands(words, npx);
  if (!operands) return null;
  if (npx) return project(words, operands.indices, !operands.explicitPackage);
  const selector = words[operands.indices[0] ?? -1];
  if (selector !== "exec" && selector !== "x") return null;
  return project(words, operands.indices.slice(1), !operands.explicitPackage);
}
var _PACKAGE_RUNNERS = [
  { names: ["pnpm"], project: projectPnpm },
  { names: ["npm"], project: (words) => projectNpm(words, false) },
  { names: ["npx"], project: (words) => projectNpm(words, true) },
  { names: ["yarn"], project: projectYarn },
  { names: ["bun"], project: projectBun },
  { names: ["bunx"], project: (words) => projectTail(words, 1, BUN_X, "package") }
];

// packages/toolfab/src/lib/run-rule.ts
var _TOOL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
function _runRuleFor(name) {
  return `Bash(toolfab run ${name}:*)`;
}
function recordedApprovalName(tool) {
  if (typeof tool.approvedName === "string" && _TOOL_NAME.test(tool.approvedName)) return tool.approvedName;
  if (typeof tool.permissionRule === "string") {
    const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (name && _TOOL_NAME.test(name) && _runRuleFor(name) === tool.permissionRule) return name;
  }
  return null;
}
function _registeredToolName(tool) {
  return tool.status === "approved" ? recordedApprovalName(tool) ?? tool.name : tool.name;
}

// packages/toolfab/src/lib/replaces.ts
var HOMEBREW_GNU_WRAPPERS = /* @__PURE__ */ new Set(["env", "nice", "nohup", "timeout"]);
var GNU_INFORMATION_FLAGS = ["--help", "--version"];
var ENV_SIGNAL_FLAGS = ["--block-signal", "--default-signal", "--ignore-signal"];
var BSD_TIME_FLAGS = ["-h", "-l"];
var SUDO_WRAPPER = {
  names: ["sudo"],
  assignmentOperands: "sudo",
  argFlags: [
    "-a",
    "-C",
    "-c",
    "-D",
    "-g",
    "-h",
    "-p",
    "-R",
    "-r",
    "-T",
    "-t",
    "-U",
    "-u",
    "--auth-type",
    "--close-from",
    "--login-class",
    "--chdir",
    "--group",
    "--host",
    "--prompt",
    "--chroot",
    "--role",
    "--command-timeout",
    "--type",
    "--other-user",
    "--user"
  ],
  noArgFlags: [
    "-A",
    "-B",
    "-b",
    "-E",
    "-H",
    "-i",
    "-k",
    "-N",
    "-n",
    "-P",
    "-S",
    "-s",
    "--askpass",
    "--bell",
    "--background",
    "--preserve-env",
    "--set-home",
    "--login",
    "--reset-timestamp",
    "--no-update",
    "--non-interactive",
    "--preserve-groups",
    "--stdin",
    "--shell"
  ],
  noArgFlagPattern: /^--preserve-env=/,
  stopsChainFlags: ["-e", "-K", "-l", "-V", "-v", "--edit", "--help", "--remove-timestamp", "--list", "--version", "--validate"]
};
var BASH_TRANSPARENT_WRAPPERS = [
  ...DEFAULT_TRANSPARENT_WRAPPERS.flatMap((wrapper) => {
    const { names, argFlags = [], noArgFlags = [] } = wrapper;
    const aliases = names.filter((name) => HOMEBREW_GNU_WRAPPERS.has(name)).map((name) => `g${name}`);
    const withAliases = aliases.length ? { ...wrapper, names: [...names, ...aliases] } : wrapper;
    if (names.includes("sudo")) return [SUDO_WRAPPER];
    if (names.includes("env")) {
      return [{
        ...withAliases,
        argFlags: [...argFlags, "-P", "-a", "--argv0"],
        noArgFlags: [...noArgFlags.filter((flag) => flag !== "-0" && flag !== "--null"), ...ENV_SIGNAL_FLAGS, "--list-signal-handling"],
        noArgFlagPattern: /^--(?:block|default|ignore)-signal=/,
        stopsChainFlags: [...GNU_INFORMATION_FLAGS, "-0", "--null"]
      }];
    }
    if (names.includes("time")) {
      const gnu = {
        ...wrapper,
        noArgFlags: [...noArgFlags, "-a", "-v", "--append", "-q", "--quiet"],
        stopsChainFlags: ["-V", ...GNU_INFORMATION_FLAGS]
      };
      return [
        { ...gnu, names: ["gtime"] },
        { ...gnu, noArgFlags: [...gnu.noArgFlags, ...BSD_TIME_FLAGS] }
      ];
    }
    return [aliases.length ? { ...withAliases, stopsChainFlags: GNU_INFORMATION_FLAGS } : withAliases];
  }),
  {
    names: ["stdbuf", "gstdbuf"],
    argFlags: ["-i", "--input", "-o", "--output", "-e", "--error"],
    stopsChainFlags: GNU_INFORMATION_FLAGS
  },
  // Bash's builtin invokes its operand directly and has no executable-path alias.
  { names: ["builtin"], shellBuiltin: true },
  ..._PACKAGE_RUNNERS
];
var DIRECT_WRAPPERS = BASH_TRANSPARENT_WRAPPERS.filter(({ project: project2 }) => project2 === void 0);
var SCRIPT_INTERPRETERS = /* @__PURE__ */ new Set(["bash", "sh", "zsh", "ksh", "ksh93", "dash", "node"]);
function _readReplaces(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const prefixes = [];
  for (const text of value) {
    if (typeof text !== "string" || !text.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replaceAll("	", ""))) {
      return null;
    }
    prefixes.push({ text, words: text.trim().split(/\s+/) });
  }
  return prefixes;
}
function _invokesApprovedTool(argv, tools, cwd, inspectFile, interpreter) {
  const [executable, verb, name] = argv;
  if (!executable) return false;
  const leaf = basename3(executable);
  if ((leaf === "toolfab" || leaf === "toolfab.mjs") && verb === "run" && typeof name === "string" && _TOOL_NAME.test(name)) return true;
  if (tools.length === 0) return false;
  const absolute = interpreter === void 0 ? _executableRealpath(executable, cwd) : _scriptRealpath(executable, cwd, interpreter);
  const tool = tools.find((candidate) => {
    const path2 = resolve2(candidate.root, candidate.path);
    if (absolute === null) return executable.includes("/") && resolve2(cwd, executable) === path2;
    const registered = interpreter === void 0 ? _executableRealpath(path2, cwd) : _scriptRealpath(path2, cwd, interpreter);
    return absolute === registered;
  });
  if (tool === void 0) return false;
  inspectFile?.(tool);
  return true;
}
function startsSubshell(node, parent) {
  switch (node.Type) {
    case "Subshell":
    case "CmdSubst":
    case "ProcSubst":
    case "CoprocClause":
      return true;
    case "Stmt":
      return node.Background || parent?.Type === "BinaryCmd" && (parent.Op === Pipe || parent.Op === PipeAll);
    default:
      return false;
  }
}
function functionEvents(root, sites) {
  const byNode = new Map(sites.map((site) => [site.node, site]));
  const outer = [];
  const enclosing = [];
  const nodes = [];
  let events = outer;
  walk(root, (node) => {
    if (node !== null) {
      const subshell = startsSubshell(node, nodes.at(-1)?.node);
      nodes.push({ node, enclosesEvents: node.Type === "FuncDecl" || subshell });
      if (node.Type === "FuncDecl") {
        const name = node.Name?.Value;
        const body = [];
        events.push({ kind: "definition", name: typeof name === "string" ? name : null, body });
        enclosing.push(events);
        events = body;
      } else if (subshell) {
        const body = [];
        events.push({ kind: "subshell", body });
        enclosing.push(events);
        events = body;
      }
    } else {
      const finished = nodes.pop();
      if (finished?.enclosesEvents) events = enclosing.pop() ?? outer;
      else if (finished?.node.Type === "CallExpr") {
        const site = byNode.get(finished.node);
        if (site) events.push({ kind: "command", site });
      }
    }
    return true;
  });
  return outer;
}
function newFunctionScope(parent) {
  return { parent, definitions: /* @__PURE__ */ new Map(), visitedAt: /* @__PURE__ */ new Map(), generation: 0 };
}
function visibleDefinitions(scope, name) {
  for (let current = scope; current !== null; current = current.parent) {
    const definitions = current.definitions.get(name);
    if (definitions) return definitions;
  }
  return void 0;
}
function scheduleBody(pending, body) {
  for (let index = body.length - 1; index >= 0; index--) {
    const event = body[index];
    if (event) pending.push(event);
  }
}
function reachableSites(root, sites) {
  if (!sites.some((site) => site.context.some((frame) => frame.kind === "function"))) {
    return sites;
  }
  const pending = functionEvents(root, sites).reverse();
  const reached = /* @__PURE__ */ new Set();
  let scope = newFunctionScope(null);
  const active = /* @__PURE__ */ new Set();
  for (let event = pending.pop(); event; event = pending.pop()) {
    switch (event.kind) {
      case "subshell":
        pending.push({ kind: "leave-subshell", parent: scope });
        scope = newFunctionScope(scope);
        scheduleBody(pending, event.body);
        break;
      case "leave-subshell":
        scope = event.parent;
        break;
      case "definition": {
        if (event.name === null) break;
        const candidates = scope.definitions.get(event.name) ?? /* @__PURE__ */ new Set();
        if (!candidates.has(event)) {
          candidates.add(event);
          scope.definitions.set(event.name, candidates);
          scope.generation++;
        }
        break;
      }
      case "command": {
        const { site } = event;
        reached.add(site);
        if (!site.argv0.static) break;
        for (const definition of visibleDefinitions(scope, site.argv0.text) ?? []) {
          pending.push({ kind: "enter", definition });
        }
        break;
      }
      case "enter": {
        const { definition } = event;
        if (active.has(definition) || scope.visitedAt.get(definition) === scope.generation) break;
        active.add(definition);
        scope.visitedAt.set(definition, scope.generation);
        pending.push({ kind: "leave", definition });
        scheduleBody(pending, definition.body);
        break;
      }
      case "leave":
        active.delete(event.definition);
    }
  }
  return sites.filter((site) => reached.has(site));
}
function timingPrefixes(root) {
  const prefixes = /* @__PURE__ */ new Map();
  walk(root, (node) => {
    if (node?.Type !== "TimeClause") return true;
    let timed = node;
    const words = [];
    for (; ; ) {
      words.push("time");
      if (timed.PosixFormat) words.push("-p");
      if (timed.Stmt?.Negated) words.push("!");
      let command = timed.Stmt?.Cmd;
      while (command?.Type === "BinaryCmd" && (command.Op === Pipe || command.Op === PipeAll)) {
        command = command.X?.Cmd;
      }
      if (command?.Type === "TimeClause") {
        timed = command;
        continue;
      }
      if (command?.Type === "CallExpr") {
        const existing = prefixes.get(command) ?? [];
        existing.push(words);
        prefixes.set(command, existing);
      }
      return true;
    }
  });
  return prefixes;
}
function sourceOperands(words) {
  let sourcePath;
  let first = 1;
  for (; first < words.length; first++) {
    const argument = words[first];
    const spelling = _optionSpelling(argument);
    if (spelling === "--") {
      first++;
      break;
    }
    if (spelling === "-p") {
      const operand = words[++first];
      if (operand == null) return void 0;
      sourcePath = typeof operand === "string" ? operand : null;
      continue;
    }
    if (spelling?.startsWith("-p") && spelling.length > 2) {
      sourcePath = typeof argument === "string" ? argument.slice(2) : null;
      continue;
    }
    if (spelling?.startsWith("-") && spelling !== "-") return void 0;
    break;
  }
  if (words[first] == null) return void 0;
  return { first, independent: false, ...sourcePath === void 0 ? {} : { sourcePath } };
}
function scriptOperands(words, interpreter) {
  if (interpreter === "source" || interpreter === ".") return sourceOperands(words);
  const leaf = basename3(interpreter);
  if (!SCRIPT_INTERPRETERS.has(leaf)) return void 0;
  const shell = DEFAULT_EMBEDDED_COMMAND_INTERPRETERS.find((entry) => entry.names.includes(leaf));
  let scanningShellOptions = true;
  let debugging = false;
  let testRunner = false;
  let noexec = false;
  const operand = (first) => !noexec && words[first] != null && words[first] !== "-" ? { first, independent: testRunner } : void 0;
  for (let index = 1; index < words.length; index++) {
    const argument = words[index];
    if (!scanningShellOptions) return operand(index);
    if (argument && typeof argument !== "string") {
      const prefix = argument.fragments[0] ?? "";
      if (!prefix.startsWith("-") && (!shell || !prefix.startsWith("+"))) return operand(index);
    }
    const word = _optionSpelling(argument);
    if (!word || word === "-") return void 0;
    if (leaf === "node") {
      if (word === "inspect" && !debugging && !testRunner) {
        debugging = true;
        continue;
      }
      if (debugging && (word === "-p" || /^[^:]+:\d+$/.test(word) || /^--probe(?:=|$)/.test(word))) return void 0;
      if (!debugging && (word === "--test" || word === "--no-test")) testRunner = word === "--test";
    }
    if (word === "--") {
      if (leaf === "node" && !debugging && !testRunner && words[index + 1] === "inspect") {
        debugging = true;
        index++;
        continue;
      }
      return operand(index + 1);
    }
    if (shell && (word.startsWith("-") || word.startsWith("+"))) {
      if (word === "--help" || word === "--version") return void 0;
      if (leaf === "bash" && (word === "--dump-strings" || word === "--dump-po-strings")) return void 0;
      if (leaf === "zsh") {
        if (word === "--noexec" || word === "--no-exec") noexec = true;
        if (word === "--exec") noexec = false;
      }
      if (shell.optionTerminatorWords?.includes(word)) {
        scanningShellOptions = false;
        continue;
      }
      if (shell.operandLongOptions?.includes(word)) {
        if (words[++index] == null) return void 0;
        continue;
      }
      if (shell.noOperandLongOptions?.includes(word) || word.startsWith("--")) continue;
      const letters = word.slice(1).split("");
      const enabled = word.startsWith("-");
      for (const [position2, letter] of letters.entries()) {
        if (letter === "c" && (enabled || shell.plusCSelectsCommand === true)) return void 0;
        if (enabled && (letter === "s" || leaf === "bash" && letter === "D")) return void 0;
        if (letter === "n") noexec = enabled;
        if (shell.optionTerminatorLetters?.includes(letter)) scanningShellOptions = false;
        if (!shell.operandOptions.includes(letter)) continue;
        if (shell.operandAttachment === "rest-of-cluster" && position2 + 1 < letters.length) {
          if (letter === "o" && word.slice(position2 + 2) === "noexec") noexec = enabled;
          break;
        }
        const next = _optionSpelling(words[index + 1]);
        if (shell.optionalOperandOptions?.includes(letter) && next && /^[+-]/.test(next)) continue;
        if (words[++index] == null) return void 0;
        if (letter === "o" && next === "noexec") noexec = enabled;
      }
      continue;
    }
    if (leaf === "node" && _NODE_NON_SCRIPT_MODE.test(word)) return void 0;
    if (!word.startsWith("-")) return operand(index);
    if (leaf === "node" && _NODE_SCRIPT_OPTION_OPERANDS.has(word)) {
      if (words[++index] == null) return void 0;
    }
  }
  return void 0;
}
function selectArgv(site, keep) {
  return {
    ...site,
    node: { ...site.node, Args: (site.node.Args ?? []).filter(keep) },
    argv: site.argv.filter(keep),
    ...site.argvFacts ? { argvFacts: site.argvFacts.filter(keep) } : {}
  };
}
function resolveWrapperChain(site, words, wrappers) {
  let remaining = site;
  let originalIndices = site.argv.map((_word, index) => index);
  for (; ; ) {
    const resolution = resolveArgv0(remaining, { transparentWrappers: wrappers });
    const { chain, chainIndices, effective } = resolution;
    const flagIndex = chainIndices.at(-1);
    const wrapper = chain.at(-2);
    if (effective.static || !wrapper?.static || flagIndex === void 0) {
      return { ...resolution, chainIndices: chainIndices.map((index) => originalIndices[index] ?? index) };
    }
    const wrapperName = basename3(wrapper.text);
    const spec = wrappers.find(({ names, shellBuiltin }) => names.includes(wrapper.text) || shellBuiltin !== true && wrapper.text.startsWith("/") && names.includes(wrapperName));
    if (spec?.assignmentOperands === "env" && effective.reason === "embedded-command") {
      const flag = remaining.argv[flagIndex];
      const operand = remaining.argv[flagIndex + 1];
      const separate = flag?.static && (flag.text === "-S" || flag.text === "--split-string") && operand?.static && operand.text === "";
      const attached = flag?.static && flag.text === "--split-string=";
      if (separate || attached) {
        const end2 = flagIndex + (separate ? 2 : 1);
        const keep = (_value, index) => index < flagIndex || index >= end2;
        originalIndices = originalIndices.filter(keep);
        remaining = selectArgv(remaining, keep);
        continue;
      }
    }
    const original = originalIndices[flagIndex];
    const word = original === void 0 ? null : words[original];
    const argvFacts = remaining.argvFacts;
    if (word && typeof word !== "string" && spec && argvFacts) {
      const assignment = spec.assignmentOperands === void 0 ? void 0 : /^[A-Za-z_][A-Za-z0-9_]*=/.exec(word.fragments[0] ?? "")?.[0];
      const prefix = word.fragments[0] ?? "";
      const positional = (spec.positionalOperandsBeforeCommand ?? 0) > 0 ? prefix.startsWith("-") ? `${prefix}\uE000` : "0" : null;
      const operand = _optionSpelling(word) ?? assignment ?? positional;
      if (operand !== null) {
        const standIn = { static: true, text: operand };
        const trial = {
          ...remaining,
          argv: remaining.argv.map((value, index) => index === flagIndex ? standIn : value),
          argvFacts: argvFacts.map((facts, index) => index === flagIndex ? { ...facts, resolution: standIn } : facts)
        };
        const observed = resolveArgv0(trial, { transparentWrappers: wrappers });
        if (!observed.chainIndices.includes(flagIndex)) {
          remaining = trial;
          continue;
        }
        if (observed.chainIndices.at(-1) === flagIndex && !isCommandWord(observed.effective)) {
          return { ...observed, chainIndices: observed.chainIndices.map((index) => originalIndices[index] ?? index) };
        }
      }
    }
    return { ...resolution, chainIndices: chainIndices.map((index) => originalIndices[index] ?? index) };
  }
}
function isCommandWord(word) {
  if (!word) return false;
  return word.static || word.reason !== "embedded-command" && word.reason !== "unknown-flag" && word.reason !== "ambiguous-assignment";
}
function runnerSite(site, keep, packageBin) {
  const selected = selectArgv(site, keep);
  if (packageBin === void 0) return selected;
  const argv0 = { static: true, text: packageBin };
  return {
    ...selected,
    argv0,
    argv: selected.argv.map((word, index) => index === 0 ? argv0 : word),
    ...selected.argvFacts ? {
      argvFacts: selected.argvFacts.map((facts, index) => index === 0 ? { ...facts, resolution: argv0 } : facts)
    } : {}
  };
}
function resolveInvocationChain(site, words) {
  const invocations = [];
  for (; ; ) {
    const { chain, chainIndices, effective } = resolveWrapperChain(site, words, DIRECT_WRAPPERS);
    for (const [position2, start2] of chainIndices.entries()) {
      if (!isCommandWord(chain[position2])) continue;
      const previous = chain[position2 - 1];
      const previousStart = chainIndices[position2 - 1];
      if (previous?.static && previousStart !== void 0 && /^(?:g)?stdbuf$/.test(basename3(previous.text)) && words.slice(previousStart + 1, start2).every((word) => word === "--")) {
        return { invocations, terminal: { argv: words.slice(previousStart), site, start: previousStart } };
      }
      invocations.push(words.slice(start2));
    }
    const start = chainIndices.at(-1);
    if (start === void 0 || !effective.static) return { invocations };
    const terminal = words.slice(start);
    const name = effective.text.startsWith("/") ? basename3(effective.text) : effective.text;
    const wrapper = BASH_TRANSPARENT_WRAPPERS.find(({ names, project: project2 }) => project2 && names.includes(name));
    const projected = wrapper?.project?.(terminal);
    if (!projected) return { invocations, terminal: { argv: terminal, site, start } };
    const retained = new Set(projected.indices.map((index) => start + index));
    const keep = (_word, index) => retained.has(index);
    site = runnerSite(site, keep, projected.packageBin);
    const forwarded = words.filter(keep);
    if (projected.packageBin !== void 0) forwarded[0] = projected.packageBin;
    words = forwarded;
  }
}
function literalArgv(words) {
  return words.map((word) => typeof word === "string" ? word : null);
}
function fileInvocations(argv, interpreter, cwd, sourcePath, exclude) {
  const [operand, ...tail] = argv;
  if (operand == null) return [];
  const lookupCwd = cwd ?? (typeof operand === "string" && operand.startsWith("/") ? "/" : null);
  const scriptPath = typeof operand === "string" && lookupCwd !== null ? _scriptRealpath(operand, lookupCwd, interpreter, sourcePath) : null;
  const fallback = sourcePath !== void 0 && typeof operand === "string" && !operand.includes("/") ? null : operand;
  if (exclude?.(literalArgv([scriptPath ?? fallback, ...tail]), interpreter)) return [];
  if (!scriptPath || cwd === null) return [argv];
  const local = relative2(_executableRealpath(resolve2(cwd), cwd) ?? cwd, scriptPath);
  const spellings = /* @__PURE__ */ new Set([scriptPath, local]);
  if (!local.startsWith("../")) spellings.add(`./${local}`);
  if (typeof operand === "string") spellings.delete(operand);
  return [argv, ...[...spellings].map((word) => [word, ...tail])];
}
function invocationPrefixes(site, words, cwd, exclude, batched = false) {
  const { invocations, terminal } = resolveInvocationChain(site, words);
  const executable = terminal?.argv[0];
  if (!terminal || typeof executable !== "string") return invocations;
  const { argv } = terminal;
  const operands = scriptOperands(argv, executable);
  if (operands) {
    const files = argv.slice(operands.first);
    const requests = operands.independent ? files.map((file) => [file]) : [files];
    const scripts = requests.flatMap((file) => fileInvocations(file, executable, cwd, operands.sourcePath, exclude));
    return scripts.length ? [...invocations, ...scripts] : null;
  }
  if (exclude?.(literalArgv(argv)) || !batched && _hasInheritedDownloadExemption(argv)) return null;
  const name = executable.startsWith("/") ? basename3(executable) : executable;
  for (const { start, end: end2, usesMatchedDirectory } of _batchInvocations(name, argv)) {
    const keep = (_word, index) => index >= terminal.start + start && index < terminal.start + end2;
    const childExclusion = usesMatchedDirectory && exclude ? (literal3, interpreter) => literal3[0]?.startsWith("/") === true && exclude(literal3, interpreter) : exclude;
    const child = invocationPrefixes(
      selectArgv(terminal.site, keep),
      argv.slice(start, end2),
      usesMatchedDirectory ? null : cwd,
      childExclusion,
      true
    );
    if (child) invocations.push(...child);
  }
  return invocations;
}
function _replacementArgv(command, cwd, exclude) {
  try {
    const dialect = "bash";
    const root = parseSync(command);
    const { commands } = enumerateCommands(root, { dialect });
    const timed = timingPrefixes(root);
    return reachableSites(root, commands).flatMap((site) => {
      const words = site.argv.map((word, index) => word.static ? word.text : _projectRuntimeWord(site.node.Args?.[index], site.argvFacts?.[index]));
      const invocations = invocationPrefixes(site, words, cwd, exclude);
      return invocations === null ? [] : [...invocations, ...(timed.get(site.node) ?? []).map((prefix) => [...prefix, ...words])];
    });
  } catch (error) {
    if (error instanceof ParseError) return null;
    throw error;
  }
}
function matchesLiteral(fragments, word) {
  if (!word || /\s/.test(word)) return false;
  const first = fragments[0] ?? "";
  const last = fragments.at(-1) ?? "";
  if (!word.startsWith(first) || !word.endsWith(last)) return false;
  let cursor = first.length;
  const end2 = word.length - last.length;
  for (const fragment of fragments.slice(1, -1)) {
    const index = word.indexOf(fragment, cursor);
    if (index < 0) return false;
    cursor = index + fragment.length;
  }
  return cursor <= end2;
}
function matchesWord(pattern, argument) {
  if (argument == null) return false;
  if (!pattern.includes("*")) return typeof argument === "string" ? pattern === argument : matchesLiteral(argument.fragments, pattern);
  const declared = pattern.split("*");
  if (typeof argument === "string") return matchesLiteral(declared, argument);
  if (argument.fragments.some((fragment) => /\s/.test(fragment))) return false;
  const declaredStart = declared[0] ?? "";
  const declaredEnd = declared.at(-1) ?? "";
  const actualStart = argument.fragments[0] ?? "";
  const actualEnd = argument.fragments.at(-1) ?? "";
  return (declaredStart.startsWith(actualStart) || actualStart.startsWith(declaredStart)) && (declaredEnd.endsWith(actualEnd) || actualEnd.endsWith(declaredEnd));
}
function _matchReplacement(prefixes, invocations) {
  return prefixes?.find(
    ({ words }) => invocations.some((argv) => words.every((pattern, index) => matchesWord(pattern, argv[index])))
  );
}

// plugins/toolfab/src/toolfab-check.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { createHash } from "node:crypto";
import { join as join2, isAbsolute as isAbsolute3, basename as basename4, resolve as resolve3, sep as sep3 } from "node:path";
function main() {
  if (process.env["CLAUDE_TOOLFAB_HOOK"] === "off") return;
  let input;
  try {
    input = parseInput(readFileSync2(0, "utf8"));
  } catch {
    return;
  }
  if (input.tool_name !== "Bash" && input.tool_name !== "Shell") return;
  const evt = input.hook_event_name;
  if (evt && evt !== "PreToolUse" && evt !== "preToolUse") return;
  const isCursor = input.tool_name === "Shell";
  const cursorHost = isCursor || !!(process.env["CURSOR_PROJECT_DIR"] || process.env["CURSOR_PLUGIN_ROOT"]);
  const codexHost = typeof input.turn_id === "string";
  const hostUsesRunRule = !cursorHost && !codexHost && !!process.env["CLAUDE_PROJECT_DIR"];
  const command = input.tool_input?.["command"];
  if (typeof command !== "string" || !command.trim()) return;
  if (invokesToolfabRun(command) && !runsToolfabRunAlone(command)) {
    deny(
      "Run `toolfab run <name> [args]` as a command on its own; piping its output or redirecting it is fine. Nothing may come before it in the same command (no `cd`, `;`, `&&`, variable assignment, `env`, `eval` or subshell), and `--project` is not for agents. toolfab run always uses this session's project, whatever the current folder, so there is nothing to set up first. If this command only mentions toolfab in text, such as a multi-line commit message, write that text to a file and pass the file.",
      isCursor
    );
    return;
  }
  if (invokesCommittingPromotion(command)) {
    deny(
      "Promotion and retirement are human acts, run in the human's own terminal \u2014 never by an agent. Preview with `--dry-run`, then print the exact command and ask the user to run it themselves. See `/toolfab:approve`.",
      isCursor
    );
    return;
  }
  const root = projectRoot(input);
  const home = resolveHome();
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : root;
  if (home && invokesLegacyUserTool(command, cwd, home)) {
    deny("This legacy user tool path is unregistered. Re-draft and approve the tool with --user before running it.", isCursor);
    return;
  }
  const userToolsDir = home ? userStateDir(home, process.env, process.platform) : null;
  const userRegistryPath = userToolsDir ? join2(userToolsDir, "registry.json") : null;
  const projectStateDir = join2(root, ".claude", "toolfab");
  const projectRegistryPath = join2(projectStateDir, "registry.json");
  const homeProject = home !== null && sameFile(root, home);
  const projectIsUserRegistry = userRegistryPath !== null && sameFile(projectRegistryPath, userRegistryPath);
  const registry = projectIsUserRegistry ? null : readJson(projectRegistryPath);
  const projectTools = (isArray(registry?.["tools"]) ? registry["tools"] : []).filter(isTool).filter((tool) => _hookRegistryPath(tool.path, "project", homeProject) !== null).map((tool) => ({ ...tool, identity: _registeredToolName(tool) }));
  const projectNames = new Set(projectTools.map((t) => t.identity));
  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.["tools"]) ? userRegistry["tools"] : []).filter(isTool);
  const userTools = rawUserTools.flatMap((t) => {
    const path2 = _hookRegistryPath(t.path, "user");
    const identity = _registeredToolName(t);
    return path2 === null || projectNames.has(identity) ? [] : [{ ...t, path: path2, identity, _scope: "user", _root: userToolsDir ?? root }];
  });
  const tools = [...projectTools.map((t) => ({ ...t, _scope: "project", _root: root })), ...userTools];
  if (tools.length === 0) return;
  const directDenial = (tool) => {
    if (hostUsesRunRule && hasRunRule(tool)) {
      return `\`${metadataText(tool.identity)}\` is an approved toolfab tool. Run it as \`toolfab run ${String(tool.identity)}${typeof tool.args === "string" && tool.args ? " " + tool.args : ""}\`, on its own, not by its file path or through bash, sh, source, . or node. toolfab run checks the file before running it.`;
    }
    return hashDenial(tool, tool._scope === "user" ? userRegistryPath : projectRegistryPath);
  };
  const approved = tools.flatMap((tool) => {
    if (tool.status !== "approved") return [];
    const prefixes = _readReplaces(tool.replaces);
    return prefixes === null ? [] : [{ tool, prefixes }];
  });
  const targets = tools.map((tool) => ({ path: tool.path, root: tool._root, tool }));
  const inspected = /* @__PURE__ */ new Set();
  const integrityDenials = [];
  const inspect = (tool) => {
    if (inspected.has(tool)) return;
    inspected.add(tool);
    const denial = directDenial(tool);
    if (denial) integrityDenials.push(denial);
  };
  let invocations = null;
  try {
    invocations = _replacementArgv(command, cwd, (argv, interpreter) => {
      const resolved = _invokesApprovedTool(argv, targets, cwd, ({ tool }) => {
        inspect(tool);
      }, interpreter);
      const file = argv[0];
      if (!resolved && interpreter === void 0 && file && !file.includes("/") && _executableRealpath(file, cwd) === null) {
        const target = tools.find((tool) => matchesTool(file, tool, cwd, null));
        if (target) inspect(target);
      }
      return resolved;
    });
  } catch {
    process.once("unhandledRejection", () => {
    });
  }
  for (const segment of commandSegments(command)) {
    const file = firstExecutable(segment);
    if (!file) continue;
    const homeRelative = /^(?:~|\$HOME)\//.test(file);
    if (invocations !== null && !homeRelative && !/^\s*time\s+-(?:[aofhlvq]|-)/.test(segment)) continue;
    const spelling = home && homeRelative ? file.replace(/^(?:~|\$HOME)\//, () => `${home}/`) : file;
    const path2 = _executableRealpath(spelling, cwd);
    const target = tools.find((tool) => matchesTool(spelling, tool, cwd, path2));
    if (target) inspect(target);
  }
  const integrityDenial = integrityDenials[0];
  if (integrityDenial !== void 0) {
    deny(integrityDenial, isCursor);
    return;
  }
  if (invocations === null) return;
  for (const { tool, prefixes } of approved) {
    if (!_matchReplacement(prefixes, invocations)) continue;
    const path2 = displayPath(tool);
    const userScope = tool._scope === "user";
    const needsQuoting = _needsInvocationPathQuoting(path2);
    const byName = hostUsesRunRule && (hasRunRule(tool) || userScope && needsQuoting && validToolName(tool.identity));
    if (!byName && needsQuoting) {
      deny(
        `The approved tool \`${metadataText(tool.identity)}\` replaces this command \u2014 ${metadataText(tool.purpose || "see the registry")}. ` + _unsupportedInvocationPathNote(userScope),
        isCursor
      );
      return;
    }
    const runnable = byName ? `toolfab run ${String(tool.identity)}` : path2;
    const call = `${runnable}${typeof tool.args === "string" && tool.args ? " " + tool.args : ""}`;
    deny(
      `A purpose-built, pre-approved tool replaces this command. Run \`${call}\` (the approved \`${metadataText(tool.identity)}\` tool) instead of a one-off command \u2014 ${metadataText(tool.purpose || "see the registry")}. It exists precisely so this narrow operation is allowlisted while the broad command stays gated. If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor
    );
    return;
  }
}
function validToolName(name) {
  return typeof name === "string" && _TOOL_NAME.test(name);
}
function hasRunRule(tool) {
  return validToolName(tool.identity) && tool.permissionRule === _runRuleFor(tool.identity);
}
var TOOLFAB_TOKEN = /^(?:\S*\/)?toolfab(?:\.mjs)?$/;
function shellWords(command) {
  if (/\$'|\$\{/.test(command)) return null;
  let out = "";
  let i = 0;
  while (i < command.length) {
    const c = command[i] ?? "";
    if (c === "\\") {
      const escaped = command[i + 1] ?? "";
      out += /[;&|()<>{}!`$]/.test(escaped) ? "_" : escaped;
      i += 2;
    } else if (c === "'" || c === '"') {
      let span = "";
      let j = i + 1;
      while (j < command.length && command[j] !== c) {
        if (c === '"' && command[j] === "\\") {
          span += command[j + 1] ?? "";
          j += 2;
        } else {
          span += command[j] ?? "";
          j += 1;
        }
      }
      if (j >= command.length) return null;
      if (span.includes("\n") || c === '"' && (span.includes("$(") || span.includes("`"))) return null;
      out += /[\s;&|!`<>()]/.test(span) ? "_" : span;
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
var SELECTOR_COMMAND = /^([ \t]*(?:pnpm[ \t]+(?:--filter|-F|--dir|-C)|npm[ \t]+(?:--prefix|-w|--workspace)|yarn[ \t]+(?:--cwd|workspace))[ \t]+)(?:[^\s;&|()`]*\/)?toolfab(?=[ \t]+run(?:\s|$))/;
function blankLeadingSelectors(words) {
  if (/\(\s*\)|function|alias/.test(words)) return words;
  const parts = words.split(/(\|\||&&|[\n;&|])/);
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i] ?? "";
    if (!SELECTOR_COMMAND.test(part)) break;
    parts[i] = part.replace(SELECTOR_COMMAND, "$1_");
  }
  return parts.join("");
}
function withoutRedirections(words) {
  return words.replace(/<<+-?/g, " ").replace(/(?<![\d&])(?:\{[A-Za-z_]\w*\}|\d*|&)[<>]+[&|]?[ \t]*[^\s;&|()<>`$]*/g, " ");
}
function invokesToolfabRun(command) {
  const words = shellWords(command);
  if (words === null) return /toolfab(?:\.mjs)?["']?\s+(?:["'$\\]|\S*run)/.test(command);
  return /(?:^|[\s;&|(`$!])(?:[^\s;&|()`$!]*\/)?toolfab(?:\.mjs)?\s+run(?=\s|$)/.test(
    blankLeadingSelectors(withoutRedirections(words))
  );
}
function runsToolfabRunAlone(command) {
  const words = shellWords(command);
  if (words === null || /[\n\r]/.test(words)) return false;
  const text = words.replace(/(?<!\d)\d*>&\d+-?|>&\d+-?/g, " ").replace(/&>>?/g, ">");
  if (/[;`&!]|\|\||\$\(|<\(|>\(/.test(text)) return false;
  for (const segment of text.split("|")) {
    if (!invokesToolfabRun(segment)) continue;
    const tokens = withoutRedirections(segment).trim().split(/\s+/);
    const at2 = /^(?:\S*\/)?node$/.test(tokens[0] ?? "") ? 1 : 0;
    if (!TOOLFAB_TOKEN.test(tokens[at2] ?? "") || tokens[at2 + 1] !== "run") return false;
    if (tokens[at2 + 2] === "--project" || tokens[at2 + 2]?.startsWith("--project=")) return false;
  }
  return true;
}
function displayPath(tool) {
  if (tool._scope === "user" && tool._root) return join2(tool._root, tool.path);
  return projectRulePath(tool.path);
}
function projectRulePath(path2) {
  if (!path2.startsWith("./")) return path2;
  const rest = path2.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path2;
}
function invokesLegacyUserTool(command, cwd, home) {
  const state = legacyUserStateDir(home);
  const directory = join2(state, "tools");
  const spellings = userStateSpellings(state, home, "tools");
  return commandSegments(command).some((segment) => {
    const word = firstExecutable(segment);
    if (!word) return false;
    if (spellings.some((path2) => word.startsWith(path2 + "/") || word.startsWith(path2 + sep3))) return true;
    if (!word.includes("/") && !word.includes(sep3)) return false;
    return resolve3(cwd, word).startsWith(directory + sep3);
  });
}
function matchesTool(exec, tool, cwd, pathHit) {
  const file = resolve3(tool._root, tool.path);
  if (pathHit !== null) return pathHit === _executableRealpath(file, cwd);
  if (exec.includes("/") || exec.includes(sep3)) return resolve3(cwd, exec) === file;
  return exec === basename4(tool.path) || exec === tool.identity;
}
function commandSegments(command) {
  return command.split(/\|\||&&|[|;&\n]/);
}
var WRAPPER_ARG_FLAGS = {
  sudo: /* @__PURE__ */ new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "--user", "--group", "--host", "--prompt", "--chdir", "--role", "--type", "--other-user"]),
  env: /* @__PURE__ */ new Set(["-u", "-C", "-S", "--unset", "--chdir", "--split-string", "--block-signal", "--default-signal", "--ignore-signal"]),
  time: /* @__PURE__ */ new Set(["-o", "-f", "--output", "--format"]),
  node: /* @__PURE__ */ new Set(["-r", "--require", "--import", "--loader", "-e", "--eval", "-p", "--print", "--env-file"])
};
function invokesCommittingPromotion(command) {
  const unquote = (t) => t.replace(/^['"]|['"]$/g, "");
  const isLegacyPath = (t) => /(^|\/)toolfab-approve\.mjs$/.test(unquote(t));
  const isCliPath = (t) => /(^|\/)toolfab(\.mjs)?$/.test(unquote(t));
  for (const segment of commandSegments(command)) {
    const exe = firstExecutable(segment);
    if (!exe) continue;
    const tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    let scriptIdx = tokens.indexOf(unquote(exe));
    if (/^node(js)?$/.test(unquote(exe))) {
      let found = -1;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith("-")) continue;
        found = i;
        break;
      }
      if (found === -1) continue;
      scriptIdx = found;
    }
    const script = tokens[scriptIdx];
    if (script === void 0) continue;
    if (isLegacyPath(script)) {
      if (!/--dry-run\b|--verify\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
      continue;
    }
    if (isCliPath(script)) {
      let verb = null;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith("-")) continue;
        verb = tokens[i];
        break;
      }
      if ((verb === "approve" || verb === "revoke") && !/--dry-run\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
    }
  }
  return false;
}
var WRAPPERS = /* @__PURE__ */ new Set(["bash", "sh", "env", "command", "exec", "sudo", "nohup", "time", "source", ".", "node"]);
function firstExecutable(segment) {
  const tokens = segment.trim().split(/\s+/).filter(Boolean);
  const isAssignment = (t) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t);
  let i = 0;
  while (i < tokens.length && isAssignment(tokens[i] ?? "")) i++;
  while (i < tokens.length && WRAPPERS.has(tokens[i] ?? "")) {
    const argFlags = WRAPPER_ARG_FLAGS[tokens[i] ?? ""];
    i++;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t === void 0) break;
      if (isAssignment(t)) {
        i++;
      } else if (t.startsWith("-")) {
        i++;
        if (t !== "--" && argFlags?.has(t) && i < tokens.length) i++;
      } else {
        break;
      }
    }
  }
  return tokens[i] || null;
}
function approvalCommand(tool, registryPath) {
  const user = tool._scope === "user";
  const path2 = user ? _normalizeUserRegistryPath(tool.path) : _normalizePath(tool.path);
  const registry = registryPath === null ? null : _readRegistry(registryPath);
  if (path2 === null || registry === null) return null;
  const target = _findToolEntry(registry.tools, path2);
  const entry = registry.tools[target.index];
  if (!entry || !user && entry.path !== tool.path) return null;
  return `/toolfab:approve ${_formatLifecyclePathArgument(path2)}${user ? " --user" : ""}`;
}
function hashDenial(tool, registryPath) {
  const shown = displayPath(tool);
  const recovery = (instruction) => {
    const approve = approvalCommand(tool, registryPath);
    return approve === null ? "Repair the registry so the live path identifies exactly one entry before approving." : instruction(approve);
  };
  if (tool.status !== "approved") {
    return `\`${metadataText(tool.identity)}\` is registered but not yet approved. ` + recovery((approve) => `Have the user proofread it, then run \`${approve}\` before using it.`);
  }
  const abs = isAbsolute3(tool.path) ? tool.path : join2(tool._root, tool.path);
  let contents;
  try {
    contents = readFileSync2(abs);
  } catch {
    return `\`${metadataText(tool.identity)}\` is approved in the registry but its file (${shown}) could not be read. ` + recovery((approve) => `Restore it or re-run \`${approve}\`.`);
  }
  const sha = createHash("sha256").update(contents).digest("hex");
  if (sha !== tool.approvedSha256) {
    return `\`${metadataText(tool.identity)}\` (${shown}) has changed since it was approved (sha256 mismatch), so its prior approval no longer applies. ` + recovery((approve) => `Have the user re-review the new contents and run \`${approve}\` to re-pin it.`);
  }
  return null;
}
function projectRoot(input) {
  return process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || (typeof input.cwd === "string" ? input.cwd : "") || process.cwd();
}
function readJson(path2) {
  try {
    return parseRecord(readFileSync2(path2 ?? "", "utf8"));
  } catch {
    return null;
  }
}
function deny(reason, isCursor) {
  const payload = isCursor ? { permission: "deny", user_message: reason, agent_message: reason } : {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason
    }
  };
  process.stdout.write(JSON.stringify(payload));
}
main();
