# Greffark

Inscriptions en ligne pour les concours de tir à l'arc en salle (18 m), avec plan des cibles automatique et export vers [I@nseo](https://ianseo.net).

- Plusieurs concours : chaque concours a sa page (`/c/<adresse>`), ses départs, ses inscrits, son mandat et ses logos. Un nouveau concours peut reprendre les paramètres d'un précédent.
- Historique : un concours archivé garde ses statistiques (inscrits par départ, arme, catégorie et club) sans aucune donnée personnelle, visibles sur la page d'accueil.
- Formulaire public : licence, arme, catégorie, blason (40 cm ou trispot quand c'est possible), un ou plusieurs départs.
- Inscriptions groupées : famille, entraîneur ou club inscrivent plusieurs archers dans le même formulaire, avec une seule adresse email et un récapitulatif unique (lien personnel de chaque archer, montant total).
- Places restantes affichées **par départ et par blason**, calculées à partir des cibles réellement disponibles.
- Liste d'attente avec confirmation : quand une place se libère, elle est réservée au premier archer en attente dont le blason rentre, qui reçoit un email pour la confirmer ou la refuser depuis sa page d'inscription. Sans réponse dans le délai (48 h par défaut, réglable dans les paramètres du concours : 12, 24, 48 ou 72 h), elle passe à l'archer suivant et le premier est prévenu. Une place réservée compte dans la capacité du départ mais n'apparaît pas sur le plan avant d'être confirmée. Si le délai dépasse le début du concours, ou si le réglage est sur « Inscrire automatiquement le suivant », l'archer est inscrit directement, comme avant.
- Validation manuelle près du concours : à partir de la veille (réglable dans les paramètres : jamais, le jour même, la veille, 2, 3 ou 7 jours avant), les nouvelles inscriptions du formulaire, les départs ajoutés depuis le lien personnel et les places libérées sur liste d'attente gardent la place mais restent « à valider ». Elles n'apparaissent ni sur le plan, ni dans la liste publique, ni dans les exports Ianseo tant qu'elles ne sont pas validées. Les organisateurs sont prévenus par email (même si les notifications sont désactivées) et un bandeau les signale dans l'administration ; on valide ou refuse dans l'onglet Inscrits, ou on valide au greffe (en ligne). L'archer reçoit un email à la décision ; au refus, la place va au premier de la liste d'attente. Les ajouts faits par l'administration ne sont pas concernés.
- Paiement au greffe : l'appli affiche le montant (tarif jeune U11 à U21, adulte, débutant/découverte) mais n'encaisse rien.
- Lien personnel envoyé par email pour consulter, ajouter ou annuler un départ.
- Email de rappel aux inscrits avant leur premier départ (1 à 7 jours avant, 3 par défaut, désactivable) : départs avec jour, heure du greffe et cible, lieu et itinéraire, montant à régler, moyens de paiement et lien pour se désister. Envoyé une seule fois par archer, à partir de 9 h, sauf à ceux inscrits dans la fenêtre du rappel (ils viennent de recevoir leur confirmation).
- Plan des cibles publiable (`/c/<adresse>/plan`) avec recherche « trouver ma cible » ; la cible apparaît alors aussi sur le lien personnel de l'archer et dans l'email de rappel.
- Notifications aux organisateurs, au choix : à chaque inscription, ajout de départ ou désistement fait par un archer, ou un récapitulatif par jour vers 8 h (inscriptions, désistements et remplissage des départs). Elles partent aux adresses indiquées dans les paramètres, ou à défaut à l'email de contact du concours.
- Commentaire libre de l'archer à l'inscription (heure d'arrivée, covoiturage…), modifiable depuis son lien personnel tant que les inscriptions sont ouvertes ; repris dans les emails, l'onglet Inscrits et l'export CSV, jamais dans la liste publique.
- Commentaires des organisateurs sur chaque archer (paiement reçu, heure d'arrivée…) : visibles seulement dans l'administration et dans l'export CSV, jamais dans le formulaire, les emails ou la liste publique. Ils se saisissent depuis l'onglet Inscrits ou à l'ajout manuel, et la recherche les prend en compte.
- Annulation par l'administration : il faut retaper le numéro de licence de l'archer pour confirmer, et l'archer est prévenu par email (case à décocher au besoin). Une annulation faite par l'archer lui-même est aussi confirmée par email.
- Emails aux couleurs du site (HTML avec version texte) : confirmation d'inscription, inscription groupée, place libérée et lien de gestion, avec le récapitulatif des départs, le montant à régler au greffe et un bouton pour gérer l'inscription.
- Liste publique des inscrits (`/c/<adresse>/inscrits`) : par départ, le nom, le club, la catégorie, l'arme et le blason des archers inscrits, puis la liste d'attente dans l'ordre, avec une recherche par nom et un filtre par club. Ni licence, ni email, ni téléphone. Activée par défaut, désactivable par concours (Paramètres ⇒ « Publier la liste des inscrits ») ; le formulaire prévient les archers quand elle est publiée, et elle disparaît à l'archivage.
- Mandat du concours généré à partir des paramètres (page `/c/<adresse>/mandat`, imprimable en A4 ou enregistrable en PDF), avec QR code vers le formulaire.
- Saisie en série dans l'administration : tableau ligne par ligne (la licence suffit quand la base FFTA est importée), collage depuis un tableur ou import d'un CSV, par exemple l'export des réponses du Google Form. Les colonnes sont reconnues par leur en-tête (licence, nom, prénom, sexe, club, arme, catégorie, départs, email, téléphone, trispot) ; les anciennes catégories (cadet, vétéran…) et les codes du type `S1HCL` sont compris. Chaque ligne est enregistrée séparément et les lignes en erreur restent à corriger.
- Ajout manuel d'archers depuis l'administration (inscription par téléphone ou sur place) : email facultatif, toutes catégories, même inscriptions fermées, avec option pour inscrire sur un départ complet. Une licence déjà inscrite reçoit les départs ajoutés.
- Base des licenciés FFTA facultative : le formulaire se complète à partir de la licence et du nom, et la liste des inscrits signale les licences à contrôler.
- Mode greffe le jour du concours (`/admin/<id>/greffe`) : pointage, encaissement, recherche rapide des archers, bilan financier, utilisable hors ligne (voir [Greffe](#greffe)).
- Administration réservée aux comptes Microsoft du club (Entra ID) : tableau de bord, inscrits, plan des cibles imprimable, paramètres, exports Ianseo et CSV, archivage après le concours.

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

Le plan d'un départ se modifie à la main depuis l'onglet Plan des cibles (« Modifier le placement ») : on clique sur un archer, puis sur une place libre pour l'y déplacer ou sur un autre archer pour les échanger. Les mélanges de blasons interdits sont refusés (80 et 60 cm seuls sur leur cible, pas de 40 cm et de trispot sur une même moitié). Dès la première modification, le plan de ce départ est figé : les archers ne bougent plus, et les nouveaux inscrits sont ajoutés dans la meilleure place libre compatible (sinon ils apparaissent « à placer »). Le plan figé sert aussi à la publication, au lien personnel, au rappel et à l'export Ianseo. Les règles qui ne sont plus respectées sont signalées au-dessus du plan, et les cibles concernées sont encadrées : archer seul, cible d'un seul club, ordre des blasons (80, 60, 40, trispot classique, trispot poulies de gauche à droite, 40 cm à gauche d'une cible mixte), plusieurs cibles mixtes, cibles vides à droite, passages AB et CD déséquilibrés. « Revenir au placement automatique » efface les modifications.

Les codes de catégories et de blasons suivent le module « Règlement français » d'Ianseo (`Modules/Sets/FR`).

## Mandat

La page `/c/<adresse>/mandat` reprend les informations des mandats de club, aux couleurs du site, et se remplit avec Administration ⇒ Paramètres :

- en-tête : logo du club, club organisateur, intitulé, dates écrites en toutes lettres à partir du premier et du dernier jour (« samedi 28 et dimanche 29 novembre 2026 »), mentions « Sélectif pour le championnat de France » et « Support de la CRJ », logo à droite ;
- invitation avec la salle, l'adresse et un lien vers la carte, encart mis en avant ;
- tableau des horaires : jours, départs, ouverture du greffe, échauffement, début et fin des tirs, résultats, rythme (AB/CD…) ;
- tarifs par départ (« tarif unique » quand jeunes et adultes paient pareil ; la tranche jeune suit les catégories ouvertes), lien et QR code vers le formulaire, date limite ;
- informations, récompenses, arbitres, renseignements (nom, téléphone, email), moyens de paiement, formule de fin, logos des partenaires ;
- fiche d'inscription des équipes sur une page à part, si des équipes sont renseignées.

Dans les paramètres, les dates se choisissent au calendrier, les heures des départs avec un champ horaire et le jour de chaque départ parmi les jours du concours. La recherche de lieu interroge le service de géocodage de l'IGN (`data.geopf.fr`, gratuit, sans clé, appelé depuis le navigateur de l'administrateur) : choisir une salle ou une adresse remplit la salle, l'adresse et les coordonnées GPS.

Dans les textes, `**texte**` met en gras. Le bouton « Imprimer ou enregistrer en PDF » produit le document à diffuser : chaque page est réduite si besoin pour tenir sur une feuille A4.

Les catégories décochées dans les paramètres disparaissent du formulaire et sont refusées à l'inscription. Après la date limite, les inscriptions se ferment automatiquement (heure de Paris).

## Développement

Prérequis : Node 22 et une base Postgres (par exemple `docker compose up db`).

```sh
cp .env.example .env
npm install
npm run dev
```

- Concours : http://localhost:5173
- Administration : http://localhost:5173/admin (mot de passe `ADMIN_PASSWORD` tant que `OIDC_ISSUER` est vide)

Sans `SMTP_URL`, les emails sont affichés dans la console du serveur.

```sh
npm test            # tests unitaires et d'intégration (Postgres en mémoire avec PGlite)
npm run typecheck
npm run build       # client dans dist/client, serveur dans dist/server
npm run db:generate # nouvelle migration après une modification de src/server/db/schema.ts
```

Les migrations sont appliquées automatiquement au démarrage du serveur.

Tests dans le navigateur (Playwright, dossier `e2e/`) : inscription depuis le formulaire avec la page personnelle, greffe avec recherche, pointage et paiements hors ligne puis synchronisation, liste d'attente avec confirmation de la place, validation manuelle près du concours, édition manuelle du plan et avertissements. Ils démarrent le serveur construit (`npm run build`) sur le port 3100 avec une base Postgres **vidée à chaque lancement** (`E2E_DATABASE_URL`, par défaut `postgres://postgres:postgres@127.0.0.1:5432/greffark_e2e`) : ne jamais la pointer vers une vraie base.

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

La CI les lance sur chaque pull request avec une base Postgres de service ; l'image n'est publiée et déployée que s'ils passent. En cas d'échec, le rapport et les captures sont dans l'artefact `playwright-report` du workflow.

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
| `BACKUP_URL` | Conteneur Azure Blob des sauvegardes : `https://<compte>.blob.core.windows.net/sauvegardes`. Sur Azure, l'accès passe par l'identité managée de l'application (`AZURE_CLIENT_ID`) ; ailleurs, ajouter une signature d'accès (SAS) : `…/sauvegardes?sv=…`. Sans elle, pas de sauvegarde automatique, mais l'export et l'import d'un fichier restent possibles |
| `ALERT_EMAILS` | Adresses prévenues par email quand la sauvegarde automatique échoue, séparées par des virgules. Par défaut, celles de `ADMIN_EMAILS` |
| `PORT` | Port d'écoute (3000 par défaut) |

## Connexion à l'administration avec Microsoft Entra ID

Quand `OIDC_ISSUER` est renseigné, l'administration se fait uniquement avec un compte Microsoft du club, et seuls les emails listés dans `ADMIN_EMAILS` sont acceptés (sans tenir compte de la casse).

Sur Azure, tout cela est créé et réglé par OpenTofu (voir « Déploiement sur Azure »). Les étapes ci-dessous servent pour un autre hébergement.

1. Portail Azure ⇒ Microsoft Entra ID ⇒ Inscriptions d'applications ⇒ Nouvelle inscription.
   - Nom : Greffark. Types de comptes : « Comptes dans cet annuaire organisationnel uniquement ».
   - URI de redirection : plateforme **Web**, `https://<adresse-publique>/api/admin/oidc/callback`.
2. Noter l'**ID d'application (client)** ⇒ `OIDC_CLIENT_ID`, et l'**ID de l'annuaire (tenant)** ⇒ `OIDC_ISSUER=https://login.microsoftonline.com/<id-du-tenant>/v2.0`.
3. Certificats et secrets ⇒ Nouveau secret client ⇒ `OIDC_CLIENT_SECRET`. Noter sa date d'expiration.
4. Renseigner `ADMIN_EMAILS`, par exemple `presidente@monclub.fr,tresorier@monclub.fr`.

L'email est lu dans la revendication `email` du jeton, ou à défaut dans `preferred_username` (l'identifiant de connexion du compte).
Pour un test local, ajouter aussi `http://localhost:5173/api/admin/oidc/callback` comme URI de redirection.

## Base des licenciés FFTA

Facultatif : sans base importée, rien ne change.

La base est commune à tous les concours, sur la page d'accueil de l'administration (sous la liste des concours).

1. Se connecter à l'espace dirigeant FFTA (https://dirigeant.ffta.fr) avec un compte dirigeant du club.
2. Dans le même navigateur, ouvrir https://dirigeant.ffta.fr/ianseo/download/parametres_ianseo.ffta : le fichier `parametres_ianseo.ffta` se télécharge. C'est celui que télécharge Ianseo pour sa mise à jour des tables. Sans connexion, la FFTA renvoie vers sa page de connexion.
3. Administration ⇒ « Base des licenciés FFTA » : déposer le fichier. Pour la mettre à jour, déposer le nouveau fichier : il remplace l'ancien. La carte signale une base importée depuis plus de 30 jours.

Ensuite :

- **Formulaire** : la licence et le nom se saisissent en premier ; dès qu'ils correspondent, le prénom, le sexe, le club et la catégorie se complètent. Les champs remplis depuis la base sont verrouillés, un bouton « Corriger » les déverrouille, et la catégorie reste modifiable (surclassement). Dans l'administration, « Ajouter un archer » se complète de la même façon avec la licence seule. La catégorie est calculée pour la saison du concours (qui commence au 1er septembre) à partir de l'année de naissance, avec les mêmes tranches qu'Ianseo.
- **Inscrits** : chaque licence porte un badge « Licence vérifiée », « Licence inconnue », « Nom différent » ou « Licence non valide » (licence que la FFTA ne signale pas comme valide pour concourir), et la catégorie FFTA quand elle diffère de celle choisie (sauf débutant et découverte).
- **Recherche des licenciés** (administration seulement) : « Rechercher un licencié » sur la carte de la base, et « Retrouver une licence dans la base FFTA » dans « Ajouter un archer » pour un archer qui n'a pas son numéro. On cherche par nom (accents et espaces ignorés) ou début de licence, et on filtre par prénom, club, sexe, catégorie de la saison et licence valide ou non. « Choisir » reporte la licence dans le formulaire, qui se complète.
- **Greffe** : chaque archer porte le même badge, et le bouton « Licence » ouvre un encadré avec la licence, le nom, l'année de naissance, le club et la catégorie connus de la FFTA. Il s'ouvre tout seul quand la recherche ne trouve plus qu'un archer : on le compare à la licence avec photo qu'il présente (application ou attestation FFTA). La base FFTA ne contient pas de photo, et Greffark n'en stocke pas.

Protection des données :

- seuls la licence, le nom, le prénom, le sexe, l'année de naissance, le club et le statut sont gardés ; la date de naissance complète n'est pas stockée ;
- la recherche publique ne répond que si la licence **et** le nom correspondent, ne renvoie jamais l'année de naissance, et est limitée à 20 recherches par adresse IP toutes les 10 minutes ; la recherche par nom, club ou catégorie est réservée aux administrateurs ;
- les données du greffe (dont l'année de naissance quand la base est importée) restent en cache sur l'appareil du greffe pour le mode hors ligne : se déconnecter de l'administration à la fin du concours sur un appareil partagé ;
- la base est commune à tous les concours ; « Supprimer la base » l'efface à tout moment, et elle est effacée quand le dernier concours en cours est archivé.

Le fichier est confié par la FFTA aux organisateurs pour Ianseo : vérifier que les conditions de l'espace dirigeant permettent cet usage avant de l'importer.

## Import dans Ianseo

### Concours complet (.ianseo)

Administration Greffark ⇒ Exports ⇒ « Télécharger le concours Ianseo (.ianseo) », puis dans Ianseo : Compétition ⇒ Import d'une compétition.

Le fichier contient tout le concours : règlement français salle 18 m sélectif (divisions, catégories, épreuves et blasons d'Ianseo), nom, dates, lieu et organisateur, un départ par départ Greffark avec son nom, son jour, ses horaires et son nombre de cibles, les clubs et les archers inscrits sur leur cible avec leur blason (trispot compris).

- Le concours porte le code `GRF<numéro>` (ex. `GRF001`). Réimporter le fichier remplace dans Ianseo le concours de même code, **scores compris** : à faire avant le début des tirs.
- Les codes clubs sont ceux de la base des licenciés FFTA importée dans Greffark (`CountryCode`) ; sans elle, ou pour un club absent, un code est fabriqué à partir du nom du club. Les dates de naissance ne sont pas exportées.
- Il faut Ianseo 2025-02-10 ou plus récent.

Le fichier est construit à partir d'un modèle exporté par Ianseo 2025-02-10 (`ianseo/salle-18m.ianseo` : concours vierge avec un archer fictif qui sert de patron aux lignes générées). Pour le refaire avec une autre version d'Ianseo : créer un concours français Salle 18 m Sélectif, y charger une liste d'un seul archer, puis Compétition ⇒ Export de la compétition.

Testé avec Ianseo 2025-02-10 : un concours de 176 inscriptions sur 3 départs importé ainsi est identique, archer par archer (départ, cible, blason, épreuve, club), au même concours chargé par la liste ci-dessous.

### Liste à coller dans un concours créé à la main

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

Toute l'infrastructure est décrite en OpenTofu dans [`infra/`](infra), dans la région France Central :

- base **PostgreSQL** serveur flexible (Burstable B1ms) ;
- **Azure Container Apps** qui fait tourner l'image publiée par la CI ;
- domaine du site avec certificat HTTPS géré par Azure ;
- **Azure Communication Services Email**, utilisé en SMTP, avec le domaine comme domaine d'envoi ;
- application **Entra ID** « Greffark » pour la connexion à l'administration ;
- application **Entra ID** « Greffark SMTP » pour l'envoi des emails, avec un rôle limité à l'envoi SMTP ;
- compte de **stockage Azure Blob** pour les sauvegardes, conservé pendant une pause, sans clé d'accès : l'application y accède par son identité managée.

Personne n'applique rien à la main : GitHub Actions se connecte à Azure par fédération OIDC (aucun secret Azure stocké dans GitHub).

- Sur une pull request, le job `plan` montre ce qui va changer, avec une identité en lecture seule (sans relire l'état réel des ressources).
- Sur `main`, le job `deploy` construit l'image puis lance `tofu apply` avec l'image de ce commit.

Le résumé du job affiche l'adresse du site et les enregistrements DNS.

### Mise en route (une seule fois)

1. Ouvrir https://shell.azure.com (Bash) avec un compte administrateur de l'abonnement et de l'annuaire, puis :

   ```sh
   curl -fsSL https://raw.githubusercontent.com/JulienUsson/greffark/main/infra/bootstrap.sh -o bootstrap.sh
   bash bootstrap.sh
   ```

   Le script crée :

   - le groupe de ressources `greffark` ;
   - le stockage de l'état OpenTofu (versionné, sans clé d'accès) ;
   - le rôle personnalisé « Greffark SMTP », limité à l'envoi d'emails par Communication Services ;
   - l'identité de déploiement `greffark-github`, reconnue seulement pour les jobs de `main` de ce dépôt. Ses droits :
     - contributeur sur le groupe `greffark` uniquement ;
     - droit d'y attribuer seulement les rôles Contributeur, Storage Blob Data Contributor (sauvegardes) et Greffark SMTP ;
     - droit de créer et gérer ses propres applications Entra ID (`Application.ReadWrite.OwnedBy`).
   - l'identité `greffark-github-plan`, reconnue seulement pour les pull requests de ce dépôt : lecture du groupe et de l'état OpenTofu, sans aucun droit de modification.

   Le script peut être relancé sans risque : il met à jour les identités et les droits existants.

   Variables possibles : `REPO`, `RG`, `LOCATION`.

2. Dans GitHub, Settings ⇒ Secrets and variables ⇒ Actions, ajouter ce que le script affiche :

   - **variables** `AZURE_CLIENT_ID`, `AZURE_PLAN_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `TFSTATE_STORAGE` ;
   - **secret** `ADMIN_EMAILS` (comptes Microsoft autorisés à l'administration, séparés par des virgules).

3. Relancer le dernier workflow CI de `main`. Le premier déploiement prend une dizaine de minutes : Greffark répond alors sur l'adresse Azure (`https://greffark.<…>.azurecontainerapps.io`), avec la connexion Microsoft, mais sans emails (ils sont écrits dans les journaux).

### Domaine et emails

1. Ajouter dans la zone DNS du domaine les enregistrements listés dans le résumé du job `deploy` (ou `tofu output dns_records`) :
   - un A vers l'IP de l'environnement et un TXT `asuid` pour le site ;
   - les TXT/CNAME de vérification, SPF et DKIM pour les emails ;
   - un DMARC conseillé.

   Un enregistrement A plutôt qu'un CNAME permet au même nom de porter les TXT des emails.
2. Passer `dns_ready = true` dans [`infra/terraform.tfvars`](infra/terraform.tfvars) et fusionner. OpenTofu :
   - fait vérifier le domaine d'envoi et le rattache à Communication Services ;
   - lie le domaine au site avec un certificat géré ;
   - active `SMTP_URL` et passe `PUBLIC_URL` sur le domaine.

   Si la vérification échoue parce que le DNS n'a pas encore propagé, relancer le job `deploy`.

Le domaine, l'expéditeur (`inscriptions` par défaut) et l'image se règlent dans [`infra/variables.tf`](infra/variables.tf).

### Vérifier en local

```sh
cd infra
tofu init -backend=false
tofu validate
tofu test
```

Les tests utilisent des fournisseurs simulés : ils vérifient les deux phases (avant et après le DNS) sans toucher à Azure.

### Mettre en pause entre deux saisons

Mettre `paused = true` dans `infra/terraform.tfvars` et fusionner : le déploiement supprime la base PostgreSQL et l'application, qui représentent l'essentiel du coût. Restent l'environnement (son adresse IP, donc le DNS ne change pas), le service d'emails, l'application Entra ID, le stockage des sauvegardes et celui de l'état OpenTofu, qui ne coûtent rien ou quelques centimes par mois.

**La base est supprimée**, mais les sauvegardes restent dans le stockage, qui n'est pas touché par la pause. Avant de mettre en pause, cliquer sur « Sauvegarder maintenant » dans l'administration pour avoir l'état exact. Pour reprendre, remettre `paused = false` : tout est recréé, base vide, et le certificat HTTPS est réémis en quelques minutes ; restaurer ensuite la dernière sauvegarde depuis l'administration.

### Tout supprimer

`az group delete -n greffark`, puis supprimer dans Entra ID les applications « Greffark » et « greffark-github ».

## Sauvegardes

Greffark sauvegarde toute sa base chaque nuit vers 3 h (heure de Paris) dans le conteneur `sauvegardes` d'un compte de stockage Azure Blob, l'équivalent Azure de S3 : concours, inscriptions, logos et base FFTA, dans un fichier JSON compressé (1 Mo environ avec la base FFTA complète). Si le serveur était arrêté à 3 h, la sauvegarde est faite au redémarrage. Sont gardées les sauvegardes des 30 derniers jours, puis la première de chaque mois, sans limite ; une sauvegarde supprimée reste récupérable 30 jours dans le stockage (suppression réversible).

Dans l'administration, la carte « Sauvegardes » permet de :

- voir les sauvegardes et les télécharger ;
- sauvegarder tout de suite (avant une opération risquée, par exemple) ;
- **restaurer** une sauvegarde : toutes les données actuelles sont remplacées, en une seule transaction. Il faut taper `RESTAURER` pour confirmer, et Greffark fait d'abord une sauvegarde « avant restauration » pour pouvoir revenir en arrière ;
- télécharger une sauvegarde de l'état actuel, ou restaurer un fichier téléchargé auparavant (ça marche aussi sans stockage configuré, en local par exemple).

Une sauvegarde plus ancienne que le code se restaure : les colonnes ajoutées depuis prennent leur valeur par défaut, celles supprimées sont ignorées.

L'application accède au stockage par son identité managée, avec le rôle Storage Blob Data Contributor sur ce seul conteneur ; les clés du compte de stockage sont désactivées. La base PostgreSQL garde en plus ses propres sauvegardes Azure de 7 jours, mais elles disparaissent avec le serveur lors d'une pause.

## Surveillance

- `GET /api/health` répond `{"status": "ok" | "degraded" | "down", "database": …, "backup": {"configured", "ok", "lastAt"}}` : `down` (HTTP 503) si la base est injoignable, `degraded` si la dernière sauvegarde a plus de 26 h ou si le stockage des sauvegardes ne répond pas. Il ne donne aucune donnée d'inscription.
- Le workflow GitHub Actions « Surveillance » l'appelle toutes les 15 minutes (trois essais à une minute d'intervalle) et échoue si le site ne répond pas `ok`. GitHub envoie alors un email à la personne qui a modifié le workflow en dernier (réglable dans Settings ⇒ Notifications ⇒ Actions). Il ne fait rien quand `paused = true` dans `infra/terraform.tfvars`, et se lance aussi à la main depuis l'onglet Actions. GitHub désactive les workflows planifiés d'un dépôt public sans activité depuis 60 jours : il suffit de le réactiver dans l'onglet Actions.
- L'application envoie elle-même un email aux adresses de `ALERT_EMAILS` (par défaut celles de `ADMIN_EMAILS`) quand la sauvegarde automatique échoue, au plus une fois par jour tant que la panne dure, puis un email quand elle fonctionne à nouveau.

## Greffe

Le bouton « Greffe » de l'administration ouvre une page pensée pour une tablette ou un téléphone au greffe :

- un onglet par départ (celui du jour est ouvert d'abord) ;
- la recherche, toujours en haut de l'écran et prête à la saisie : nom, prénom, club ou licence, sans se soucier des accents ni des majuscules, et avec plusieurs débuts de mots (« dur pa » trouve DURAND Paul). Elle cherche d'abord sur le départ ouvert, puis sur les autres départs pour un archer qui s'est trompé de départ (le départ est alors affiché). Quand il ne reste qu'un archer, il est mis en avant avec son encadré « Licence ». Échap vide la recherche ; après un encaissement, elle se vide et reprend la main pour l'archer suivant. « À pointer » n'affiche que les archers pas encore pointés du départ ;
- « Pointer présent » et « Encaisser » sur chaque archer : le montant est le tarif de sa catégorie, et le moyen de paiement est choisi parmi ceux du mandat, plus « Offert » (0 €). Encaisser propose aussi les autres départs non payés de l'archer et le pointe présent ;
- en haut du départ : présents, encaissé, reste à encaisser sur les présents, absents ;
- le bilan financier du concours (attendu, encaissé par moyen de paiement et par départ, reste à encaisser) et le récapitulatif CSV pour le trésorier, aussi dans le tableau de bord et les exports. À l'archivage, les totaux sont gardés dans l'historique de l'administration, sans être publiés.

Hors ligne : une fois le greffe ouvert en ligne sur un appareil, la page et les données des inscrits restent disponibles sans réseau (service worker et stockage du navigateur). Le pointage et les paiements faits hors ligne sont gardés sur l'appareil et envoyés dès que le réseau revient ; le badge en haut indique les actions en attente. Plusieurs appareils peuvent tenir le greffe en même temps : pour chaque archer, la dernière action faite l'emporte. La déconnexion de l'administration efface ces données de l'appareil (après confirmation s'il reste des actions non envoyées).

## Après le concours

Administration ⇒ le concours ⇒ Exports ⇒ « Archiver le concours » : il passe dans l'historique avec ses statistiques (nombre d'archers, tirs par départ, armes, catégories, clubs) et les archers, leurs inscriptions et leurs coordonnées sont supprimés. La base des licenciés FFTA est supprimée quand plus aucun concours n'est en cours.

Pour le concours suivant : Administration ⇒ « Nouveau concours », en reprenant les paramètres du précédent (lieu, tarifs, mandat, départs et horaires, logos). Les dates, la date limite et les jours des départs sont à renseigner. Pensez aussi à supprimer les ressources Azure (voir plus haut).

## Sécurité

- Administration : session signée valable 12 h, requêtes d'écriture refusées si elles ne viennent pas de Greffark lui-même (en-têtes `Origin` / `Sec-Fetch-Site`), taille des envois limitée (2 Mo, 64 Mo pour la base FFTA, 128 Mo pour une sauvegarde).
- Formulaire public : 20 inscriptions par heure et par connexion, 5 demandes de renvoi de lien par 10 minutes et au plus 3 emails par heure vers un même archer, 20 recherches de licence par 10 minutes. Une licence présente dans la base FFTA doit correspondre au nom saisi.
- En-têtes de sécurité sur toutes les pages (CSP, HSTS, `frame-ancestors 'none'`, `nosniff`) ; les images envoyées par les organisateurs (SVG compris) sont servies dans un bac à sable sans script.
- Export CSV : les cellules commençant par `=`, `+`, `-` ou `@` sont neutralisées pour qu'un tableur ne les exécute pas.
- Le conteneur tourne avec l'utilisateur `node`, sans droits root.

## Licence

MIT
