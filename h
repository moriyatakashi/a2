#!/usr/bin/env bash
# 本谷（沢のデプロイを GitHub Actions に移す）の下ごしらえ。Cloud Shell で1回だけ使う。
# 中身は ks/hondani-1/setup_wif.sh（こま作）に、使う人の手間を減らす包みを足したもの。鍵や UID は入っていない。
#   bash hondani.sh check   … 読むだけ（何も変えない）
#   bash hondani.sh plan    … 流すコマンドを表示するだけ（何も変えない）
#   bash hondani.sh apply   … 本当に作る（Takashi さんの OK のあとだけ）
set -euo pipefail
mode="${1:-check}"
project=sawa-roreki
region=asia-northeast2
pool=sawa-b1-deploy
provider=github
sa=sawa-deploy
email="$sa@$project.iam.gserviceaccount.com"
gcloud config set project "$project" >/dev/null 2>&1

targets() {
  for f in sawa-read sawa-task sawa-owner-tasks sawa-owner-se; do
    gcloud functions describe "$f" --gen2 --region "$region" \
      --format='value(serviceConfig.serviceAccountEmail,buildConfig.serviceAccount)' | tr '\t' '\n'
  done | sed 's#^projects/[^/]*/serviceAccounts/##' | grep -E '@.+\.gserviceaccount\.com$' | sort -u
}

if [[ "$mode" == check ]]; then
  echo "== 関数と実行アカウント"
  gcloud functions list --regions "$region" --format='table(name.basename(),state,serviceConfig.serviceAccountEmail)'
  echo "== 使ってよい、を付ける相手（予定）"
  targets
  echo "== 入口（WIF）がもうあるか"
  gcloud iam workload-identity-pools describe "$pool" --location=global --format='value(name)' 2>/dev/null || echo "まだ無い"
  echo "== デプロイ係がもうあるか"
  gcloud iam service-accounts describe "$email" --format='value(email)' 2>/dev/null || echo "まだ無い"
  echo "check おわり（何も変えていません）"
  exit 0
fi
case "$mode" in plan) APPLY=0 ;; apply) APPLY=1 ;; *) echo "check・plan・apply のどれか"; exit 2 ;; esac

mapfile -t list < <(targets)
[[ ${#list[@]} -gt 0 ]] || { echo "相手のアカウントが見つかりません。ここで止めます。"; exit 2; }
if [[ "$APPLY" == 1 ]]; then
  number=$(gcloud projects describe "$project" --format='value(projectNumber)')
  [[ "$number" =~ ^[0-9]+$ ]]
else
  number=PROJECT_NUMBER
fi
run() { if [[ "$APPLY" == 1 ]]; then "$@"; else printf '%q ' "$@"; echo; fi; }
base="projects/$number/locations/global/workloadIdentityPools/$pool"
condition="assertion.repository=='moriyatakashi/b1' && assertion.ref=='refs/heads/main'"
run gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='sawa b1 deploy'
run gcloud iam workload-identity-pools providers create-oidc "$provider" --project="$project" \
  --location=global --workload-identity-pool="$pool" --display-name='b1 main' \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping='google.subject=assertion.sub,attribute.repository=assertion.repository' \
  --attribute-condition="$condition"
run gcloud iam service-accounts create "$sa" --project="$project"
run gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" \
  --member="principalSet://iam.googleapis.com/$base/attribute.repository/moriyatakashi/b1" \
  --role=roles/iam.workloadIdentityUser --condition=None
member="serviceAccount:$email"
run gcloud projects add-iam-policy-binding "$project" --member="$member" --role=roles/cloudfunctions.developer --condition=None
for target in "${list[@]}"; do
  run gcloud iam service-accounts add-iam-policy-binding "$target" --project="$project" \
    --member="$member" --role=roles/iam.serviceAccountUser --condition=None
done
echo "== b1 の Actions の変数に入れる2つ（鍵ではありません）"
printf 'SAWA_WIF_PROVIDER=%s/providers/%s\nSAWA_WIF_SERVICE_ACCOUNT=%s\n' "$base" "$provider" "$email"
echo "$mode おわり"
