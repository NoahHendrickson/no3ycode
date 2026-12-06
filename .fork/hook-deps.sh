# Sourced by .vite-hooks/pre-commit and pre-push, which git runs from the worktree root. Every
# worktree runs them (core.hooksPath=.vite-hooks), including ones whose setup never installed.
export PATH="$PWD/node_modules/.bin:$PATH"
# node_modules/.bin/vp runs on whatever node is on PATH; the global vp runs the Node package.json pins.
vp_home="${VP_HOME:-$HOME/.vite-plus}"
[ -x "$vp_home/bin/vp" ] && export PATH="$vp_home/bin:$PATH"
if [ ! -d node_modules/vite-plus ]; then
  if [ -f .t3/setup-running ]; then
    echo "no3y: worktree setup is still installing dependencies. Wait for it, then try again." >&2
  else
    echo "no3y: dependencies aren't installed in this worktree, so the git hook checks can't run. Run \`vp i\`, then try again." >&2
  fi
  exit 1
fi
