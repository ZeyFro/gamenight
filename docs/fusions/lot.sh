#!/usr/bin/env bash
# lot.sh <1-8> <répétition> [main] : prépare en local la branche claude/fusion-<n>, sans rien pousser.
# <répétition> : commit « Merge lot 8 », écrit en haut de la PR #1180. Voir docs/PLAN_FUSIONS.md pour la suite.
# Chaque merge commit est refait avec les deux vrais parents (la branche du lot, la tête de la PR) et le
# contenu exact essayé pendant la répétition. Au moindre écart, le script s'arrête sans rien créer.
set -euo pipefail
n=$1; rep=$2; main=${3:-origin/main}; stop() { echo "ARRÊT : $*" >&2; exit 1; }
[[ $n =~ ^[1-8]$ ]] || stop "lot 1 à 8"
fin=$(git rev-parse --verify "$rep~$((8 - n))^{commit}") # répétition : main juste après ce lot
[ "$(git log -1 --format=%s "$fin")" = "Merge lot $n" ] || stop "répétition illisible"
avant=$(git rev-parse "$fin^1"); lot=$(git rev-parse "$fin^2"); main=$(git rev-parse --verify "$main^{commit}")
git diff --quiet "$avant" "$main" || { git diff --stat "$avant" "$main"; stop "main n'est pas dans l'état répété"; }
pos=$main
tetes=" $(git for-each-ref --format='%(objectname)' refs/remotes/origin | tr '\n' ' ')"
while read -r c; do
  parents=("$pos"); read -r -a p <<<"$(git log -1 --format=%P "$c")"
  if [ "${#p[@]}" = 2 ]; then
    [[ $tetes == *" ${p[1]} "* ]] || stop "tête changée depuis la répétition : $(git log -1 --format=%s "$c")"
    parents+=("${p[1]}")
  fi
  pos=$(git log -1 --format=%B "$c" | git commit-tree "$c^{tree}" $(printf -- '-p %s ' "${parents[@]}"))
done < <(git rev-list --reverse --first-parent "$avant..$lot")
git diff --quiet "$pos" "$lot" || stop "contenu différent de la répétition"
git branch "claude/fusion-$n" "$pos"
echo "claude/fusion-$n prête : $(git rev-list --first-parent --merges --count "$main..$pos") PR, contenu identique à la répétition"
