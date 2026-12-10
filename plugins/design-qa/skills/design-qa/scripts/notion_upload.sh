#!/usr/bin/env bash
# Upload local images to Notion after creating upload slots with the Notion MCP `notion-create-file-upload` tool.
#
# Usage: notion_upload.sh <manifest.txt>
# manifest.txt — one line per file, either:
#   <token> <local file path>                 (short form: the upload URL is read from the token)
#   <upload_url> <token> <local file path>    (old form)
# <token> = the authorization header value without "Bearer ". Uploads run in parallel.
# Prints "<http status> <file> <file_upload_id>" per line. Use `file-upload://<file_upload_id>` as the image src.
set -uo pipefail
up() {
  local url="$1" token="$2" file="$3"
  if [ -z "$url" ]; then
    local id; id=$(python3 -c 'import sys,base64,json;p=sys.argv[1].split(".")[0];print(json.loads(base64.b64decode(p+"="*(-len(p)%4)))["fileUploadId"])' "$token")
    url="https://api.notion.com/v1/mcp/file_uploads/$id/send"
  fi
  local body code fid
  body=$(curl -s -w '\n%{http_code}' -X POST "$url" -H "authorization: Bearer $token" -F "file=@${file};type=image/png")
  code=$(printf '%s' "$body" | tail -n1)
  fid=$(printf '%s' "$body" | sed -n 's/.*"file_upload_id":"\([^"]*\)".*/\1/p' | head -n1)
  echo "$code $file $fid"
}
while read -r a b c; do
  [ -z "${a:-}" ] && continue
  if [ -z "${c:-}" ]; then up "" "$a" "$b" & else up "$a" "$b" "$c" & fi
done < "$1"
wait
