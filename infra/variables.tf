variable "resource_group_name" {
  type        = string
  default     = "greffark"
  description = "Groupe de ressources créé par bootstrap.sh, dans lequel GitHub Actions a les droits."
}

variable "postgres_location" {
  type        = string
  default     = null
  description = "Région de la base PostgreSQL, si la taille B1ms n'est pas disponible dans celle du groupe de ressources pour cet abonnement."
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

variable "paused" {
  type        = bool
  default     = false
  description = "Met Greffark en pause : supprime la base PostgreSQL (et toutes ses données) et l'application, pour ne plus rien payer. Repasser à false recrée tout, vide."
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

variable "import_app" {
  description = "Reprend dans l'état une application Container Apps restée côté Azure après une création échouée."
  type        = bool
  default     = false
}
