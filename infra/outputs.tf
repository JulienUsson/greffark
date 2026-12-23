output "url" {
  value       = local.public_url
  description = "Adresse publique de Greffark."
}

output "azure_url" {
  value       = "https://${local.azure_fqdn}"
  description = "Adresse fournie par Azure, utilisable avant le domaine."
}

output "dns_records" {
  description = "Enregistrements à ajouter dans la zone DNS du domaine (OVH), avant de passer dns_ready à true."
  value = concat(
    [
      { type = "A", name = var.domain, value = azurerm_container_app_environment.main.static_ip_address },
      { type = "TXT", name = "asuid.${var.domain}", value = try(nonsensitive(azurerm_container_app.greffark[0].custom_domain_verification_id), "inchangé (application en pause)") },
    ],
    [
      for key in ["domain", "spf", "dkim", "dkim2"] : {
        type  = azurerm_email_communication_service_domain.main.verification_records[0][key][0].type
        name  = azurerm_email_communication_service_domain.main.verification_records[0][key][0].name
        value = azurerm_email_communication_service_domain.main.verification_records[0][key][0].value
      }
    ],
    [
      { type = "TXT", name = "_dmarc.${var.domain}", value = "v=DMARC1; p=none" },
    ],
  )
}
