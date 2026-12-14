# Greffark

Inscriptions en ligne pour les concours de tir à l'arc en salle (18 m), avec plan des cibles automatique et export vers [I@nseo](https://ianseo.net).

- Formulaire public : licence, arme, catégorie, blason (40 cm ou trispot quand c'est possible), un ou plusieurs départs.
- Places restantes affichées **par départ et par blason**, calculées à partir des cibles réellement disponibles.
- Liste d'attente automatique : quand une place se libère, le premier archer en attente dont le blason rentre est inscrit et prévenu par email.
- Paiement au greffe : l'appli affiche le montant (tarif jeune U11 à U21, adulte, débutant/découverte) mais n'encaisse rien.
- Lien personnel envoyé par email pour consulter, ajouter ou annuler un départ.
- Mandat du concours généré à partir des paramètres (page `/mandat`, imprimable en A4 ou enregistrable en PDF), avec QR code vers le formulaire.
- Ajout manuel d'archers depuis l'administration (inscription par téléphone ou sur place) : email facultatif, toutes catégories, même inscriptions fermées, avec option pour inscrire sur un départ complet. Une licence déjà inscrite reçoit les départs ajoutés.
- Administration réservée aux comptes Microsoft du club (Entra ID) : tableau de bord, inscrits, plan des cibles imprimable, paramètres, exports Ianseo et CSV, purge des données après le concours.

## Règles de placement

Une cible (butte) est divisée en deux moitiés (gauche : A et C, droite : B et D, tir en AB/CD).

| Blason | Archers | Place |
| --- | --- | --- |
| 80 cm | Classique U11, débutants, découverte | Cible entière, jusqu'à 4 archers sur le même blason, tout à gauche |
| 60 cm | Classique U13 et U15, arc nu U15 et U18 | Cible entière, jusqu'à 4 archers sur le même blason, à droite des 80 cm |
| 40 cm | Classique U18 à S3, arc nu U21 à S3 | Une moitié = 2 blasons |
| Trispot classique | Les mêmes que le 40 cm, s'ils le choisissent | Une moitié = 2 trispots, à droite des 40 cm |
| Trispot poulies | Tous les arcs à poulies | Une moitié = 2 trispots, tout à droite |

Une moitié de cible ne mélange jamais 40 cm et trispot, donc il y a au plus une cible mixte (40 cm à gauche, trispot à droite). Un départ est complet pour un blason quand
`cibles 80 + cibles 60 + ⌈(moitiés 40 + moitiés trispot) / 2⌉` dépasserait le nombre de cibles du départ.

Pour le plan des cibles :

- en priorité, aucune cible ne doit avoir uniquement des archers d'un même club (ni un archer seul) ; les cibles où c'est impossible sont signalées (pas assez d'archers d'autres clubs avec ce blason) ;
- les cibles sont remplies jusqu'à 4 archers (15 cibles = 60 archers par départ), avec au moins 2 archers par cible pour la marque et la contre-marque, et le moins de cibles possible ;
- les archers sont répartis équitablement dans chaque zone de blason ;
- les passages AB et CD ont le même nombre d'archers à un près sur tout le départ : sur une cible incomplète, les places sont réparties entre AB et CD ;
- les cibles occupées sont regroupées à droite : les cibles vides sont à gauche.

Les codes de catégories et de blasons suivent le module « Règlement français » d'Ianseo (`Modules/Sets/FR`).

## Mandat

La page `/mandat` reprend la mise en page d'un mandat de club et se remplit avec Administration ⇒ Paramètres :

- en-tête : logo du club, club organisateur, nom du concours, dates, logo à droite (ex : CRJ) ;
- invitation avec le lieu et un lien vers les coordonnées GPS, arbitres, encart mis en avant ;
- tableau des départs : jour, ouverture du greffe, échauffement, début des tirs, remise des résultats ;
- tarifs (la tranche jeune suit les catégories ouvertes, ex : U13 à U21 quand U11 est fermé), lien et QR code vers le formulaire, date limite avec le jour de la semaine calculé ;
- informations, récompenses, moyens de paiement, nombre d'archers par départ (4 par cible), formule de fin, logos des partenaires ;
- fiche d'inscription des équipes sur une page à part, si des équipes sont renseignées.

Dans les textes, `**texte**` met en gras. Le bouton « Imprimer ou enregistrer en PDF » produit le document à diffuser.

Les catégories décochées dans les paramètres disparaissent du formulaire et sont refusées à l'inscription. Après la date limite, les inscriptions se ferment automatiquement (heure de Paris).

## Développement

Prérequis : Node 22 et une base Postgres (par exemple `docker compose up db`).

```sh
cp .env.example .env
npm install
npm run dev
```

- Formulaire : http://localhost:5173
- Administration : http://localhost:5173/admin (mot de passe `ADMIN_PASSWORD` tant que `OIDC_ISSUER` est vide)

Sans `SMTP_URL`, les emails sont affichés dans la console du serveur.

```sh
npm test            # tests unitaires et d'intégration (Postgres en mémoire avec PGlite)
npm run typecheck
npm run build       # client dans dist/client, serveur dans dist/server
npm run db:generate # nouvelle migration après une modification de src/server/db/schema.ts
```

Les migrations sont appliquées automatiquement au démarrage du serveur.

## Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion Postgres |
| `ADMIN_PASSWORD` | Mot de passe de l'administration, utilisé seulement si la connexion Microsoft n'est pas configurée (développement) |
| `OIDC_ISSUER` | Connexion Microsoft Entra ID : `https://login.microsoftonline.com/<id-du-tenant>/v2.0` |
| `OIDC_CLIENT_ID` | ID d'application (client) de l'inscription d'application Entra ID |
| `OIDC_CLIENT_SECRET` | Secret client de cette application |
| `ADMIN_EMAILS` | Comptes autorisés à administrer, séparés par des virgules |
| `SESSION_SECRET` | Clé de signature du cookie d'administration (longue chaîne aléatoire) |
| `PUBLIC_URL` | Adresse publique du site, utilisée dans les liens des emails |
| `SMTP_URL` | Serveur d'envoi, ex. `smtps://utilisateur:motdepasse@smtp.example.org:465` |
| `MAIL_FROM` | Expéditeur des emails, ex. `Concours <inscriptions@monclub.fr>` |
| `PORT` | Port d'écoute (3000 par défaut) |

## Connexion à l'administration avec Microsoft Entra ID

Quand `OIDC_ISSUER` est renseigné, l'administration se fait uniquement avec un compte Microsoft du club, et seuls les emails listés dans `ADMIN_EMAILS` sont acceptés (sans tenir compte de la casse).

1. Portail Azure ⇒ Microsoft Entra ID ⇒ Inscriptions d'applications ⇒ Nouvelle inscription.
   - Nom : Greffark. Types de comptes : « Comptes dans cet annuaire organisationnel uniquement ».
   - URI de redirection : plateforme **Web**, `https://<adresse-publique>/api/admin/oidc/callback`.
2. Noter l'**ID d'application (client)** ⇒ `OIDC_CLIENT_ID`, et l'**ID de l'annuaire (tenant)** ⇒ `OIDC_ISSUER=https://login.microsoftonline.com/<id-du-tenant>/v2.0`.
3. Certificats et secrets ⇒ Nouveau secret client ⇒ `OIDC_CLIENT_SECRET`. Noter sa date d'expiration.
4. Renseigner `ADMIN_EMAILS`, par exemple `presidente@monclub.fr,tresorier@monclub.fr`.

L'email est lu dans la revendication `email` du jeton, ou à défaut dans `preferred_username` (l'identifiant de connexion du compte).
Pour un test local, ajouter aussi `http://localhost:5173/api/admin/oidc/callback` comme URI de redirection.

## Import dans Ianseo

1. Créer le concours dans Ianseo : règlement français, type Salle 18 m, sous-type Sélectif.
2. Charger la base des licenciés FFTA (Participants ⇒ mise à jour des tables) : Ianseo complète les clubs et dates de naissance depuis la licence.
3. Administration Greffark ⇒ Exports ⇒ « Télécharger le fichier Ianseo ».
4. Ianseo ⇒ Participants ⇒ Synchronisation ⇒ Chargement de liste : coller le contenu du fichier, puis « Load Athletes ».
5. Vérifier le compte rendu (lignes refusées, anomalies).

Le fichier contient :

- une ligne `##SESSION##` par départ, qui crée le départ dans Ianseo avec son nombre de cibles et 4 archers par cible ;
- une ligne par inscription : `licence, départ, arme, catégorie, cible` (ex. `12B`), donc le plan des cibles est déjà fait ;
- une ligne `##TARGET##` par inscription en trispot classique, qui sélectionne ce blason. La directive d'Ianseo ne met à jour qu'une inscription par ligne : un archer inscrit sur deux départs a donc deux lignes.

Un archer inscrit sur deux départs apparaît deux fois, une fois par départ. Sans base FFTA chargée, Ianseo garde les noms du fichier mais pas le club.
Pour réimporter une liste mise à jour, cocher l'option d'écrasement des archers existants dans Ianseo.

Testé avec Ianseo 2025-02-10 : départs, cibles et blasons (40 cm, 60 cm, 80 cm, débutant, trispot classique et poulies) arrivent correctement.

Le paiement se pointe au greffe dans Ianseo : Participants ⇒ Accréditation ⇒ Gestion des tarifs / État des paiements.

## Déploiement sur Azure

### Le plus simple : le script, depuis Azure Cloud Shell

Ouvrir https://shell.azure.com (Bash), puis :

```sh
curl -fsSL https://raw.githubusercontent.com/JulienUsson/greffark/main/scripts/deploy-azure.sh -o deploy-azure.sh
bash deploy-azure.sh
```

En une dizaine de minutes, le script crée dans la région France Central un groupe de ressources `greffark`, une base PostgreSQL (plus petite taille) et l'application dans Azure Container Apps. Il affiche ensuite l'adresse du site et le mot de passe d'administration.
Les mots de passe sont gardés dans `~/greffark-azure.env` (dans Cloud Shell). Relancer le script met Greffark à jour avec la dernière image.
Variables possibles : `LOCATION`, `RG`, `IMAGE`.

Le script démarre sans emails (ils sont écrits dans les journaux) et avec le mot de passe d'administration : ajouter ensuite `SMTP_URL`, `MAIL_FROM` et la connexion Microsoft (voir plus haut) avec `az containerapp update`.

Pour tout supprimer : `az group delete -n greffark`.

### Domaine, connexion Microsoft et emails

Une fois l'application déployée, toujours dans Cloud Shell :

```sh
curl -fsSL https://raw.githubusercontent.com/JulienUsson/greffark/main/scripts/azure-domaine.sh -o azure-domaine.sh
bash azure-domaine.sh
```

Le script demande le nom de domaine du site (ex : `arclubland.usson.dev`) et les emails autorisés à l'administration, puis :

1. crée l'application Entra ID « Greffark » (connexion Microsoft à l'administration, et identifiant SMTP) ;
2. crée Azure Communication Services Email avec ce domaine comme domaine d'envoi (données en France) ;
3. **affiche les enregistrements DNS à ajouter** : un A vers l'IP de l'environnement, un TXT `asuid` pour le site, et les TXT/CNAME de vérification, SPF et DKIM pour les emails (plus un DMARC conseillé). Un enregistrement A plutôt qu'un CNAME permet au même nom de porter les TXT des emails ;
4. attend que vous les ayez ajoutés, vérifie le domaine d'envoi et crée l'expéditeur `inscriptions@<domaine>` ;
5. rattache le domaine au site avec un certificat HTTPS géré par Azure ;
6. règle Greffark : `OIDC_*`, `ADMIN_EMAILS`, `SMTP_URL` (avec `?authMethod=LOGIN`, exigé par Azure), `MAIL_FROM`, `PUBLIC_URL`.

Variables possibles : `DOMAIN`, `ADMIN_EMAILS`, `SENDER` (par défaut `inscriptions`), `SENDER_NAME`.

### En détail

L'appli est un seul conteneur Docker (port 3000) avec une base Postgres. À chaque push sur `main`, la CI publie l'image `ghcr.io/<propriétaire>/greffark:latest`.

Ressources conseillées, dans la région **France Central** pour garder les données en France :

- **Azure Database for PostgreSQL – serveur flexible**, plus petite taille (Burstable B1ms), base `greffark`.
- **Azure Container Apps** avec l'image ci-dessus, entrée HTTP externe sur le port 3000, 1 réplique minimum pendant la période d'inscription.
- **Azure Communication Services – Email** pour les emails, utilisé en SMTP (`smtp.azurecomm.net`, port 587) via `SMTP_URL`.

Exemple avec la CLI `az` (à adapter : noms, mots de passe, image) :

```sh
az group create -n greffark -l francecentral
az postgres flexible-server create -g greffark -n greffark-db -l francecentral \
  --tier Burstable --sku-name Standard_B1ms --storage-size 32 \
  --admin-user greffark --admin-password '<mot-de-passe>' --public-access 0.0.0.0
az postgres flexible-server db create -g greffark -s greffark-db -d greffark
az containerapp env create -g greffark -n greffark-env -l francecentral
az containerapp create -g greffark -n greffark --environment greffark-env \
  --image ghcr.io/<propriétaire>/greffark:latest --target-port 3000 --ingress external \
  --min-replicas 1 --max-replicas 1 \
  --secrets db-url='postgres://greffark:<mot-de-passe>@greffark-db.postgres.database.azure.com:5432/greffark?sslmode=require' \
            oidc-secret='<secret-client-entra>' session-secret='<chaine-aleatoire>' smtp-url='<url-smtp>' \
  --env-vars DATABASE_URL=secretref:db-url OIDC_CLIENT_SECRET=secretref:oidc-secret \
             OIDC_ISSUER=https://login.microsoftonline.com/<id-du-tenant>/v2.0 OIDC_CLIENT_ID=<id-application> \
             ADMIN_EMAILS=presidente@monclub.fr,tresorier@monclub.fr \
             SESSION_SECRET=secretref:session-secret SMTP_URL=secretref:smtp-url \
             PUBLIC_URL=https://<adresse-publique> MAIL_FROM='Concours <inscriptions@monclub.fr>'
```

Si l'image GHCR est privée, ajouter les identifiants du registre (`--registry-server ghcr.io --registry-username … --registry-password …`) ou rendre le paquet public.

## Après le concours

Administration ⇒ Exports ⇒ « Supprimer toutes les inscriptions » efface les données personnelles des archers. Pensez aussi à arrêter ou supprimer les ressources Azure.

## Licence

MIT
