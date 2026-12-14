# 📘 Règles de Gestion Officielles — Plateforme CDAR

Ce document formalise l'ensemble des **règles de gestion applicatives, financières, de modération et de sécurité** implémentées sur la plateforme **CDAR** pour les trois profils d'acteurs : **Fan**, **Créateur de Contenu** et **Administrateur / Modérateur**.

---

## 1. Principes transversaux d'intégrité & de sécurité

| Code | Règle | Implémentation technique |
| :--- | :--- | :--- |
| **RG-T1** | **Limite de 2 connexions simultanées** par compte utilisateur. À la 3e connexion, l'utilisateur reçoit un code HTTP `409` sauf s'il active `replace_oldest=true` pour fermer la plus ancienne session. | `UserSession` + `_issue_session_and_token` ([`auth.py`](backend/app/api/auth.py)) |
| **RG-T2** | **Changement de mot de passe sécurisé** : la modification du mot de passe exige `current_password` et révoque immédiatement toutes les autres sessions actives du même compte (seule la session courante reste valide). | `update_my_profile` ([`auth.py`](backend/app/api/auth.py)) |
| **RG-T3** | **Protection des comptes inactifs ou suspendus** : toute requête authentifiée vérifie `is_active == True`. Un compte suspendu reçoit immédiatement HTTP `401` sur toutes ses sessions. | `get_current_user` ([`deps.py`](backend/app/api/deps.py)) |
| **RG-T4** | **Répartition financière 80 / 20** : tout paiement validé (abonnement, PPV, ticket live, pourboire, service libéré) crédite **80 %** au portefeuille net du créateur de contenu (`ArtistWallet`) et retient **20 %** de commission plateforme (`PLATFORM_COMMISSION_PERCENT`). | `MockPaymentGateway` ([`mock_payment_gateway.py`](backend/app/services/mock_payment_gateway.py)), `services.py` |

---

## 2. Règles de gestion — Espace **Fan** (`RG-F*`)

### 2.1 Paiements, abonnements et achats

| Code | Intitulé | Description détaillée | Références code |
| :--- | :--- | :--- | :--- |
| **RG-F1** | **Éligibilité du destinataire et anti auto-paiement** | Un paiement (`checkout`), un pourboire (`tip`) ou un achat de ticket live ne peut cibler qu'un compte **Créateur de Contenu**, **actif** (`is_active == True`) et **certifié KYC** (`kyc_status == verified`). Il est strictement interdit de s'auto-acheter un contenu, s'envoyer un pourboire ou s'offrir un abonnement/ticket. | `_validate_target_artist_for_payment` ([`payments.py`](backend/app/api/payments.py)), [`lives.py`](backend/app/api/lives.py) |
| **RG-F2** | **Intégrité du prix PPV et anti-doublon** | Lors d'un achat unitaire (`ppv_purchase`), le backend vérifie l'existence de la publication PPV, bloque tout achat si le contenu appartient déjà au fan (`ContentPurchase` existant), et rejette toute requête dont le `amount_cfa` envoyé est inférieur au `post.price_cfa` configuré par le créateur de contenu. | `MockPaymentGateway.process_checkout` ([`mock_payment_gateway.py`](backend/app/services/mock_payment_gateway.py)) |
| **RG-F3** | **Tarification serveur des abonnements multi-périodes** | Les abonnements (`daily`, `monthly`, `quarterly`, `yearly`) sont recalculés côté serveur à partir de `SubscriptionTierConfig` via `resolve_subscription_charge`. La souscription d'un palier supérieur (`simple` → `vip` → `super_fan`) désactive automatiquement le renouvellement automatique (`auto_renew = False`) des paliers inférieurs actifs du même créateur de contenu afin d'éviter la double facturation. | `mock_payment_gateway.py`, [`subscription_pricing.py`](backend/app/services/subscription_pricing.py) |
| **RG-F4** | **Gestion du renouvellement et résiliation sans perte d'accès** | Le fan peut basculer `auto_renew` (`PATCH /subscriptions/{sub_id}/auto-renew`) ou résilier la reconduction (`POST /subscriptions/{sub_id}/cancel`). La résiliation coupe uniquement `auto_renew = False` tout en conservant `status = active` jusqu'à `end_date`. | [`subscriptions.py`](backend/app/api/subscriptions.py), [`MySubscriptionsView.jsx`](frontend/src/spaces/fan/MySubscriptionsView.jsx) |
| **RG-F5** | **Comptabilisation dédiée des tickets Live PPV** | L'achat d'un ticket de direct payant génère une transaction typée `TransactionType.LIVE_TICKET` (distincte d'un achat `PPV_PURCHASE` de publication) et crée un enregistrement `LiveTicket` unique. | [`lives.py`](backend/app/api/lives.py), [`mock_payment_gateway.py`](backend/app/services/mock_payment_gateway.py) |

### 2.2 Services personnalisés & classement des fans

| Code | Intitulé | Description détaillée | Références code |
| :--- | :--- | :--- | :--- |
| **RG-F6** | **Protection séquestre et ouverture de litige** | Après acceptation du service par le créateur de contenu, le fan place le montant convenu en séquestre (`payment_status = escrowed`) avec mémorisation de son moyen de paiement (`payment_method`). Tant que les fonds sont en séquestre, le fan (ou le créateur de contenu) peut ouvrir un litige motivé (`POST /services/{request_id}/dispute`), gelant les fonds en `disputed` pour arbitrage Admin. | [`services.py`](backend/app/api/services.py), [`FanServicesView.jsx`](frontend/src/spaces/fan/FanServicesView.jsx) |
| **RG-F7** | **Équité du classement Fan (anti-farming)** | Les compteurs bruts d'écoutes/vues (`PostView.view_count`) restent exacts pour la télémétrie, mais la contribution au **score de classement** d'un fan sur une même publication est plafonnée à **10 vues/écoutes par contenu** (`min(cnt, 10)`), valorisant la diversité des contenus consultés et les réactions authentiques. | `compute_fan_rankings` ([`fan_ranking.py`](backend/app/services/fan_ranking.py)) |

---

## 3. Règles de gestion — Espace **Créateur de Contenu** (`RG-A*`)

| Code | Intitulé | Description détaillée | Références code |
| :--- | :--- | :--- | :--- |
| **RG-A1** | **Hiérarchie tarifaire stricte des paliers VIP** | Lors de la configuration des paliers (`PUT /subscriptions/my-tiers`), les tarifs mensuels doivent respecter une progression croissante : **Simple ≤ VIP ≤ Super Fan**. | `update_my_tiers` ([`subscriptions.py`](backend/app/api/subscriptions.py)) |
| **RG-A2** | **Encadrement des prix PPV** | Tout contenu publié avec `visibility = ppv` doit avoir un tarif unitaire compris entre **500 F CFA** et **250 000 F CFA**. | `create_post` ([`posts.py`](backend/app/api/posts.py)) |
| **RG-A3** | **Verrouillage contractuel et clôture des services** | Une fois qu'un service est accepté (`status == accepted`) ou que le séquestre n'est plus `unpaid`, aucune modification de `proposed_budget_cfa` via les messages de négociation n'est autorisée (`HTTP 400`). Dès qu'un service est **finalisé** (`completed_at` / `payment_status == released`) ou **plus valide** (`declined`, `cancelled`, `blocked_admin`, `refunded`), toute action (réponse, livraison, messagerie, régulation) est bloquée côté backend (`HTTP 400`) et verrouillée visuellement en lecture seule sur les écrans Fan, Créateur de Contenu et Admin. | `send_service_message`, `_is_service_locked` ([`services.py`](backend/app/api/services.py)), [`FanServicesView.jsx`](frontend/src/spaces/fan/FanServicesView.jsx), [`ArtistServicesView.jsx`](frontend/src/spaces/artist/ArtistServicesView.jsx) |
| **RG-A4** | **Boucle de rejet et resoumission KYC transparente** | Lorsque l'administrateur rejette une candidature KYC, le motif exact (`kyc_rejection_reason`) est enregistré, notifié au créateur de contenu et affiché sur son écran d'attente. Le créateur de contenu peut corriger ses justificatifs (recto/verso/MoMo) et resoumettre (`resubmit_kyc = True`), ce qui remet le statut à `pending` et efface l'ancien motif de refus. | `ArtistPendingValidationView.jsx`, `auth.py`, `admin.py` |
| **RG-A5** | **Protection du compte Mobile Money certifié** | Un créateur de contenu déjà certifié (`kyc_status == verified`) qui souhaite changer un numéro `payout_momo_number` existant doit obligatoirement fournir son `current_password`. | `update_my_profile` ([`auth.py`](backend/app/api/auth.py)) |
| **RG-A6** | **Seuil d'approbation financière des retraits (≥ 50 000 F CFA)** | Les retraits compris entre **5 000** et **49 999 F CFA** sont exécutés instantanément (`completed`), sous réserve que le créateur de contenu soit actif et certifié KYC. Tout retrait **≥ 50 000 F CFA** passe au statut `pending`, réserve immédiatement la somme sur `available_balance_cfa`, et attend la validation d'un Super Admin. `total_withdrawn_cfa` n'est incrémenté qu'à la validation finale. | `process_payout` ([`mock_payment_gateway.py`](backend/app/services/mock_payment_gateway.py)), [`PayoutModal.jsx`](frontend/src/spaces/payment/PayoutModal.jsx) |

---

## 4. Règles de gestion — Espace **Admin & Modération** (`RG-AD*`)

| Code | Intitulé | Description détaillée | Références code |
| :--- | :--- | :--- | :--- |
| **RG-AD1** | **Séparation des privilèges (`Admin` vs `Super Admin`)** | Les opérations courantes de modération (KYC, contenus, lives, lecture des statistiques et services) utilisent `require_admin` (`SUPER_ADMIN` ou `MODERATOR`). Les actions critiques à impact financier ou sur les comptes (validation des retraits ≥ 50 000 F CFA, suspension/réactivation de compte) exigent `require_super_admin`. | `require_admin`, `require_super_admin` ([`deps.py`](backend/app/api/deps.py)) |
| **RG-AD2** | **Motivation et notification des décisions KYC** | L'approbation efface `kyc_rejection_reason` et envoie une notification de certification. Le rejet enregistre un motif structuré (`RejectArtistRequest.reason`, avec valeur par défaut explicite si omis) et notifie le créateur de contenu. | `approve_artist`, `reject_artist` ([`admin.py`](backend/app/api/admin.py)), [`AdminKycTab.jsx`](frontend/src/spaces/admin/AdminKycTab.jsx) |
| **RG-AD3** | **Arbitrage des litiges sur services personnalisés** | Depuis la supervision des services, l'administration peut arbitrer tout service en statut `escrowed` ou `disputed` via `force_release` (crédite 80 % au portefeuille créateur de contenu + crée la transaction + clôture) ou `force_refund` (remboursement marqué `refunded` + annulation + notification fan). | `regulate_service_request_admin` ([`services.py`](backend/app/api/services.py)), [`AdminServicesMonitoringTab.jsx`](frontend/src/spaces/admin/AdminServicesMonitoringTab.jsx) |
| **RG-AD4** | **Quarantaine automatique des publications signalées** | À **3 signalements distincts**, la publication passe en `sensitivity_status = flagged`. À partir de **5 signalements distincts**, elle est automatiquement placée en quarantaine (`sensitivity_status = pending_review`, `is_published = False`) jusqu'à revue manuelle d'un modérateur. | `report_post` ([`posts.py`](backend/app/api/posts.py)) |
| **RG-AD5** | **Contrôle manuel des retraits ≥ 50 000 F CFA** | Via `GET /admin/payouts` et `POST /admin/payouts/{id}/review`, le Super Admin approuve (`approve` → `completed`, incrémente `total_withdrawn_cfa`, notifie le créateur de contenu) ou rejette (`reject` → `rejected`, recrédite intégralement `available_balance_cfa`, notifie le créateur de contenu). | [`admin.py`](backend/app/api/admin.py), [`AdminGovernanceTab.jsx`](frontend/src/spaces/admin/AdminGovernanceTab.jsx) |
| **RG-AD6** | **Suspension de compte avec révocation instantanée & Journal d'Audit** | La suspension (`POST /admin/users/{id}/suspend`) exige un motif (≥ 5 caractères), bloque les comptes non Super Admin, désactive instantanément toutes leurs sessions actives (`UserSession`), et toute action sensible d'administration (KYC, modération post/live, arbitrage service, retrait, suspension/réactivation) est journalisée de manière immuable dans `admin_audit_logs` consultable via `GET /admin/audit-logs`. | `AdminAuditLog` ([`user.py`](backend/app/models/user.py)), [`audit_service.py`](backend/app/services/audit_service.py), [`AdminGovernanceTab.jsx`](frontend/src/spaces/admin/AdminGovernanceTab.jsx) |

---

## 5. Couverture par tests automatisés

La conformité de ces règles est vérifiée dans [`tests/test_business_rules.py`](backend/tests/test_business_rules.py) en complément des suites existantes (`test_session_limit.py`, `test_become_artist.py`, `test_artist_certification_badge.py`, `test_subscription_periods.py`, `test_fan_ranking.py`).
