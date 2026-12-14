#!/bin/bash
# Run in the owner's terminal. No existing identity or project is used.
set -u
umask 077
result=$(mktemp "${TMPDIR:-/tmp}/toolfab-presence-result.XXXXXX") || exit 1
work=$(mktemp -d "${TMPDIR:-/tmp}/toolfab-presence-work.XXXXXX") || exit 1
result=$(cd "$(dirname "$result")" && pwd -P)/$(basename "$result")
work=$(cd "$work" && pwd -P)
presence='SKIPPED: presence check did not complete'
cancel='SKIPPED: cancellation check did not complete'
synthetic='SKIPPED: synthetic signer check did not complete'
finish() {
  status=$?
  trap - EXIT INT TERM
  printf 'Presence: %s\nNo presence: %s\nSynthetic signer: %s\n' "$presence" "$cancel" "$synthetic" > "$result"
  cat "$result"
  printf 'Result file: %s\n' "$result"
  if command -v chflags >/dev/null 2>&1; then chflags -R nouchg "$work" 2>/dev/null || :; fi
  rm -rf "$work"
  case "$presence $cancel $synthetic" in *FAIL:*) status=1 ;; esac
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf 'Result file: %s\nTemporary workspace: %s\n' "$result" "$work"
# attest-it also has a legacy default key path based on HOME, independent of ATTEST_IT_HOME.
export HOME="$work/home"
mkdir -p "$HOME"
unset ATTEST_IT_ALLOW_DIRTY GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
printf '%s\n' 'This uses a temporary ATTEST_IT_HOME and project. Choose YubiKey storage only; do not create a 1Password or Keychain item. Your YubiKey must already have a touch-required HMAC-SHA1 challenge-response slot 2. This script does not configure the device.'

for command in node npm git; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Missing prerequisite: %s\n' "$command"
    exit 1
  fi
done
if ! npm install --prefix "$work/install" --ignore-scripts --no-audit --no-fund toolfab@0.3.0; then
  printf '%s\n' 'Package installation failed.'
  exit 1
fi
if [ "$(node -p 'require(process.argv[1]).version' "$work/install/node_modules/attest-it/package.json")" != 0.10.1 ]; then
  printf '%s\n' 'Unexpected attest-it version; this procedure is for 0.10.1.'
  exit 1
fi
export ATTEST_IT_HOME="$work/identities"
# Disallow external secret stores even if one is selected accidentally.
mkdir -p "$work/disabled"
printf '#!/bin/sh\nexit 1\n' > "$work/disabled/op"
printf '#!/bin/sh\nexit 1\n' > "$work/disabled/security"
chmod +x "$work/disabled/op" "$work/disabled/security"
export PATH="$work/disabled:$work/install/node_modules/.bin:$PATH"
export TOOLFAB_ATTEST_IT_POLL_MS=10 TOOLFAB_ATTEST_IT_POLL_ATTEMPTS=1
mkdir -p "$ATTEST_IT_HOME" "$work/project"
cd "$work/project" || exit 1
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
export GIT_AUTHOR_NAME='Manual test' GIT_AUTHOR_EMAIL='manual-test@example.invalid'
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
git init -q || exit 1
mkdir -p .claude/toolfab/staging scripts/agent-tools
cat > .claude/toolfab/registry.json <<'JSON'
{"version":1,"tools":[{"name":"hello.sh","path":"scripts/agent-tools/hello.sh","purpose":"Print a greeting","args":"none","scope":"repo","covers":["echo hello"],"status":"draft","approvedSha256":"","permissionRule":"","staged":{"path":".claude/toolfab/staging/hello.sh","sha256":"advisory-only-not-trusted","note":"initial draft","since":"2024-01-15T10:30:00.000Z"}}]}
JSON
printf '#!/bin/bash\necho hello\n' > .claude/toolfab/staging/hello.sh
printf '{"permissions":{"allow":[]}}\n' > .claude/settings.json

# Test the pin with a valid, independently generated signature, without hardware.
# The pin itself remains fixed; this does not establish protection against its replacement.
if node --input-type=module - "$work/install/node_modules/attest-it/dist/index.js" <<'NODE'
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const api = await import(pathToFileURL(process.argv[2]).href);
const human = api.generateEd25519KeyPair();
const other = api.generateEd25519KeyPair();
mkdirSync('.attest-it');
writeFileSync('.attest-it/toolfab-admission-signer.json', JSON.stringify({slug:'human', publicKey:human.publicKey, pinnedAt:new Date().toISOString()}));
writeFileSync('.attest-it/config.yaml', `version: 1
settings:
  maxAgeDays: 365
  publicKeyPath: .attest-it/pubkey.pem
  attestationsPath: .attest-it/attestations.json
  sealsPath: .attest-it/seals.yaml
team:
  human:
    name: human
    publicKey: ${human.publicKey}
    publicKeyAlgorithm: ed25519
  synthetic:
    name: synthetic
    publicKey: ${other.publicKey}
    publicKeyAlgorithm: ed25519
gates:
  toolfab-admission:
    name: Toolfab admission
    description: Synthetic signer check
    authorizedSigners:
      - human
      - synthetic
    fingerprint:
      paths:
        - .claude/toolfab
      exclude:
        - "**/history.jsonl"
        - "**/*.local.*"
    maxAge: 365d
suites:
  toolfab-admission:
    gate: toolfab-admission
    command: "true"
`);
const fp = api.computeFingerprintSync({packages:['.claude/toolfab'],baseDir:process.cwd(),ignore:['**/history.jsonl','**/*.local.*']});
const seal = api.createSeal({gateId:'toolfab-admission', fingerprint:fp.fingerprint, sealedBy:'synthetic', privateKey:other.privateKey});
api.writeSealsSync(process.cwd(), {version:1,seals:{'toolfab-admission':seal}});
NODE
then
  git add .claude .attest-it/config.yaml .attest-it/toolfab-admission-signer.json
  git commit -qm 'Set up synthetic signer check' || exit 1
  if attest-it verify toolfab-admission --json > "$work/verify.json" 2> "$work/verify.err" &&
     node -e 'const x=require(process.argv[1]); process.exit(Array.isArray(x)&&x.some(g=>g.gateId==="toolfab-admission"&&g.state==="VALID"&&g.seal?.sealedBy==="synthetic")?0:1)' "$work/verify.json"; then
    if toolfab approve scripts/agent-tools/hello.sh </dev/null > "$work/approve.log" 2>&1; then
      synthetic='FAIL: the synthetic signer was accepted'
    elif grep -q 'does not match the signer pinned at setup' "$work/approve.log" && [ ! -e scripts/agent-tools/hello.sh ]; then
      printf '%s\n' 'The original pin rejected the synthetic seal. Testing whether the committed pin can be replaced.'
      if node - "$work/install/node_modules/yaml" <<'NODE'
const fs = require('fs');
const yaml = require(process.argv[2]);
const config = yaml.parse(fs.readFileSync('.attest-it/config.yaml', 'utf8'));
const pin = JSON.parse(fs.readFileSync('.attest-it/toolfab-admission-signer.json', 'utf8'));
pin.slug = 'synthetic';
pin.publicKey = config.team.synthetic.publicKey;
fs.writeFileSync('.attest-it/toolfab-admission-signer.json', JSON.stringify(pin) + '\n');
NODE
      then
        git add .attest-it/toolfab-admission-signer.json
        if git commit -qm 'Replace signer pin' && toolfab approve scripts/agent-tools/hello.sh </dev/null > "$work/replaced-pin.log" 2>&1 && [ -e scripts/agent-tools/hello.sh ]; then
          synthetic='FAIL: replacing and committing the pin allowed the synthetic identity to approve the tool'
        else
          synthetic='SKIPPED: pin replacement did not produce an approval; inspect terminal output'
          cat "$work/replaced-pin.log" 2>/dev/null || :
        fi
      else
        synthetic='SKIPPED: could not prepare the pin replacement attempt'
      fi
    else
      synthetic='FAIL: approval failed for a reason other than signer mismatch; see terminal output'
      cat "$work/approve.log"
    fi
  else
    synthetic='FAIL: the synthetic seal did not verify as valid; signer rejection was not tested'
    cat "$work/verify.err"
  fi
else
  synthetic='FAIL: could not create the synthetic signer fixture'
fi
printf 'Synthetic signer: %s\n' "$synthetic"
# Restore the fixture after a successful replacement attack.
if [ -e scripts/agent-tools/hello.sh ]; then
  if command -v chflags >/dev/null 2>&1; then chflags nouchg scripts/agent-tools/hello.sh 2>/dev/null || :; fi
  rm -f scripts/agent-tools/hello.sh
  git reset -q --hard HEAD
fi

# Begin again with a real identity. Only the throwaway repository is reset.
git rm -qr --cached .attest-it 2>/dev/null || :
rm -rf .attest-it
if [ ! -t 0 ] || [ ! -t 1 ]; then
  printf '%s\n' 'A terminal and a human are required for the presence checks.'
  exit 0
fi
if ! command -v ykman >/dev/null 2>&1; then
  printf '%s\n' 'ykman is unavailable; presence checks skipped.'
  exit 0
fi
printf '\n%s\n' 'Identity creation: choose YubiKey; attest-it uses slot 2, which must already require touch. You may be asked to touch it during creation. Cancel if your slot is not configured for touch, or if another storage provider is selected. No device configuration is performed.'
printf '%s' 'Press Enter to begin, or type skip: '
IFS= read -r answer || exit 0
if [ "$answer" = skip ]; then exit 0; fi
if ! attest-it identity create; then
  printf '%s\n' 'Identity creation did not complete.'
  exit 0
fi
if ! toolfab approve --setup; then
  presence='FAIL: setup rejected the identity or could not configure admission'
  exit 0
fi
git add .claude .attest-it/config.yaml .attest-it/toolfab-admission-signer.json
git commit -qm 'Configure admission' || exit 1
rm -f .attest-it/seals.yaml .attest-it/seals.json
printf '\n%s\n' 'Cancellation check: begin the suite and confirm its ordinary prompt, but do not touch the YubiKey. Cancel the signing prompt using its cancel action; if needed press Ctrl-C to interrupt the suite and return to this script.'
printf '%s' 'Press Enter to begin, or type skip: '
IFS= read -r answer || exit 0
if [ "$answer" != skip ]; then
  trap ':' INT
  attest-it run --suite toolfab-admission || :
  trap 'exit 130' INT
  printf '%s' 'Did you reach the hardware prompt and cancel without touching? Type yes only if observed: '
  IFS= read -r answer || exit 0
  if [ -e .attest-it/seals.yaml ] || [ -e .attest-it/seals.json ]; then
    cancel='FAIL: a seal file was produced'
  elif [ "$answer" = yes ]; then
    cancel='PASS: the hardware prompt was cancelled without a touch and no seal file was produced'
  else
    cancel='SKIPPED: cancellation at the hardware prompt was not observed'
  fi
fi
printf 'No presence: %s\n' "$cancel"
rm -f .attest-it/seals.yaml .attest-it/seals.json .attest-it/attestations.json
printf '\n%s\n' 'Presence check: run the suite again, confirm the ordinary prompt, and touch the YubiKey when requested. Cancel if no hardware prompt appears or if you cannot observe the touch.'
printf '%s' 'Press Enter to begin, or type skip: '
IFS= read -r answer || exit 0
if [ "$answer" != skip ]; then
  if attest-it run --suite toolfab-admission; then
    printf '%s' 'Did you observe and perform the requested touch for this signature? Type yes only if observed: '
    IFS= read -r answer || exit 0
    if [ "$answer" != yes ]; then
      presence='SKIPPED: a per-signature touch was not observed'
    elif attest-it verify toolfab-admission --json > "$work/human-verify.json" 2> "$work/human-verify.err" && node -e 'const x=require(process.argv[1]); process.exit(Array.isArray(x)&&x.some(g=>g.gateId==="toolfab-admission"&&g.state==="VALID")?0:1)' "$work/human-verify.json"; then
      presence='PASS: an observed touch produced a valid admission seal'
    else
      presence='FAIL: the seal did not verify as valid'
      cat "$work/human-verify.err"
    fi
  else
    presence='FAIL: the suite did not produce a seal successfully'
  fi
fi
printf 'Presence: %s\n' "$presence"
