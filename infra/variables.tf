variable "resource_group_name" {
  type        = string
  default     = "greffark"
  description = "Groupe de ressources créé par bootstrap.sh, dans lequel GitHub Actions a les droits."
}

variable "domain" {
  type        = string
  description = "Nom de domaine du site et de l'envoi des emails (ex : arclubland.usson.dev)."
}

variable "dns_ready" {
  type        = bool
  default     = false
  description = "Passer à true une fois les enregistrements DNS affichés par `dns_records` ajoutés."
}

variable "admin_emails" {
  type        = string
  sensitive   = true
  description = "Comptes Microsoft autorisés à l'administration, séparés par des virgules."
}

variable "image" {
  type        = string
  default     = "ghcr.io/julienusson/greffark:latest"
  description = "Image Docker de Greffark à déployer."
}

variable "sender_username" {
  type        = string
  default     = "inscriptions"
  description = "Partie avant @ de l'adresse d'envoi des emails."
}

variable "sender_display_name" {
  type        = string
  default     = "Inscriptions"
  description = "Nom affiché comme expéditeur des emails."
}
