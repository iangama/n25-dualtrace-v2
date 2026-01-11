#!/usr/bin/env bash
set -euo pipefail

BASE="${BASE:-http://localhost:8880}"

c() { curl -fsS --connect-timeout 2 --max-time 6 "$@"; }

echo "==[0] containers =="
docker compose ps

echo
echo "==[1] web / =="
c "$BASE/" >/dev/null
echo "OK"

echo
echo "==[2] core list claims =="
c "$BASE/api/core/claims" >/tmp/core_claims.json
echo "OK (bytes=$(wc -c </tmp/core_claims.json))"

echo
echo "==[3] core CREATE claim =="
CLAIM_ID=$(c -X POST "$BASE/api/core/claims" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Smoke N25 V2","body":"Hipótese para smoke test completo do N25 V2."}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).claimId')
echo "CLAIM_ID=$CLAIM_ID"

echo
echo "==[4] core ADD evidence =="
c -X POST "$BASE/api/core/claims/$CLAIM_ID/evidences" \
  -H 'Content-Type: application/json' \
  -d '{"kind":"link","source":"https://example.com","note":"smoke evidence","weight":2}' >/dev/null
echo "OK"

echo
echo "==[5] core ADD conflict =="
c -X POST "$BASE/api/core/claims/$CLAIM_ID/conflicts" \
  -H 'Content-Type: application/json' \
  -d '{"description":"smoke conflict"}' >/dev/null
echo "OK"

echo
echo "==[6] core TIMELINE =="
c "$BASE/api/core/claims/$CLAIM_ID/timeline" | node -pe '
const j=JSON.parse(require("fs").readFileSync(0,"utf8"));
if(!j.snapshots || j.snapshots.length < 2) process.exit(1);
console.log("snapshots:", j.snapshots.length);
'
echo "OK"

echo
echo "==[7] social VIEW =="
c -X POST "$BASE/api/social/claims/$CLAIM_ID/view" >/dev/null
echo "OK"

echo
echo "==[8] social COMMENT =="
COMMENT_ID=$(c -X POST "$BASE/api/social/claims/$CLAIM_ID/comments" \
  -H 'Content-Type: application/json' \
  -d '{"author":"smoke","body":"comentário social de smoke"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
echo "COMMENT_ID=$COMMENT_ID"

echo
echo "==[9] social REACTION =="
c -X POST "$BASE/api/social/comments/$COMMENT_ID/reactions" \
  -H 'Content-Type: application/json' \
  -d '{"kind":"like"}' >/dev/null
echo "OK"

echo
echo "==[10] social SUMMARY =="
c "$BASE/api/social/claims/$CLAIM_ID/summary" | node -pe '
const j=JSON.parse(require("fs").readFileSync(0,"utf8"));
if(typeof j.socialScore !== "number") process.exit(1);
console.log("socialScore:", j.socialScore, "views:", j.views, "comments:", j.commentsCount);
'
echo "OK"

echo
echo "==[11] social COMMENTS list =="
c "$BASE/api/social/claims/$CLAIM_ID/comments" | node -pe '
const j=JSON.parse(require("fs").readFileSync(0,"utf8"));
if(!j.comments || j.comments.length < 1) process.exit(1);
console.log("comments:", j.comments.length);
'
echo "OK"

echo
echo "==[12] metrics direct (containers) =="
docker compose exec -T core-api node -e "require('http').get('http://localhost:3001/metrics',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
docker compose exec -T social-api node -e "require('http').get('http://localhost:3002/metrics',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
echo "OK"

echo
echo "==[13] prom/grafana routing =="
c "$BASE/prometheus" -o /dev/null
c "$BASE/grafana" -o /dev/null
echo "OK"

echo
echo "==============================="
echo "ALL SMOKES PASSED — N25 V2 OK"
echo "==============================="
