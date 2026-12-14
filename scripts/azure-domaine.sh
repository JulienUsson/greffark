#!/usr/bin/env bash
set -euo pipefail

RG="${RG:-greffark}"
STATE="${STATE:-$HOME/greffark-azure.env}"
if [ -f "$STATE" ]; then
  # shellcheck disable=SC1090
  source "$STATE"
fi

DOMAIN="${DOMAIN:-}"
if [ -z "$DOMAIN" ]; then
  read -r -p "Nom de domaine du site (ex : arclubland.usson.dev) : " DOMAIN
fi
DOMAIN="$(echo "$DOMAIN" | tr '[:upper:]' '[:lower:]')"
SENDER="${SENDER:-inscriptions}"
SENDER_NAME="${SENDER_NAME:-Inscriptions}"
if [ -z "${ADMIN_EMAILS:-}" ]; then
  DEFAULT_EMAIL="$(az ad signed-in-user show --query "mail || userPrincipalName" -o tsv 2> /dev/null || true)"
  read -r -p "Emails autorisés à l'administration, séparés par des virgules [$DEFAULT_EMAIL] : " ADMIN_EMAILS
  ADMIN_EMAILS="${ADMIN_EMAILS:-$DEFAULT_EMAIL}"
fi

save() {
  (
    umask 077
    {
      grep -v -E '^(DOMAIN|ADMIN_EMAILS|APP_ID|APP_SECRET)=' "$STATE" 2> /dev/null || true
      echo "DOMAIN=$DOMAIN"
      echo "ADMIN_EMAILS=$ADMIN_EMAILS"
      echo "APP_ID=${APP_ID:-}"
      echo "APP_SECRET=${APP_SECRET:-}"
    } > "$STATE.tmp"
    mv "$STATE.tmp" "$STATE"
  )
}

az config set extension.use_dynamic_install=yes_without_prompt > /dev/null
az provider register --namespace Microsoft.Communication --wait > /dev/null
TENANT="$(az account show --query tenantId -o tsv)"
FQDN="$(az containerapp show -g "$RG" -n greffark --query properties.configuration.ingress.fqdn -o tsv)"
STATIC_IP="$(az containerapp env show -g "$RG" -n greffark-env --query properties.staticIp -o tsv)"
ASUID="$(az containerapp show -g "$RG" -n greffark --query properties.customDomainVerificationId -o tsv)"

echo "1/6 Application Entra ID (connexion Microsoft et envoi des emails)"
if [ -z "${APP_ID:-}" ]; then
  APP_ID="$(az ad app create --display-name Greffark --sign-in-audience AzureADMyOrg \
    --web-redirect-uris "https://$DOMAIN/api/admin/oidc/callback" "https://$FQDN/api/admin/oidc/callback" \
    --query appId -o tsv)"
  APP_SECRET="$(az ad app credential reset --id "$APP_ID" --display-name greffark --years 2 --query password -o tsv)"
  az ad sp create --id "$APP_ID" -o none 2> /dev/null || true
  save
fi
SP_ID="$(az ad sp show --id "$APP_ID" --query id -o tsv)"

echo "2/6 Service d'emails et domaine $DOMAIN"
if ! az communication email show -g "$RG" -n greffark-email -o none 2> /dev/null; then
  az communication email create -g "$RG" -n greffark-email --location global --data-location France -o none
fi
if ! az communication email domain show -g "$RG" --email-service-name greffark-email --domain-name "$DOMAIN" -o none 2> /dev/null; then
  az communication email domain create -g "$RG" --email-service-name greffark-email --domain-name "$DOMAIN" \
    --location global --domain-management CustomerManaged -o none
fi
EMAIL_DOMAIN_ID="$(az communication email domain show -g "$RG" --email-service-name greffark-email --domain-name "$DOMAIN" --query id -o tsv)"
if ! az communication show -g "$RG" -n greffark-acs -o none 2> /dev/null; then
  az communication create -g "$RG" -n greffark-acs --location global --data-location France -o none
fi
ACS_ID="$(az communication show -g "$RG" -n greffark-acs --query id -o tsv)"
az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
  --role Contributor --scope "$ACS_ID" -o none 2> /dev/null || true

echo "3/6 Enregistrements DNS à ajouter dans la zone de votre domaine"
echo
printf '%-6s %-60s %s\n' "Type" "Nom" "Valeur"
printf '%-6s %-60s %s\n' "A" "$DOMAIN" "$STATIC_IP"
printf '%-6s %-60s %s\n' "TXT" "asuid.$DOMAIN" "$ASUID"
az communication email domain show -g "$RG" --email-service-name greffark-email --domain-name "$DOMAIN" \
  --query "verificationRecords.[Domain, SPF, DKIM, DKIM2][].[type, name, value]" -o tsv \
  | while IFS=$'\t' read -r type name value; do
    case "$name" in
      *"$DOMAIN") fqdn="$name" ;;
      @ | "") fqdn="$DOMAIN" ;;
      *) fqdn="$name.$DOMAIN" ;;
    esac
    printf '%-6s %-60s %s\n' "$type" "$fqdn" "$value"
  done
printf '%-6s %-60s %s\n' "TXT" "_dmarc.$DOMAIN" "v=DMARC1; p=none"
echo
echo "Les deux TXT sur $DOMAIN (vérification et SPF) sont deux enregistrements séparés."
read -r -p "Appuyez sur Entrée une fois les enregistrements ajoutés (la propagation peut prendre quelques minutes)… " _

echo "4/6 Vérification du domaine d'envoi"
for kind in Domain SPF DKIM DKIM2; do
  az communication email domain initiate-verification -g "$RG" --email-service-name greffark-email \
    --domain-name "$DOMAIN" --verification-type "$kind" -o none 2> /dev/null || true
done
for _ in $(seq 1 60); do
  STATES="$(az communication email domain show -g "$RG" --email-service-name greffark-email --domain-name "$DOMAIN" \
    --query "[verificationStates.Domain.status, verificationStates.SPF.status, verificationStates.DKIM.status, verificationStates.DKIM2.status]" -o tsv | tr '\n\t' '  ')"
  echo "   Domaine, SPF, DKIM, DKIM2 : $STATES"
  if [ "$(echo "$STATES" | tr ' ' '\n' | grep -c '^Verified$')" = 4 ]; then break; fi
  sleep 20
done
az communication email domain sender-username create -g "$RG" --email-service-name greffark-email \
  --domain-name "$DOMAIN" --sender-username "$SENDER" --username "$SENDER" --display-name "$SENDER_NAME" -o none 2> /dev/null || true
az communication update -g "$RG" -n greffark-acs --linked-domains "$EMAIL_DOMAIN_ID" -o none

echo "5/6 Domaine du site et certificat HTTPS (quelques minutes)"
az containerapp hostname add -g "$RG" -n greffark --hostname "$DOMAIN" -o none 2> /dev/null || true
az containerapp hostname bind -g "$RG" -n greffark --environment greffark-env --hostname "$DOMAIN" --validation-method HTTP -o none

echo "6/6 Réglages de Greffark"
SMTP_USER="greffark-acs.$APP_ID.$TENANT"
SMTP_URL="smtp://$SMTP_USER:$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$APP_SECRET")@smtp.azurecomm.net:587?authMethod=LOGIN"
az containerapp secret set -g "$RG" -n greffark --secrets oidc-secret="$APP_SECRET" smtp-url="$SMTP_URL" -o none
az containerapp update -g "$RG" -n greffark --set-env-vars \
  OIDC_ISSUER="https://login.microsoftonline.com/$TENANT/v2.0" OIDC_CLIENT_ID="$APP_ID" \
  OIDC_CLIENT_SECRET=secretref:oidc-secret ADMIN_EMAILS="$ADMIN_EMAILS" \
  SMTP_URL=secretref:smtp-url MAIL_FROM="$SENDER_NAME <$SENDER@$DOMAIN>" PUBLIC_URL="https://$DOMAIN" -o none

echo
echo "Greffark : https://$DOMAIN"
echo "Administration (compte Microsoft) : https://$DOMAIN/admin — comptes autorisés : $ADMIN_EMAILS"
echo "Emails envoyés depuis : $SENDER@$DOMAIN"
