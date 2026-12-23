#!/bin/sh
# Makes this Mac or Linux computer an Orrery node. orrerynode.com/run tells what that is; this file is all it takes.
#
#   curl -fsSL https://orrerynode.com/join.sh | sh
#
# It says each thing before it does it, and does only what is missing here:
#   1. Ollama, which runs the model, unless something on this computer serves one already
#   2. Node.js, which runs the node: the official build, checked against the checksum nodejs.org lists for it
#   3. npx -y orrery-node join
# What you write after `sh -s --` goes to that last command. Nothing runs before the whole file is here.
set -eu

HOME_OF_IT="${ORRERY_HOME:-$HOME/.orrery}"
NODE_FROM=https://nodejs.org/dist/latest-v24.x
MAC_APP=/Applications/Ollama.app

step() { printf '\n%s\n' "$1"; }
stop() { printf '\n%s\n' "$1" >&2; exit 1; }
here() { command -v "$1" >/dev/null 2>&1; }

# The ports orrery-node looks at: Ollama, vLLM, llama.cpp, LM Studio, SGLang.
serves() {
  for port in 11434 8000 8080 1234 30000; do
    if curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$port/v1/models" 2>/dev/null; then return 0; fi
  done
  return 1
}

model_server() {
  if serves; then return; fi
  if [ ! -d "$MAC_APP" ]; then
    if here brew && { [ "$(uname -s)" = Darwin ] || ! here ollama; }; then
      step 'Installing Ollama and starting it: brew install ollama && brew services start ollama'
      brew install ollama
      brew services start ollama
    elif ! here ollama; then
      step 'Installing Ollama with its own installer: curl -fsSL https://ollama.com/install.sh | sh'
      # On a Mac its last step opens the app by name, which macOS may not know yet; below it is opened by its path.
      curl -fsSL https://ollama.com/install.sh | sh || [ -d "$MAC_APP" ] || stop 'Ollama was not installed. Install it from ollama.com and run this again.'
    else
      return
    fi
  fi
  if [ -d "$MAC_APP" ] && ! serves; then
    step "Opening Ollama: open $MAC_APP"
    open "$MAC_APP" || true
  fi
  # It takes a few seconds to come up. When it does not, `join` says how to start it.
  tries=0
  until serves || [ $tries -ge 30 ]; do
    sleep 1
    tries=$((tries + 1))
  done
}

recent() { "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' >/dev/null 2>&1; }

node_js() {
  if here npx && recent node; then return; fi
  if ! recent "$HOME_OF_IT/nodejs/bin/node"; then
    case "$(uname -s)" in
      Darwin) os=darwin ;;
      Linux) os=linux ;;
      *) stop 'This works on a Mac and on Linux. For Windows: irm https://orrerynode.com/join.ps1 | iex' ;;
    esac
    case "$(uname -m)" in
      arm64 | aarch64) arch=arm64 ;;
      x86_64 | amd64) arch=x64 ;;
      *) stop "nodejs.org has no build for this processor ($(uname -m)). Install Node.js 22 or newer and run this again." ;;
    esac
    step "Getting Node.js from nodejs.org into $HOME_OF_IT/nodejs"
    mkdir -p "$HOME_OF_IT"
    chmod 700 "$HOME_OF_IT"
    new=$(mktemp -d "$HOME_OF_IT/nodejs.XXXXXX")
    line=$(curl -fsSL "$NODE_FROM/SHASUMS256.txt" | grep "  node-v[0-9.]*-$os-$arch\.tar\.gz$")
    curl -fL --progress-bar -o "$new/node.tar.gz" "$NODE_FROM/${line##* }"
    if here sha256sum; then sum=$(sha256sum "$new/node.tar.gz"); else sum=$(shasum -a 256 "$new/node.tar.gz"); fi
    if [ "${sum%% *}" != "${line%% *}" ]; then stop "The download is not the file nodejs.org lists. Nothing was installed; it is in $new"; fi
    mkdir "$new/nodejs"
    tar -xzf "$new/node.tar.gz" -C "$new/nodejs" --strip-components 1
    recent "$new/nodejs/bin/node" || stop 'The official Node.js does not run on this system. Install Node.js 22 or newer with its package manager and run this again.'
    rm -rf "$HOME_OF_IT/nodejs"
    mv "$new/nodejs" "$HOME_OF_IT/nodejs"
    rm -r "$new"
  fi
  # This Node.js is not on anybody's PATH, so the node gets a command of its own to be typed with.
  cat >"$HOME_OF_IT/orrery" <<'EOF'
#!/bin/sh
here=$(dirname "$0")
PATH="$here/nodejs/bin:$PATH" ORRERY_AS="$0" exec npx -y orrery-node "$@"
EOF
  chmod 755 "$HOME_OF_IT/orrery"
  PATH="$HOME_OF_IT/nodejs/bin:$PATH"
  ORRERY_AS="$HOME_OF_IT/orrery"
  export PATH ORRERY_AS
}

main() {
  if [ $# -eq 0 ]; then set -- --paid-by orrerynode.com; fi
  here curl || stop 'This needs curl.'
  model_server
  node_js
  step "Starting the node: npx -y orrery-node join $*"
  # Piped into sh, this file is what sh reads; the questions are answered on the terminal.
  if (: </dev/tty) 2>/dev/null; then exec npx -y orrery-node join "$@" </dev/tty; fi
  exec npx -y orrery-node join "$@"
}

main "$@"
