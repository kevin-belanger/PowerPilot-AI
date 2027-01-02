# PowerPilot AI

Espace de travail IA Web autohébergé, avec moteurs interchangeables, projets, tâches, agents autonomes et gestion des environnements Linux.

## Bureau 2.0

Depuis la version 0.13, l’espace IA est l’écran principal. Le menu **Outils** et le menu **Démarrer** donnent accès aux applications système dans leurs fenêtres habituelles.

| Application | Fonctions |
| --- | --- |
| Agents | Gestionnaire de conversations et fenêtres indépendantes regroupées dans la barre des tâches ; organisation par projet, recherche, épingles, archives, historique Markdown, changement de moteur, brouillons, fichiers, journal d’activité, réglages, branches et suivi des tâches. |
| Connecteurs | Catalogue unique par catégorie : Google Workspace, Git/GitHub, stockages, courriel, recherche/lecture web, images et MCP externes ; identifiants centralisés et autorisations globales (facultatives), par projet ou conversation. |
| Terminal | Sessions Docker et SSH indépendantes, onglets, ouverture d'une nouvelle session dans le même environnement, accès aux environnements, copie et collage, réduction sans déconnexion. |
| Fichiers partagés | Explorateur avec arborescence, chemin, navigation, recherche, tri, sélection multiple, création, téléversement, téléchargement, renommage, suppression, copie et déplacement. Accès direct à la configuration des montages. |
| Bloc-notes | Édition et sauvegarde des notes persistantes. |
| Environnements | Recherche et liste des environnements, création Docker ou connexion SSH dans une fenêtre distincte, consultation de l'état, démarrage, arrêt, redémarrage, renommage, suppression ou retrait, terminal, configuration de la machine hôte. |
| Montages partagés | Chemin partagé local, statut du bind mount et du lien hôte, configuration SFTP, installation SSHFS, montage et démontage distants ; accessible depuis Environnements et Fichiers partagés. |
| Clés SSH | Trousseau indépendant : génération, importation, renommage, copie et export public, export privé et suppression ; accessible également depuis les formulaires SSH. |
| Comptes IA | Comptes exclusivement dédiés aux agents : création du conteneur dédié, installation, authentification, vérification, accès au terminal et suppression définitive. |
| Intégrations avancées | Installation et connexion des clients Codex et Claude Code dans les environnements Linux, OAuth direct expérimental (modèles et tests). |
| Paramètres | État du système, ressources, informations sur PowerPilot AI, version et gestion des mises à jour ; raccourci de mise à jour dans Démarrer. |

Les fenêtres s'ouvrent centrées et plus grandes, restent redimensionnables et se maximisent par double-clic sur leur barre de titre. La barre des tâches affiche les fenêtres ouvertes : cliquer sur la fenêtre active la réduit, puis cliquer de nouveau la restaure. Fermer une fenêtre ne revient pas à la réduire. En particulier, fermer le Terminal ferme ses sessions.

Dans **Comptes IA → Ajouter un compte**, choisis le fournisseur et le nom du compte. Un conteneur réservé aux conversations gérées est créé automatiquement. Dans **Intégrations avancées** (accessible depuis Démarrer ou Comptes IA), les modes Linux permettent de choisir un environnement existant ou d'en créer un sans quitter le parcours : le nouvel environnement est sélectionné automatiquement. Les connexions Linux et OAuth direct ne sont pas utilisées par les Agents.

Dans le terminal, sélectionne du texte puis appuie sur **Entrée** pour le copier sans envoyer de retour à la ligne au shell. Sans sélection, Entrée conserve son comportement habituel.

## Catalogue des connecteurs unifié (0.15.1)

Dans **Démarrer → Connecteurs** (ou depuis la navigation de l’espace IA), ajoute ou retrouve tous tes connecteurs dans un seul catalogue, classé par catégorie : Productivité, Stockage, Développement, Web, Images, Audio et Personnalisés. Les connecteurs MCP HTTP externes peuvent être rangés dans la catégorie de ton choix ; les autres sont classés automatiquement. Audio accepte actuellement des MCP externes, sans fournisseur intégré. Les identifiants, accès, préférences et conteneurs existants sont conservés. Aucun service n’est installé ni aucun appel payant lancé à la mise à jour.

### Capacités indépendantes des moteurs (0.15.0)

| Fournisseur | Capacités | Configuration |
| --- | --- | --- |
| SearXNG | `web_search` | Conteneur local facultatif, ou URL d’une instance existante avec le format JSON activé. |
| Brave Search API | `web_search` | Clé API Brave ; quotas du fournisseur. |
| Lecture web PowerPilot | `web_fetch` | Aucune clé ; lecture HTML/texte publique, sans JavaScript, sans connexion, limitée à 1 Mio et 40 000 caractères extraits. |
| OpenAI Images API | `generate_image`, `edit_image`, `analyze_image` (si modèle visuel configuré) | Clé API OpenAI, modèle d’images et modèle visuel facultatif. Facturation API distincte de l’abonnement ChatGPT. |
| MCP HTTP spécialisé | Outils du serveur | Service Web, d’images ou autre. Les outils restent découvrables avec `list_connector_tools` et `call_connector_tool`. |

**SearXNG local** : indique un nom, sélectionne le conteneur local, enregistre puis clique sur **Tester**. PowerPilot télécharge l’image si nécessaire et démarre un conteneur indépendant (512 Mio, 1 vCPU, port dynamique lié à localhost). La configuration JSON est fournie dans `runtime/searxng-settings.yml`. La première recherche peut prendre du temps ; les moteurs sources peuvent limiter les requêtes provenant d’un VPS. La suppression de ce fournisseur retire son conteneur géré, sans toucher aux instances externes. L’image SearXNG est téléchargée à la première création ; pour la mettre à jour, gérer l’image Docker avant de recréer le fournisseur.

**Accès** : coche « Accessible par défaut » pour partager un connecteur avec toutes les conversations et agents, ou accorde un accès explicite dans les ressources d’un projet ou d’une conversation. Une conversation peut exclure un connecteur global. Les connecteurs existants non globaux restent non globaux ; l’activation globale est toujours explicite. Les accès explicites restent prioritaires ; les exclusions globales de la conversation parent suivent les agents délégués. Le fournisseur préféré est utilisé pour les outils génériques lorsqu’il est autorisé ; l’agent peut choisir un autre fournisseur par identifiant. Aucun basculement payant automatique n’est effectué. Les capacités natives des moteurs sont inchangées.

**Images** : les sorties OpenAI et les blocs d’image MCP standard d’un service d’images sont enregistrés dans `attachments/` du volume persistant de la conversation (maximum 8 Mio par image, sans écraser les fichiers existants). Un lien Markdown relatif permet de les retrouver et de les afficher dans le chat. Les outils MCP propriétaires qui renvoient uniquement une URL ou un identifiant de fichier nécessitent toujours une récupération explicite ; PowerPilot ne tente pas de deviner leur protocole. Le test OpenAI vérifie la clé et la visibilité des modèles sans générer d’image. Une analyse ou une modification transmet le fichier sélectionné au fournisseur externe. Le lecteur public ne télécharge ni PDF, ni pages authentifiées, ni ressources réseau privées.

## Espaces de travail et ressources (0.14.1)

Les agents choisissent leurs espaces de travail selon la tâche ; aucune association n'impose un environnement principal.

| Espace | Utilisation habituelle |
| --- | --- |
| Dossier de conversation | Dépôts Git, scripts, pièces jointes et fichiers de travail ; dossier persistant natif `data/conversations/` monté dans les conteneurs de compte. |
| Dossier de projet | Documentation, ressources, décisions et livrables communs aux conversations et agents. |
| Environnement Docker / SSH | Système de fichiers indépendant, développement, tests, services ou déploiement selon les accès autorisés. |
| `/shared` | Échange de fichiers entre les environnements où il est monté. |
| Connecteurs | Accès aux services et données externes. |

Le shell natif fonctionne dans le conteneur du moteur ; les commandes MCP peuvent agir dans les environnements autorisés. Les dossiers du projet et de la conversation ne sont pas montés automatiquement dans les environnements de travail. Le connecteur Git clone par défaut dans le contexte de la conversation. L'agent peut y travailler, utiliser un environnement distinct ou les combiner. Le guide est disponible dans `AGENTS.md`, `CLAUDE.md` et le MCP (`get_work_context`), sans changement de droits ni de stockage.

## Ressources contextualisées (0.14.0)

- **Environnements** : nom, utilité modifiable, état, limites CPU/RAM, projets et conversations associés. Les liens ouvrent le projet ou la discussion ; l'inventaire distingue une conversation active d'une commande MCP effectivement en cours. Les capacités du serveur sont visibles dans l'inventaire et le formulaire de création.
- Dans un projet, ouvre **Ressources** pour définir les environnements et connecteurs communs. Les conversations héritent automatiquement de ces accès ; leurs panneaux **Environnements** et **Connecteurs** permettent de les exclure ou d'ajouter leurs propres accès (lecture seule ou lecture/écriture pour les connecteurs). Un agent délégué par une conversation reçoit une copie de ses accès effectifs au lancement ; les nouveaux accès du projet ne lui sont pas attribués automatiquement. Un agent lancé directement depuis une tâche sans héritage de conversation utilise les accès du projet et ses accès supplémentaires.
- Crée un conteneur ou ajoute une connexion SSH depuis une conversation ou un projet, sans passer par l'inventaire. Choisis la portée de la nouvelle association. Retirer une association ne supprime ni le conteneur ni ses fichiers, ni le connecteur ou ses comptes. La suppression explicite d'une ressource retire aussi ses associations. Les accès directs existants sont conservés à la mise à jour.
- Le MCP commun expose `get_work_context`, `list_available_environments`, `get_host_resources`, `request_environment_access`, `request_environment_creation`, `list_available_connectors` et `request_connector_access`. Le contexte et les autorisations sont relus à chaque appel. Les outils existants de commande et de connexion restent limités aux accès effectifs. Le catalogue de découverte contient les noms, utilités et associations (y compris les noms d'autres conversations), mais pas les secrets SSH/jetons ni leur historique. Une demande d'accès affiche la justification, les associations et la portée dans la conversation ; l'utilisateur peut accepter ou refuser. Une création affiche aussi la capacité serveur et permet d'ajuster la mémoire et les CPU.
- Les capacités locales proviennent de l'OS natif ; les capacités et limites du moteur Docker sont distinctes. La somme des limites des conteneurs PowerPilot actifs est distincte de la consommation réelle ; les limites illimitées ou inconnues sont signalées. Les connexions SSH autorisées peuvent être sondées en lecture seule. La création Docker demeure **locale**, sans provisionnement distant automatique. Une demande IA doit avoir des limites explicites compatibles avec la capacité totale du serveur ; la mémoire disponible est indicative et il n'y a ni réservation ni ordonnanceur. Les données indisponibles ne sont pas inventées.

## Panneau Moteur et images (0.13.6–0.13.7)

- Les actions des messages utilisateur apparaissent sous la bulle, sans en agrandir le fond. Les miniatures d’images conservent leurs proportions ; clique pour ouvrir une visionneuse modale et télécharger l’original.
- Le panneau Moteur distingue le compte actif, le choix du modèle, l’effort de raisonnement et les quotas. Le catalogue Codex et ses efforts supportés sont chargés automatiquement ; Claude Code propose les alias Sonnet, Opus et Haiku. Un identifiant personnalisé reste possible. Le catalogue n’est pas une garantie d’accès à un modèle avec l’abonnement.
- Les quotas Codex affichent la période, le pourcentage utilisé/restant, la réinitialisation et la dernière mesure. La barre représente le quota restant et diminue à mesure qu’il est consommé. Actualisation à l’ouverture, environ toutes les 30 secondes lorsque le panneau est visible et à la fin d’un tour, avec bouton d’actualisation. Aucune requête de génération n’est lancée pour mesurer les quotas. Le quota d’abonnement Claude n’est pas interrogé par cette intégration.

## Interface de conversation (0.13.4)

- La navigation à gauche regroupe les projets et leurs conversations repliables, puis les conversations indépendantes. Les réponses non lues et les projets repliés sont mémorisés dans le navigateur. Les conversations continuent en arrière-plan.
- Les panneaux Moteur, Environnements, Connecteurs, Fichiers et Réglages séparent les responsabilités. Le journal d’activité reste accessible dans le fil de conversation.
- Les pièces jointes locales restent dans le brouillon de l’onglet jusqu’à l’envoi ; les images sont prévisualisées et chaque pièce est retirable. Les fichiers sont transmis au dossier de travail du moteur au moment de l’envoi ; les images jointes s’affichent aussi dans les messages. Les pièces jointes locales non envoyées ne survivent pas à un rechargement de la page.
- Les actions et horodatages des messages sont visibles au survol, au clavier et sur les écrans tactiles, sans déplacement des bulles.
- La version et les mises à jour sont visibles ensemble ; un écran modal indique l’installation, le redémarrage et les erreurs, avec détails techniques en cas de problème.

## Espace de travail IA (0.13.0)

L'espace principal réunit quatre concepts distincts :

| Concept | Rôle |
| --- | --- |
| Moteur | Compte Codex ou Claude Code connecté dans Comptes IA. |
| Conversation | Dialogue interactif, autonome ou rattaché à un projet. Le nom est dérivé du premier message si aucun titre n'est donné. |
| Projet | Regroupement de conversations, instructions communes, dossier de documents, tâches et exécutions. |
| Tâche | Travail à réaliser, avec description, priorité, dépendances, livrables attendus et résultat. Peut être suivi manuellement ou exécuté par un agent. |
| Agent autonome | Exécution d'une tâche par un moteur choisi, indépendante du dialogue parent, avec journal, résultat, arrêt et reprise. |

- Crée une conversation depuis l'accueil en choisissant simplement un moteur. Le dernier moteur utilisé est mémorisé dans le navigateur. La configuration avancée permet de choisir les accès MCP et les instructions.
- Crée un projet, ajoute des conversations, des instructions et des documents. Les agents reçoivent les instructions communes au début de chaque tour. Les anciens noms de projet deviennent automatiquement des projets persistants ; les historiques et sessions natives sont conservés. L'archivage d'un projet ne supprime pas ses données.
- Ajoute des tâches dans un projet ou hors projet, définis leurs dépendances, puis lance un agent depuis une tâche. Les dépendances doivent être terminées pour démarrer. Le moteur est choisi parmi les comptes dédiés.
- Une conversation ou un agent peut créer des tâches et lancer des agents via les outils MCP `list_work_tasks`, `create_work_task`, `update_work_task`, `list_engines`, `launch_task_agent` et `get_task_agent`. La délégation est limitée au projet courant (ou aux tâches de la conversation sans projet), avec les mêmes accès environnements et connecteurs que le parent. Le parent peut consulter les résultats ; il n'est pas automatiquement relancé à la fin des agents.
- Les tâches et agents ont des états persistants. Les agents en attente sont exécutés selon la priorité et les dépendances, dans la limite de quatre tours simultanés par défaut (conversations incluses). Configure `POWERPILOT_MAX_CONCURRENT` dans `.env` (2 à 12) selon les ressources et quotas. La file est limitée à 30 exécutions en cours ou en attente, avec une profondeur maximale de délégation de trois. Après un redémarrage du serveur, une exécution interrompue est à reprendre manuellement pour éviter de rejouer automatiquement des actions.
- Les conversations s'ouvrent depuis la navigation de gauche ; changer de conversation n'arrête pas un agent. Les agents autonomes disposent du même journal et des mêmes approbations MCP que les conversations.
- Les documents du projet sont stockés dans un dossier identifié par UUID sous `/conversations/` dans les conteneurs dédiés, indépendant des dossiers de travail de conversation. Les outils MCP `list_project_files`, `read_project_file` et `write_project_file` y accèdent. L'explorateur permet le dépôt, le téléchargement, l'aperçu texte, le renommage, la création de dossiers et la suppression des fichiers ou dossiers vides. Le dépôt ne remplace pas silencieusement un fichier existant. Le volume des conversations reste partagé entre comptes dédiés : ces règles de portée MCP ne constituent pas une isolation du système de fichiers des clients natifs.
- Le statut terminé signifie que le moteur a achevé son exécution ; il ne certifie pas le résultat de manière indépendante. Les quotas restent ceux du compte choisi. Cette version n'ajoute pas de nouveau fournisseur ou de moteur API local.

## Fonctions de conversation et fenêtres

- **Gestionnaire :** les conversations sont regroupées par projet, triées par épingle et dernière activité. Recherche dans les noms, messages et instructions, filtres, renommage, archivage/restauration, suppression individuelle et export Markdown.
- **Navigation :** ouvre les conversations depuis la liste à gauche. Chaque conversation garde sa saisie, son panneau de ressources et son défilement. Changer de conversation ne met pas fin à l'exécution.
- **Chat :** Markdown GFM (Marked 17.0.5, licence MIT fournie dans `app/public/marked-LICENSE.md`) rendu en DOM sans exécuter le HTML des messages, blocs de code colorés, copie, tableaux, listes, liens, Entrée pour envoyer, Maj+Entrée pour une nouvelle ligne, brouillons persistants et réponses progressives selon les événements du moteur.
- **Activité :** commandes locales et MCP, outils, sorties, erreurs, durées et listes de tâches lorsqu'elles sont fournies. Le panneau affiche les événements observables, pas le raisonnement interne. Les dernières 150 activités et l'utilisation du dernier tour sont conservées. Le bureau signale la fin d'un tour ; les notifications système sont facultatives, dans un navigateur encore ouvert.
- **Fichiers :** téléversement, dépôt, collage d'image, sélection dans Fichiers partagés, dossier de travail navigable, aperçu texte/images, ouverture PDF par le navigateur, téléchargement et terminal. Les pièces jointes sont copiées dans `attachments/` du dossier de conversation et leur chemin est fourni à l'agent ; la limite est de 8 Mio par fichier. Un agent peut lire ces fichiers avec ses outils natifs ; le téléversement n'est pas une promesse d'envoi multimodal direct à chaque modèle. Le diff Git concerne le dépôt du dossier parcouru par la conversation, s'il existe, pas les dépôts distants.
- **Réglages :** nom, projet, instructions, mémoire persistante, environnements autorisés, modèle et niveau d'effort (pris en charge par le CLI et le modèle sélectionnés). Un catalogue Codex natif peut être demandé, sans constituer une vérification d'admissibilité au modèle ; les noms de modèles Claude sont saisis selon les possibilités du compte. Le quota Codex et les statistiques effectivement déclarées par le moteur sont affichables ; PowerPilot n'invente ni quota Claude ni pourcentage de contexte.
- **Branches, modification, réessai, régénération :** ces actions créent une nouvelle conversation et une nouvelle session native. Elles reprennent le texte de l'historique pertinent (les 60 000 derniers caractères sont fournis au nouveau moteur) et les réglages, mais ne copient pas les fichiers du dossier de travail et **n'annulent jamais les actions déjà exécutées sur les machines**. La conversation originale est préservée.
- **Mémoire et contexte :** écris ou mémorise une réponse dans les réglages. Le bouton Résumer prépare un message de résumé ; mémorise le résultat puis utilise « Nouveau contexte · réglages et mémoire seulement » pour repartir avec une nouvelle session. Le mode branche textuelle reprend le contexte borné. Ce n'est pas la compaction ni le branchement natif des sessions du fournisseur.
- **Suppression individuelle :** arrêt préalable du tour, effacement de l'historique PowerPilot et du dossier de travail de cette conversation. Les enregistrements natifs des CLI peuvent subsister dans le volume du compte ; supprimer le compte efface également ce volume. Les fichiers déjà modifiés dans les autres environnements restent intacts.

Les comptes et conversations créés avec les versions précédentes sont conservés : les nouvelles propriétés sont facultatives et initialisées automatiquement. La limite de simultanéité est configurable comme indiqué ci-dessus.

## Installation — 0.17.3

PowerPilot utilise désormais un contrôleur **natif** (Node.js 24) sur Linux (Ubuntu/Debian avec systemd) et macOS (Intel ou Apple Silicon avec launchd). Le code applicatif, l'interface Web, les conversations et le MCP sont communs. Docker fournit les services isolés et est configuré par défaut ; le contrôleur et les accélérateurs IA restent natifs. Le service fonctionne avec l'utilisateur qui l'installe et démarre avec le système ; sudo sert uniquement à installer le service système ou les dépendances demandées.

### Nouvelle installation

Ouvre un terminal sous un compte utilisateur normal (pas root). Sur macOS, l’installateur vérifie les outils Apple et, au besoin, installe automatiquement les Command Line Tools compatibles via Software Update, y compris en SSH sans interface graphique. Il ne lance ni installation complète de Xcode, ni mise à niveau de macOS. Sur Linux, l’installateur installe Git si nécessaire ; curl est requis pour télécharger le script.

```sh
curl -fsSL https://raw.githubusercontent.com/kevin-belanger/PowerPilot-AI/main/install.sh -o /tmp/powerpilot-install.sh && sh /tmp/powerpilot-install.sh
```

L'installation clone le dépôt dans `~/PowerPilotAI`, utilise Node 24+ s'il est installé dans un chemin système standard, sinon télécharge le binaire Node officiel adapté à l'architecture dans `data/toolchain/`. Les dépendances sont installées avec npm ; Python 3 (bibliothèque standard) sert aux opérations de fichiers portables. Conserve le mot de passe administrateur généré. Pour le réinitialiser : `cd ~/PowerPilotAI && sh powerpilot password`.

Le port local 8085 peut être changé sur une **nouvelle** installation avec `POWERPILOT_PORT=8086 sh /tmp/powerpilot-install.sh`. Il est conservé dans `data/port`. Les services existants ne sont pas modifiés.

**Docker :** l’installateur réutilise un moteur local accessible. Sinon, il installe Docker Engine (Ubuntu/Debian) ou Homebrew, Colima et le client Docker sur macOS. Une nouvelle VM Colima unique utilise la virtualisation Apple et les montages VirtioFS, environ la moitié de la mémoire et des CPU (maximum 8 Gio / 4 CPU au départ), et démarre via launchd sous le compte PowerPilot, sans session graphique. Un moteur/une VM déjà configuré(e) n’est pas redimensionné(e). L’installation ajoute le compte Linux au groupe docker si nécessaire : reconnecte SSH ensuite. Le socket sélectionné est conservé dans `data/docker-host` ; le serveur et les commandes PowerPilot utilisent le même moteur. Si Docker est arrêté, l’interface native reste utilisable en mode dégradé. L’accès Docker équivaut à des privilèges élevés sur l’hôte ; ne partage jamais le socket publiquement.

Pour installer ou réinitialiser uniquement le moteur d’un déploiement natif existant : `cd ~/PowerPilotAI && sh powerpilot docker`. Pour modifier une VM Colima, utilise ses commandes habituelles ; PowerPilot ne réserve pas de ressources supplémentaires par conteneur en dehors de ses limites configurées.

### Accès

Le Web écoute uniquement sur `127.0.0.1:8085`. Sur le serveur, ouvre http://127.0.0.1:8085 ; à distance, utilise un tunnel SSH ou un reverse proxy HTTPS.

```sh
ssh -N -L 8085:127.0.0.1:8085 utilisateur@IP_DU_SERVEUR
```

### Nouvelle installation après 0.16.x

La 0.17 est une rupture de déploiement. **Ne lance pas la mise à jour Web depuis le déploiement Compose 0.16.x.** Arrête les anciens services avec leur ancien fichier Compose avant de renommer le dossier, puis installe à neuf. Les données et conteneurs existants ne sont pas supprimés automatiquement :

```sh
cd ~/PowerPilotAI
docker compose --profile public down
cd ~
mv PowerPilotAI PowerPilotAI-ancien
curl -fsSL https://raw.githubusercontent.com/kevin-belanger/PowerPilot-AI/main/install.sh -o /tmp/powerpilot-install.sh && sh /tmp/powerpilot-install.sh
```

Les volumes Docker historiques ne sont pas migrés automatiquement ; conserve l'ancien dossier si tu en as besoin.

### Reverse proxy facultatif

Par défaut, lors de l’installation locale, PowerPilot ne démarre pas de serveur sur les ports 80/443 et ne modifie pas les configurations Nginx, Apache, Caddy ou Traefik existantes. Si un proxy est déjà disponible, crée une route pour un nom de domaine dédié vers le port local, en préservant Host, X-Forwarded-Proto=https, les WebSockets et le streaming, et en bloquant `/internal/*`.

```sh
cd ~/PowerPilotAI
sh powerpilot public ai.exemple.ca
```

Cette commande démarre un conteneur Caddy dédié si les ports 80/443 sont libres. L’image officielle est récupérée par Docker ; les certificats restent dans des volumes Docker persistants. Sur Linux le proxy accède au contrôleur via le réseau hôte ; sur macOS il emprunte l’alias du moteur (Colima ou Docker Desktop). Le chemin est testé depuis un conteneur avant le déploiement. Si les ports sont occupés, la commande affiche la configuration du proxy existant sans le modifier. Ajoute `--config` pour afficher seulement cette configuration ; `--managed` exige au contraire le proxy dédié et échoue si les ports sont occupés. `sh powerpilot local` supprime uniquement le conteneur dédié, sans effacer les certificats. Caddy gère les certificats TLS automatiquement si le DNS et les ports sont correctement configurés. Pour un autre proxy, configure la même cible. HTTPS est nécessaire pour le microphone lorsque le navigateur n’est pas sur localhost. Le pare-feu et les DNS restent sous le contrôle de l’administrateur.

## Environnements Linux

Ouvre l'application **Environnements** dans le bureau, puis **Nouvel environnement**. Choisis un nom, une distribution (Ubuntu, Debian ou Alpine), et des limites de mémoire/CPU (ou illimitées). L'image est téléchargée une fois, seulement si absente. Le bouton Terminal ouvre un shell interactif root dans le conteneur. Tu peux installer des logiciels et conserver tes fichiers : arrêter/redémarrer le conteneur ne supprime rien. Supprimer un environnement détruit son système de fichiers.

**Renommer** modifie le nom affiché d’un conteneur, d’une connexion SSH ou de la machine hôte sans changer son identifiant, son nom système, ses fichiers, ses montages ni les accès des agents. Les terminaux ouverts restent connectés. Les alias Docker sont conservés dans `data/environment-names.json`.

Les conteneurs ne sont pas privilégiés et n'ont ni accès au socket Docker, ni montage de dossiers de l’hôte autre que le dossier partagé, ni ports publiés. Le réseau bridge Docker permet les téléchargements et n'isole pas les environnements entre eux au niveau réseau. Ils partagent le noyau Linux de l'hôte. Ce prototype est conçu pour un administrateur unique et des environnements de confiance, pas pour des utilisateurs hostiles ni une isolation forte de type VM. Le processus Web dispose d'un accès Docker équivalent à des droits administrateur sur l'hôte : protège son accès et n'expose jamais directement le socket Docker.

Chaque clic sur **Terminal** ouvre une session indépendante dans un nouvel onglet. Le bouton **+** ouvre une autre session dans l’environnement de l’onglet actif. Jusqu’à dix sessions WebSocket simultanées sont autorisées par le serveur. Réduire la fenêtre conserve les sessions ; fermer un onglet ferme uniquement sa session et fermer la fenêtre ferme toutes ses sessions. **Ctrl+V** ou **Ctrl+Maj+V** colle dans le terminal ; **Ctrl+C** copie le texte sélectionné ou interrompt la commande en l’absence de sélection. **Ctrl+Maj+C** ou **Entrée** avec une sélection copie le texte. Les mises à jour du bureau peuvent déconnecter les terminaux, mais pas arrêter les conteneurs. 

## Machine hôte

L’environnement **Machine hôte** est toujours présent en haut des environnements. Clique sur **Configurer** pour choisir le compte SSH qui servira à administrer le serveur où PowerPilot AI est installé. Le nom initial et l’adresse interne sont préconfigurés ; Le contrôleur natif utilise `127.0.0.1`. Indique le port SSH, l’utilisateur et une clé du trousseau ou un mot de passe. Vérifie l’empreinte du serveur avant de confirmer, comme pour toute connexion SSH.

Le serveur hôte doit déjà disposer d’un service SSH accessible localement. Si la connexion est refusée, vérifie le service SSH et ses règles réseau depuis une console de confiance. PowerPilot AI n’installe pas le service, ne modifie pas le pare-feu et n’accorde pas automatiquement les privilèges root. Le terminal utilise les permissions habituelles du compte SSH, y compris les éventuels droits sudo.

Le bouton **Réinitialiser** retire seulement le profil et ferme ses terminaux ; l’entrée Machine hôte reste disponible pour être configurée de nouveau. Il est impossible de créer deux profils Machine hôte. Les conteneurs Linux et les autres connexions SSH restent indépendants.

### Ressources de la machine hôte

Le bouton **Ressources** fournit en lecture seule OS, architecture, processeur, RAM, swap, charge, stockage et limites Docker éventuelles. Ces données sont aussi accessibles via le MCP `get_host_resources`. Sur macOS, les capacités de la VM Docker et celles du Mac sont distinguées. La gestion administrative de la swap est retirée ; un agent disposant d'une connexion SSH explicitement autorisée peut utiliser les outils du système hôte.

## Connexions SSH distantes

Un environnement distant est une connexion vers une machine existante, et non un conteneur géré par PowerPilot AI. Le serveur PowerPilot AI doit pouvoir joindre cette machine sur son port SSH (réseau local, VPN ou adresse publique avec règles de pare-feu adaptées). Aucun logiciel PowerPilot AI n’est installé sur la machine distante, sauf l’installation facultative de SSHFS pour le partage.

1. Ouvre **Clés SSH** depuis Démarrer ou la fenêtre Environnements. Génère une clé Ed25519 ou importe une clé privée OpenSSH/PEM compatible, protégée ou non par une phrase secrète.
2. Copie ou exporte la clé publique et ajoute-la aux clés autorisées du compte SSH distant, par un canal de confiance. Sur OpenSSH, le fichier cible est généralement `~/.ssh/authorized_keys` (permissions du dossier `~/.ssh` : 700, du fichier : 600).
3. Dans **Environnements → Nouvel environnement → Connexion SSH**, indique le nom, l’hôte, le port, l’utilisateur et la clé centralisée (ou l’authentification par mot de passe).
4. Clique sur **Lire l’empreinte du serveur**. Vérifie l’empreinte affichée depuis la console du serveur distant ou son administrateur. Pour une clé hôte Ed25519, sur le serveur lui-même, la commande est `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Utilise le fichier de clé hôte correspondant à l’algorithme affiché si différent. Ne valide pas une empreinte inconnue.
5. Coche la confirmation et clique sur **Tester et enregistrer**. Le serveur vérifie l’empreinte avant toute authentification, et refuse une empreinte modifiée lors des connexions suivantes.
6. Ouvre un **Terminal**. Le bouton **+** ouvre une session supplémentaire avec l’utilisateur SSH configuré, sans l’obliger à être root. **Retirer** supprime uniquement le profil et ses sessions PowerPilot AI, sans supprimer de fichiers ni arrêter la machine distante.

### Trousseau SSH centralisé

Les clés peuvent être générées, importées, renommées, exportées ou supprimées. Plusieurs profils SSH peuvent utiliser la même clé. La suppression d'une clé référencée par une connexion est refusée. La clé publique est exportable en `.pub` ; l’export de la clé privée exige le mot de passe administrateur. Une clé générée par PowerPilot AI est exportée sans phrase secrète ; une clé importée conserve son format et son éventuelle protection d’origine (la phrase secrète n’est pas exportée). Garde les exports privés dans un emplacement sécurisé.

Les clés privées, phrases secrètes et mots de passe SSH sont chiffrés avec AES-256-GCM dans `data/ssh-vault.json`. La clé de chiffrement distincte est dans `data/ssh-master.key`, réservée à l’utilisateur du processus (0600). Sauvegarde ces deux fichiers ensemble et protège la sauvegarde : le chiffrement protège contre la divulgation du coffre seul, pas contre un attaquant ayant compromis le serveur ou obtenu les deux fichiers. Le mot de passe administrateur n’est pas utilisé comme clé de chiffrement, donc sa réinitialisation ne détruit pas le trousseau.

Cette version prend en charge les connexions directes par clé et mot de passe SSH classique. Les agents SSH externes, les bastions SSH, l’authentification interactive/MFA et la navigation SFTP dans l’ensemble du système de fichiers distant seront traités séparément. La configuration SSHFS facultative est décrite ci-dessous.

## Fichiers partagés (0.6.0)

L’application **Fichiers partagés** est un explorateur : arborescence, navigation par chemin, précédent/suivant, tri, recherche dans le dossier actif et sélection multiple. Crée des dossiers, téléverse plusieurs fichiers (1 Gio par fichier) par bouton ou glisser-déposer, télécharge, renomme, supprime, copie ou déplace des fichiers et dossiers. Double-clique sur un dossier pour l’ouvrir ; les raccourcis Ctrl+C, Ctrl+X et Ctrl+V agissent dans l’explorateur. Les opérations de copie et déplacement ne remplacent pas automatiquement les fichiers existants. Toutes les opérations concernent **le même dossier** `data/shared/` dans le répertoire d’installation. Les fichiers ne sont pas synchronisés ni copiés entre les environnements. Ne supprime pas le dossier partagé pour effacer un environnement : il est indépendant de celui-ci.

- **Docker :** chaque nouvel environnement reçoit un bind mount en lecture-écriture à `/shared`. Le moteur reçoit le chemin absolu de l’hôte, indiqué dans l’application.
- **Machine hôte :** utilise directement le dossier `~/PowerPilotAI/data/shared`. Aucun lien à la racine du système n'est créé automatiquement.
- **Machines distantes :** montage SSHFS facultatif à `/shared`.

Les nouveaux conteneurs utilisent le partage automatiquement. Aucun ancien conteneur n’est recréé ou migré. Les droits POSIX du dossier sont configurés pour permettre aux utilisateurs habituels du partage de travailler ensemble ; des permissions explicitement restrictives (par exemple 0600) peuvent toujours bloquer un accès. Les liens symboliques ne sont pas suivis dans l’explorateur Web. Les fichiers partagés sont communs à tous les environnements autorisés : évite d’y mettre des secrets privés.

### SSHFS

La configuration du partage, le chemin de la machine hôte, le service SFTP et les actions de montage sont regroupés dans **Environnements → Montages partagés**. L’application Fichiers partagés est réservée à la navigation dans les fichiers.

Démarre ce service facultatif avec `sh powerpilot share` si tu as besoin du partage distant. Le service Compose `shared-sftp` fournit un serveur OpenSSH indépendant, limité à un compte SFTP `powerpilot-share` et au dossier partagé. Il ne modifie pas le SSH système de l’hôte. Seules les clés publiques des machines autorisées sont présentes dans `data/shared-control/` ; la clé hôte est conservée dans un volume Docker distinct, `shared_host_keys`. La clé privée de chaque montage est générée sur sa machine distante, jamais dans le trousseau de connexion administrateur.

Le service écoute par défaut sur **TCP 2222** sur l’hôte. Aucun port HTTP supplémentaire n’est nécessaire. Pour choisir une adresse d’écoute, configure le bind dans `.env` (le port par défaut reste 2222) :

```dotenv
POWERPILOT_SHARE_PORT=2222
POWERPILOT_SHARE_BIND=0.0.0.0
```

Utilise idéalement l’adresse privée ou VPN du serveur. Vérifie les règles du routeur/pare-feu si les machines sont hors du réseau ; PowerPilot ne les modifie pas. Le service installe OpenSSH depuis les dépôts Alpine au premier démarrage de son conteneur.

1. Ajoute une connexion SSH distante dans **Environnements**.
2. Ouvre **Environnements → Montages partagés**. Indique l'adresse IP ou DNS de PowerPilot joignable depuis la machine distante, ainsi que le port SFTP (2222 par défaut).
3. Clique sur **Monter /shared**. Le compte distant doit être root ou disposer de sudo non interactif (`sudo -n`). Un Linux avec systemd, FUSE et un accès aux dépôts de logiciels est requis. SSHFS est installé si nécessaire sur Debian/Ubuntu, ou sur une distribution avec dnf proposant fuse-sshfs.
4. Le montage utilise la clé hôte vérifiée à partir du service local, la clé dédiée du client, un montage systemd et un automount persistant. Le bouton **Tester** vérifie l'état du montage. Si `/shared` contient déjà des données ou un autre montage, PowerPilot refuse de l'écraser.
5. **Désactiver** révoque la clé pour les nouvelles connexions et retire le montage. Si la machine distante est inaccessible, la clé reste révoquée, mais il faut réessayer le nettoyage lorsqu'elle revient en ligne ; une session SFTP déjà active peut subsister jusqu'à sa fermeture.

Le service SFTP, les données et les montages distants sont indépendants du serveur Web. Sauvegarde `data/shared`, `data/shared-control` et le volume de clé hôte. Le client SSHFS se reconnecte en cas de coupure temporaire ; un accès peut attendre ou échouer si le réseau est indisponible.

## Comptes IA et agents (0.8.0)

### Comptes dédiés (recommandé)

1. Ouvre **Comptes IA → Ajouter un compte** et crée un compte Codex ou Claude Code. Le téléchargement de l’image Linux et l’installation officielle se font en arrière-plan.
2. Pour Codex, clique sur **Connecter** et saisis le code temporaire sur le site officiel (la connexion par code doit être activée dans les paramètres ChatGPT). Pour Claude Code, termine `claude auth login` dans le terminal ouvert par PowerPilot.
3. Clique sur **Vérifier la connexion**. Le moteur doit être connecté à un abonnement ChatGPT ou Claude ; les conversations gérées ne sélectionnent pas de fournisseur API payant séparément.

Un conteneur Docker interne et un volume nommé sont créés par compte. Le CLI s’exécute sous l’utilisateur non-root `node`. Le volume `powerpilot-ai-account-<id>-home` conserve les identifiants natifs et les sessions, indépendamment des mises à jour Compose. Les comptes ne figurent pas dans les environnements ordinaires et ne reçoivent pas le socket Docker ni le coffre SSH. Les fichiers de `/shared` restent accessibles selon les permissions Linux (UID 1000 pour le compte dédié). Les autres modes de connexion restent disponibles dans Intégrations avancées, mais ils ne sont pas utilisés par les nouvelles conversations.

**Supprimer** un compte dédié dans Comptes IA efface son conteneur, son volume personnel, ses identifiants et ses sessions natives. Les conversations, leur historique et leurs fichiers sont conservés : elles passent à l’état « Sans moteur » jusqu’à ce que tu leur attribues un autre compte. Termine ou interromps les tâches et ferme les terminaux avant la suppression. Les autres comptes, les environnements, /shared et l’abonnement ne sont pas supprimés.

### Conversations

Dans **Agents → Nouvelle conversation**, choisis le compte, donne un nom, indique les instructions et coche les environnements auxquels il doit accéder. Chaque conversation a un dossier distinct dans le dossier natif **`data/conversations/`**. Le chemin historique `/home/node/conversations/<id>` et le chemin `/conversations/<id>` désignent les mêmes fichiers. L’historique visible et la configuration restent dans `data/agents/state.json`. Sauvegarde ce fichier et le dossier commun, ainsi que les volumes personnels si tu veux préserver l’authentification et les sessions natives.

**Changer de moteur** : ouvre une conversation, clique sur **Moteur**, choisis un autre compte Codex ou Claude, puis confirme. Le même dossier, les messages, brouillons, instructions, mémoire, pièces jointes et accès MCP restent en place. L’ancien identifiant natif est enregistré dans le journal des moteurs ; le prochain message démarre une nouvelle session native, même si tu reviens ensuite au premier compte. Le modèle et l’effort sont réinitialisés aux valeurs par défaut du nouveau moteur. Les fichiers `AGENTS.md`, `CLAUDE.md`, `MEMORY.md` et `POWERPILOT_CONTEXT.md` sont générés avant/après chaque tour ; l’agent peut aussi tenir à jour `HANDOFF.md`. L’intégralité de l’historique PowerPilot est consultable par le MCP (pagination). Les états internes propres à chaque fournisseur ne sont pas transférables.

Le serveur MCP commun est relié aux deux CLI via un pont stdio. Il expose `read_conversation_history`, `list_environments` et `execute_command` ; les commandes sont exécutées par PowerPilot via Docker ou la connexion SSH existante. L’accès est limité aux environnements autorisés, directement ou hérités du projet. Le shell natif de l’agent s’exécute dans le conteneur de compte, où les CLI peuvent agir sans confirmation interactive. Les conversations des comptes IA ne constituent pas des espaces de sécurité séparés : le volume commun est monté dans tous les conteneurs de comptes IA, qui utilisent le même UID. Les identifiants natifs demeurent dans les volumes personnels distincts. N’utilise que des comptes et agents de confiance. Les environnements et fichiers partagés restent soumis à leurs permissions habituelles.

- Un processus CLI est lancé pour chaque message, puis se termine ; les conversations sont reprises à partir de leur identifiant natif.
- Fermer la fenêtre ou le navigateur n’interrompt pas la tâche. Le bouton **Interrompre** tente d’arrêter le processus local et bloque les nouveaux appels MCP ; une commande distante déjà partie peut continuer.
- Deux conversations peuvent travailler simultanément. Un tour est limité à 30 minutes. Un compte inactif est arrêté après 15 minutes, sans effacer ses données ; il redémarre au prochain message ou accès au terminal.
- Un terminal ou une authentification active empêche la mise en veille. Après un redémarrage du serveur, un tour interrompu n’est pas relancé automatiquement.

Cette première version fournit les conversations interactives, sans planification autonome ni profils d’agents réutilisables. Les conversations peuvent être supprimées individuellement, indépendamment de leur compte. Les historiques ChatGPT et Claude Web ne sont pas importés.

### Intégrations avancées

### ChatGPT · Codex (ancien mode, sans tunnel)

Le mode historique Codex par environnement utilise le [serveur officiel Codex](https://learn.chatgpt.com/docs/app-server), en JSONL sur l’entrée et la sortie standard d’une commande Docker ou SSH. Aucun port réseau supplémentaire n’est ouvert et PowerPilot AI ne lit pas les jetons enregistrés par Codex.

1. Dans **ChatGPT → Paramètres → Sécurité**, active la connexion par code (device code). Pour un espace de travail administré, cette option peut dépendre de l’administrateur.
2. Ouvre **Intégrations avancées → Codex sur Linux**. Choisis un conteneur démarré, la machine hôte configurée ou un environnement distant.
3. Si Codex est absent, clique sur **Installer Codex**. L’installateur officiel est lancé dans le terminal de cet environnement. Après installation, reviens dans Comptes IA et actualise. Mets Codex à jour si sa version est trop ancienne pour le mode par code.
4. Clique sur **Connecter ChatGPT**. PowerPilot affiche un code temporaire et un lien OpenAI. Ouvre ce lien, entre uniquement ton propre code et accepte la connexion. PowerPilot affiche automatiquement le résultat. Les tentatives peuvent être annulées ; elles expirent après dix minutes dans PowerPilot.
5. **Vérifier la connexion et le quota** consulte les limites Codex via le serveur officiel, sans envoyer de demande de génération. **Déconnecter** utilise la déconnexion officielle Codex.

La connexion est propre à l’utilisateur Linux et à son dossier Codex sur l’environnement sélectionné, comme pour Claude Code. Ses identifiants restent gérés par Codex, hors de `/shared` dans la configuration par défaut. Si tu utilises déjà Codex sous ce compte Linux, PowerPilot détecte cette connexion et ne la remplace pas sans déconnexion préalable. La connexion n’est pas copiée entre environnements.

### ChatGPT · OAuth direct (option avancée)


PowerPilot AI utilise le flux officiel [Sign in with ChatGPT pour outils open source et autohébergés](https://developers.openai.com/siwc/token-sharing-open-source). Les modèles admissibles utilisent le quota ou les crédits ChatGPT de l’utilisateur, selon son autorisation et les limites de son compte. Aucun accès aux conversations ChatGPT existantes n’est donné. Cette intégration ne constitue pas une clé API OpenAI classique. Pour une offre commerciale ou hébergée pour des tiers, consulte les conditions et le formulaire d’intérêt OpenAI.

1. Si PowerPilot AI est déjà ouvert à l’adresse HTTP 127.0.0.1 via SSH, le port local actuel est proposé. Sinon, depuis ton ordinateur, laisse ouvert un tunnel de retour OAuth (remplace le port serveur si personnalisé) :

   ```sh
   ssh -N -L 1455:127.0.0.1:8085 utilisateur@IP_DU_VPS
   ```

2. Dans **Intégrations avancées → ChatGPT · OAuth direct**, choisis un nom, vérifie le port local et prépare la connexion.
3. Clique sur **Continuer avec ChatGPT**. Termine la connexion sur le site officiel. Le navigateur revient à l’adresse locale via le tunnel ; retourne dans PowerPilot AI.
4. Charge les modèles, choisis-en un et clique sur **Tester (quota)**. La requête est envoyée seulement à ta demande. Tu peux gérer l’utilisation sur [ChatGPT](https://chatgpt.com/settings/usage).
5. Tu peux renommer, reconnecter, déconnecter ou retirer les comptes. Si la révocation distante échoue, les jetons locaux sont quand même effacés ; vérifie les autorisations dans ChatGPT.

Les jetons sont conservés dans `data/ai/accounts.enc`, chiffrés avec AES-256-GCM, et la clé dans `data/ai/master.key` (permissions 0600). Ces fichiers ne sont jamais copiés dans `/shared`. Sauvegarde-les ensemble et protège-les ; l’accès aux deux permet de déchiffrer le coffre. L’autorisation n’est pas partagée avec les autres environnements.

### Claude Code

Dans **Intégrations avancées → Claude Code sur Linux**, choisis un environnement démarré ou une connexion SSH configurée. PowerPilot AI vérifie l’état d’authentification de la [CLI officielle Claude Code](https://code.claude.com/docs/en/cli-reference).

- **Installer dans le terminal** lance l’installateur officiel dans l’environnement choisi. Bash, curl, accès Internet et suffisamment de mémoire sont nécessaires.
- **Connexion Claude Code** lance `claude auth login` dans son terminal. Suis la procédure proposée par Claude Code ; tous ses modes d’authentification restent accessibles.
- Reviens dans Comptes IA et actualise l’état. **Tester (quota)** est disponible si la CLI indique une connexion à claude.ai. Le test utilise le mode de diagnostic natif, sans outils intégrés, et refuse les identifiants API externes connus. Les limites et éventuelles options de consommation supplémentaire restent celles de ton compte Claude.
- La session appartient à l’utilisateur Linux de cet environnement. Elle persiste tant que son dossier personnel est conservé. Il faut connecter séparément chaque environnement qui utilisera Claude Code.

PowerPilot AI n’extrait pas et ne réutilise pas les jetons privés de Claude Code. Les fournisseurs API à facturation distincte restent hors de cette intégration.

## Connecteurs (0.13.2)

Dans **Démarrer → Connecteurs**, ajoute, modifie, teste et supprime tes connexions. **Outils** affiche le catalogue et les paramètres des opérations disponibles. Les identifiants sont enregistrés côté serveur dans `data/connectors/`, jamais dans les conteneurs des comptes IA. Ce répertoire est privé et contient des secrets : protège ses sauvegardes. Aucun port supplémentaire n’est exposé.

Dans **Agents → Nouvelle conversation** ou **Réglages**, attribue chaque connecteur avec **Aucun accès**, **Lecture seule** ou **Lecture et écriture**. Par défaut, aucune connexion n’est autorisée. La lecture seule globale du connecteur prime sur l’autorisation de la conversation. Ces choix suivent la conversation lors d’un changement de moteur. Les outils PowerPilot `list_connectors`, `list_connector_tools` (pagination et recherche) et `call_connector_tool` donnent uniquement accès aux connecteurs autorisés. Les annotations lecture seule des serveurs externes sont utilisées pour filtrer les opérations ; les outils de classification inconnue sont masqués en lecture seule. Le journal indique le fournisseur, l’opération et son état, sans copier les arguments ni les résultats du connecteur. Pour les envois SMTP, suppressions Rclone, push Git et opérations d’écriture GitHub, une confirmation locale est requise.

### Google Workspace

Depuis la version 0.12.1, le client envoie les en-têtes HTTP obligatoires du protocole MCP 2026-07-28 et affiche la méthode et les codes de diagnostic en cas d’erreur HTTP. Après la mise à jour, utilise **Tester** sans recréer ton connecteur.

1. Dans [Google Cloud – configuration des serveurs MCP Workspace](https://developers.google.com/workspace/guides/configure-mcp-servers), crée un projet et un **client OAuth 2.0 de type Application Web**. Pour ton propre compte, utilise le [mode Personnel](https://support.google.com/cloud/answer/15544987) lorsque disponible. Active les API MCP des services souhaités et choisis le paramètre **Use this client for an AI-powered agent**. Respecte le consentement et les politiques de ton organisation.
2. Dans les URI de redirection autorisés du client, ajoute l’URL exacte affichée dans la fenêtre Connecteurs, par exemple `https://pilot.example.com/auth/connectors/google/callback`. En accès local via un tunnel, l’URL de retour doit correspondre au navigateur (localhost/127.0.0.1 et port). Pour un serveur public HTTPS, aucun tunnel n’est nécessaire.
3. Ajoute un connecteur Google Workspace, saisis le client ID et son secret, puis coche Gmail, Drive, Agenda, Docs, Sheets, Slides, Tasks ou Chat selon tes besoins. En lecture seule, PowerPilot ne demande que des scopes de lecture. Le fournisseur peut imposer des limites supplémentaires, notamment aux fichiers Drive accessibles.
4. Clique **Connecter Google**, ouvre le lien d’autorisation et accepte les permissions souhaitées. Actualise la liste puis **Tester**. Les jetons renouvelables sont gérés par PowerPilot, distinctement de tes comptes IA. Si tu modifies les services, le client OAuth, le niveau d’accès Drive ou la lecture seule globale, reconnecte le compte. **Déconnecter** retire les jetons locaux ; tu peux aussi révoquer l’autorisation dans ton compte Google.

**Accès Google Drive :** dans le formulaire Google Workspace, trois niveaux sont disponibles lorsque Drive est sélectionné. Les connecteurs existants restent en écriture limitée sans reconnexion obligatoire.
- **Lecture seule** : `drive.readonly`, opérations d’écriture Drive masquées et refusées même dans une conversation autorisée en écriture.
- **Écriture limitée** (par défaut) : `drive.readonly` et `drive.file`. La modification concerne les fichiers créés par l’application ou explicitement autorisés pour celle-ci.
- **Accès complet** : `drive.readonly` et `drive`, pour gérer les fichiers selon les droits du compte. Google doit accorder ce scope restreint ; il peut être nécessaire de l’ajouter dans Google Auth Platform → Accès aux données. Le serveur MCP officiel met à la corbeille, sans suppression définitive. Ce niveau s’applique aux conversations déjà autorisées en écriture. La lecture seule globale reste prioritaire ; Docs, Sheets et Slides conservent leurs propres scopes de service.

Un changement de permissions retire le jeton local et exige un nouveau consentement. Si Google fournit une liste de scopes différente du niveau Drive choisi, PowerPilot refuse la connexion. Pour retirer aussi un ancien consentement chez Google, utilise les paramètres de ton compte Google.

PowerPilot appelle directement les [serveurs MCP officiels de Google](https://developers.google.com/workspace/guides/mcp-server-tools) en mode `/mcp/v1`, avec approbation interactive. Si Google demande une confirmation, la carte apparaît dans la conversation : choisis explicitement l’option et confirme ou refuse. Une demande expire après trois minutes ; un tour interrompu n’accorde jamais d’autorisation automatique. Les règles d’administration et les quotas Google restent applicables. Les projets dont un service n’est pas activé peuvent fonctionner partiellement : le test affiche les services en erreur.

### Serveur MCP externe

Ajoute l’URL **Streamable HTTP** (HTTPS de préférence), éventuellement un jeton Bearer fourni par le serveur. Le serveur doit être accessible depuis le contrôleur PowerPilot. Les serveurs HTTP avec sessions et réponses JSON/SSE sont pris en charge. Les transports stdio distants, SSE historique séparé, OAuth dynamique générique et certaines autres formes d’interaction ne sont pas inclus dans cette version. Configure uniquement des serveurs dont tu as confiance.

### Compte GitHub (0.13.2)

Le connecteur **GitHub (compte)** permet de connecter un seul jeton à plusieurs dépôts, sans recréer de connecteur. Il utilise l’API REST officielle GitHub pour les ressources et réutilise les helpers Git HTTPS pour les échanges de code.

1. Crée un [jeton d’accès personnel GitHub](https://github.com/settings/tokens) avec les dépôts autorisés et les permissions nécessaires. Un jeton à permissions fines est préférable lorsque possible : Metadata pour la consultation, Contents pour les commits et releases, Issues et Pull requests pour leur gestion, et les droits de création/administration si tu veux créer ou modifier des dépôts. Certaines organisations exigent une approbation ou un SSO ; PowerPilot ne contourne pas ces restrictions.
2. Dans **Connecteurs**, choisis **GitHub (compte)**, donne un nom au connecteur et colle le jeton. Clique sur **Tester** pour vérifier le compte, puis sur **Dépôts** pour consulter les dépôts accessibles par pages. Le nombre d’outils indique ce que PowerPilot expose, pas une vérification de chaque permission GitHub.
3. Dans les réglages de la conversation ou de l’agent autonome, autorise ce connecteur en lecture ou en écriture. Le jeton reste dans le coffre côté serveur.

Les 27 outils MCP couvrent :

- Identité, organisations, liste paginée des dépôts, métadonnées et branches.
- Création de dépôts personnels ou d'organisation (privés par défaut), modification de la description, branche par défaut et archivage.
- Issues : consultation, création, modification, fermeture/réouverture et commentaires.
- Pull requests : consultation, extraits du diff, création, modification et fusion avec vérification du SHA de tête pour éviter de fusionner un commit différent.
- Releases : consultation, création avec tag, brouillons et publication/modification des brouillons.
- Git : `remote_refs`, `clone`, `fetch`, `push` avec un argument `repository` au format `propriétaire/dépôt`. Le dossier local par défaut est `repositories/propriétaire--dépôt` (sauf noms longs) dans le contexte de chaque conversation. Les identifiants ne sont pas copiés dans Git ; les commits se font avec Git natif et le push via MCP. Fetch/push vérifient que l’URL origin du dossier correspond au dépôt demandé.

En lecture seule, seuls les outils qui ne changent pas GitHub sont exposés (clone et fetch peuvent modifier des fichiers locaux). Toute écriture sur GitHub requiert une confirmation avant exécution, et les règles de GitHub restent applicables. L'intégration par compte ne couvre pas encore GitLab/Forgejo, la suppression de dépôts, les binaires de release ou les workflows Actions ; conserve le connecteur Git générique pour les autres hôtes.

### Git (0.13.1)

Ajoute un connecteur **Git (dépôt HTTPS)** pour chaque dépôt GitHub, GitLab, Forgejo ou serveur Git HTTPS. Indique l’URL de clonage sans identifiants (par exemple `https://github.com/organisation/depot.git`). Pour un dépôt privé, renseigne ton identifiant Git et un jeton d'accès limité à ce dépôt. Pour un dépôt public, ces champs peuvent rester vides. Un jeton avec les droits d'écriture du fournisseur est nécessaire pour publier des commits.

Clique **Tester** : PowerPilot vérifie l'accès en lecture et affiche la branche par défaut. Autorise ensuite le connecteur dans les réglages d'une conversation ou lors du lancement d'un agent. Le test ne valide pas les droits d'écriture ni ne modifie le dépôt. Le premier appel télécharge l'image Git si nécessaire.

| Outil MCP | Fonction |
| --- | --- |
| `remote_refs` | Liste les branches, tags et HEAD du dépôt distant (jusqu'à 500 références). |
| `clone` | Clone le dépôt dans `repositories/<nom>` du dossier de la conversation. Un nom de dossier et une branche peuvent être précisés. |
| `fetch` | Met à jour les branches de suivi `origin/*` et récupère les tags sans fusionner ni modifier les fichiers de travail. |
| `push` | Publie une branche locale vers une branche distante, après approbation explicite. Aucun force-push ou effacement de branche. |

Les agents disposent de Git en natif dans leur conteneur : ils peuvent modifier les fichiers, créer des branches, faire des commits (configurer leur identité Git locale), fusionner ou rebaser. Pour les échanges distants authentifiés, ils utilisent les outils MCP du connecteur, sans récupérer le jeton. Le chemin du dépôt est renvoyé par `clone`. Chaque conversation ou agent a son propre dossier de travail ; les branches servent à échanger les modifications entre eux.

Les identifiants sont conservés côté serveur, comme pour les autres connecteurs. Les helpers Docker sont éphémères : celui qui accède au dépôt distant n'a pas accès au volume des conversations ; celui qui travaille sur la copie locale ne reçoit ni le jeton ni un accès réseau. La lecture seule empêche les push. Les connexions HTTPS vérifient les certificats et n'acceptent pas les redirections ; utilise l'URL exacte du dépôt. Un clone/fetch récupère pour l'instant un miroir temporaire du dépôt avant le transfert local, ce qui peut être coûteux pour de gros dépôts. Les helpers conservent la limite de 90 secondes des connecteurs existants. SSH, Git LFS, sous-modules et API d'hébergement (issues, pull requests) ne sont pas inclus dans cette première intégration.

### Stockage Rclone

Crée un remote à l’aide de [Rclone](https://rclone.org/docs/) sur une machine équipée d’un navigateur si OAuth est nécessaire. Copie la section unique `[nom]` de la sortie de `rclone config show` dans le champ de configuration (ne la publie pas, elle peut contenir des jetons et mots de passe). PowerPilot importe ce remote sous un nom interne. OneDrive, Dropbox, Nextcloud via WebDAV, S3, SFTP et plusieurs backends usuels sont acceptés. Les configurations dépendant d’un autre remote, d’une commande ou d’un fichier local de clés ne sont pas prises en charge. Google Drive passe par **Google Workspace**, pas Rclone.

Le premier test télécharge l’image Docker Rclone si nécessaire. Les outils permettent de lister, lire un texte, créer un dossier, écrire un texte, importer un fichier du stockage dans les pièces jointes de la conversation, envoyer un fichier du dossier de travail et supprimer un fichier après confirmation. Les transferts binaires sont limités à 8 Mio par fichier. Le comportement de suppression dépend du backend (corbeille ou suppression définitive). Les jetons mis à jour par Rclone sont conservés dans son fichier de configuration privé.

### Courriel IMAP/SMTP

Renseigne l’adresse d’expéditeur, l’identifiant, le mot de passe (ou mot de passe d’application) et les serveurs IMAP et SMTP, avec TLS ou STARTTLS. Les deux protocoles utilisent les mêmes identifiants. **Tester** vérifie leur authentification sans envoyer de courriel. Les outils permettent de lister les boîtes, rechercher les en-têtes (par expéditeur, destinataire, sujet, texte), lire un message par UID, récupérer une pièce jointe dans la conversation, marquer lu/non lu, déplacer un message si IMAP MOVE est disponible et envoyer par SMTP avec une pièce jointe facultative. L’envoi attend une confirmation dans le chat. Les messages et transferts sont limités à 8 Mio ; les textes affichés sont bornés. Pour Gmail, utilise Google Workspace. Les fournisseurs exigeant OAuth Microsoft (notamment Outlook) nécessitent un MCP externe compatible ; la connexion Microsoft Graph native n’est pas incluse.

Les opérations Rclone et de messagerie utilisent des conteneurs auxiliaires temporaires sur le réseau Docker bridge avec uniquement leur configuration et fichiers de transfert. Les conteneurs sont supprimés après l’opération ; aucun service permanent supplémentaire. Les données de transfert temporaires sont nettoyées. Le premier accès peut nécessiter un téléchargement d’image et prendre plus de temps. 

### Confidentialité

Les connecteurs sont autohébergés, mais un appel MCP fournit les données demandées au moteur IA sélectionné : elles peuvent donc être traitées par le fournisseur de ce moteur et apparaître dans ses sessions natives et dans l’historique visible de PowerPilot. N’autorise que les services nécessaires, configure les paramètres de confidentialité et de non-entraînement appropriés de ton fournisseur, et respecte les [règles d’utilisation des données Google Workspace](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) et les politiques de ton organisation. Les résultats bruts ne sont pas ajoutés au journal des appels de connecteurs ; les réponses du modèle peuvent contenir des informations issues des services. PowerPilot ne synchronise pas les boîtes ou les disques cloud en masse. La suppression d’un connecteur efface sa configuration locale sans effacer les données du service ni les fichiers déjà transférés.
 
## Mises à jour et développement

Depuis 0.17, **Démarrer → Mises à jour** récupère les nouvelles révisions Git, installe les dépendances natives si leur verrou change, redémarre le serveur et vérifie le démarrage. En cas d'échec, le contrôleur revient à la révision précédente. Les données restent dans `data/` ; sauvegarde-les avant un changement de version important. Les mises à jour du système d'exploitation, Docker et du reverse proxy restent indépendantes.

Commandes locales, dans le dossier d'installation :

```sh
sh powerpilot status
sh powerpilot logs
sh powerpilot restart
sh powerpilot update
```

Pour développer sans service système ni Docker, utilise Node 24+ puis :

```sh
cd app && npm ci --ignore-scripts && cd ..
sh powerpilot foreground
```

Le test réel d'une installation launchd, de Metal et de Docker Desktop/Colima doit être effectué sur un Mac. Le socket Docker sélectionné et les services doivent être accessibles depuis le compte du contrôleur. Le test de démarrage Linux natif est indépendant de Docker.

## Tests

```sh
node --test tests/*.test.mjs
```

Tests de l'authentification, des API, du cycle de mise à jour avec restauration et du gestionnaire Docker simulé. La mise à jour native est testée sur un véritable dépôt Git avec restauration. Les tests des ressources Docker simulent le moteur. Le test réel des conteneurs sur Linux ou macOS nécessite Docker.

Le test navigateur facultatif (onglets et presse-papiers réel) utilise Playwright et Chromium s’ils sont disponibles ; sinon il est ignoré. Pour l’exécuter avec Chromium installé séparément : `CHROMIUM_PATH=/chemin/vers/chromium node --test tests/terminal-ui.test.mjs`.

### 0.16.2 — Dictée vocale progressive

Dans **Paramètres → Transcription**, sélectionner un transcripteur et enregistrer.
- **Whisper local natif (0.17)** : installe d'abord le binaire avec `sh powerpilot whisper` (compilation Whisper.cpp sur Linux ou macOS ; outils Xcode et CMake sont nécessaires sur Mac). Sur Apple Silicon, le build utilise les optimisations Metal disponibles. Si `whisper-server` est déjà installé dans un chemin système standard, il est réutilisé. Tiny, Base, Small, Medium et Large v3 sont téléchargés à la demande et conservés dans `data/transcription/models`. Le processus HTTP natif écoute uniquement sur un port local dynamique et reste chargé en mode Toujours actif ; le mode À la demande le décharge après 15 minutes. Les segments de parole et l'affichage progressif de la dictée sont inchangés. Aucune VM ni Docker n'est requis.
- **OpenAI Realtime** : clé API distincte de l'abonnement ChatGPT, modèle `gpt-live-transcribe` par défaut. Audio 24 kHz PCM, texte provisoire si fourni par le modèle et résultat final après validation du tour. Facturation par le fournisseur.
- **Distant** : URL complète d'un endpoint HTTP `/v1/audio/transcriptions` compatible OpenAI ou `/inference` Whisper.cpp, modèle et jeton facultatif selon le protocole. Utiliser HTTPS (ou un réseau privé de confiance). Le navigateur n'accède jamais directement au serveur tiers.

Tester le microphone dans les paramètres. Le bouton microphone dans la conversation démarre une dictée ; le bouton arrêt la termine et ajoute le texte au brouillon, sans l'envoyer. Annuler abandonne la dictée. HTTPS/localhost et l'autorisation du microphone sont nécessaires. Une dictée à la fois (maximum 3 minutes) ; l’audio local est traité en mémoire et n’est pas conservé. Les fournisseurs externes sont soumis à leurs propres conditions de traitement des données. Les transcripteurs ne sont pas exposés aux agents via MCP dans cette version. Le calcul dans le navigateur est une extension future.

### 0.16.3 — Conversation compacte et navigation mobile

Le champ de rédaction commence sur une seule ligne et s’agrandit avec le texte ; les commandes de pièces jointes, de fichiers partagés, de dictée et d'envoi sont des icônes accessibles. Un indicateur graphique alimenté par les échantillons PCM réels s’affiche pendant la capture vocale (conversation et test de transcription). Les tiroirs mobiles restent sous la barre d’outils, sont mutuellement exclusifs et peuvent être fermés via leur bouton, le bouton de la barre d’outils, l’arrière-plan ou Échap. La sélection d’une action de contexte ferme le tiroir sur mobile.
