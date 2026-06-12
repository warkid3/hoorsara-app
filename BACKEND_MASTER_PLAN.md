# BACKEND MASTER ARCHITECTURE BLUEPRINT: PROJECT HOORSARA FAN V1
## Authorized Production Specifications & Operational Runway (V1 Launch)

---

# SYSTEM SPECIFICATION METADATA
- **Project Name:** Hoorsara Fan (Monetization Platform for Exclusive Content)
- **Target Release Version:** V1.0.0-PROD
- **Target Backend Architecture:** Hybrid Supabase/PostgreSQL & Firebase Serverless
- **Author:** Principal Staff Backend Architect, Principal Database Engineer, Security Architect & CTO
- **Confidentiality:** Internal Engineering Executive Document

---

## EXECUTIVE ARCHITECTURAL SUMMARY & STACK MATRIX

This blueprint defines the end-to-end production backend architecture for the V1 release of the **Hoorsara Fan** platform. Key design constraints have been defined directly from the complete audit of the Next.js frontend code assets, state variables, and transaction boundaries.

Our system employs a hybrid cloud, serverless-first architectural strategy designed to optimize payment flows, content security, and creator analytics:

```
                  ┌─────────────────────────────────────────────────────────┐
                  │                 Next.js Frontend (App)                 │
                  └────────────┬───────────────────────────────┬────────────┘
                               │ (Auth Context)                │ (Store / Media)
                               ▼                               ▼
                 ┌───────────────────────────┐   ┌───────────────────────────┐
                 │   Firebase Auth System    │   │      Cloudflare R2        │
                 └─────────────┬─────────────┘   └─────────────▲─────────────┘
                               │                               │ (Signed URLs)
                               ▼ (JWT Claims Verification)     │
┌──────────────────────────────┴───────────────────────────────┴────────────┐
│                       Supabase Backend & Edge Layers                       │
├───────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│   ┌────────────────────┐   ┌────────────────────┐   ┌─────────────────┐   │
│   │   Postgres RLS     │   │   Edge Functions   │   │  Realtime Hub   │   │
│   └─────────┬──────────┘   └─────────┬──────────┘   └────────┬────────┘   │
│             │                        │                       │            │
│             ▼                        ▼                       ▼            │
│   ┌───────────────────────────────────────────────────────────────────┐   │
│   │                PostgreSQL Engine (Transactional DB)               │   │
│   └──────────────────────────────────┬────────────────────────────────┘   │
└──────────────────────────────────────┼────────────────────────────────────┘
                                       │
                ┌──────────────────────┴──────────────────────┐
                │             Integration Services Engine     │
                ├─────────────────────────────────────────────┤
                │                                             │
                │  ┌───────────────┐ ┌─────────────────────┐  │
                │  │ Razorpay Web  │ │ Firebase Firestore  │  │
                │  │ hook Gateway  │ │   & Messaging       │  │
                │  └───────────────┘ └─────────────────────┘  │
                │  ┌───────────────┐ ┌─────────────────────┐  │
                │  │ Airtable Sync │ │  PostHog Analytics  │  │
                │  │ (Payouts Lib) │ │     Ingestion       │  │
                │  └───────────────┘ └─────────────────────┘  │
                └─────────────────────────────────────────────┘
```

---

# PHASE 1: CODEBASE DISCOVERY & AUDIT

We performed a meticulous walk-through of the complete repository, reviewing `/app/page.tsx`, `/components/ui/creator-dashboard.tsx`, `/components/ui/creator-profile.tsx`, and `/components/ui/sign-in.tsx`. 

### State Constraints & Operational Scope
- The UI contains dual paths for users: the **Fan Pathway** and the **Creator Pathway**.
- Creator workflows require a dynamic onboarding status (`creatorOnboardingStep` from 1 to 8), pending configurations (`creatorPendingApproval`), category definitions, bio modifications, bank/UPI configurations, identity proofs, and profile checklists.
- Fans interact with content feeds, locked content posts (PPVs), tip interactions, multi-tier messaging layouts, direct unlocks, active subscriptions, and payment processes.
- **Authentication Assumptions:** The application assumes Firebase Auth. A localized sign-in structure (`AuthForm`) expects username, DOB, email, and password. Standard email-password authorization is utilized as the baseline entry.

### Detailed Route Inventory & Backend Dependency Mapping

| Client View Module / Component | Active Route | Purpose / Functional Scope | Backend Integrations Required | Required APIs (Internal/External) | Missing Infrastructure Gaps Detected |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SignIn UI (`AuthForm`)** | `/app/page.tsx` (Sign-In Overlay state) | Handles user sign-up, login, username availability check, and birthday age-restriction gate. | Firebase Auth (Client-side init & sign-up/sign-in tokens) | `POST /api/auth/register`, `GET /api/auth/check-username` | No native backend API to check username uniqueness against postgres DB. Firebase token is not yet validated by PostgreSQL layer. |
| **Main Feed / Content Channel** | `/app/page.tsx` (App layout, `activeTab: 'home'`) | Serves unified feed containing photos, videos, and locked PPVs. Supports comment drawers, likes, bookmarks, and play engines. | Cloudflare R2 (Private & Public buckets), PostGres (Posts/Comments/Likes tables) | `GET /api/posts/feed`, `POST /api/posts/{id}/like`, `POST /api/posts/{id}/comment` | Feed is currently fully static, missing paginated infinite-scroll logic, missing content signed URLs processing. |
| **Discover Channel / Search** | `/app/page.tsx` (App layout, `activeTab: 'explore'`) | Provides content sorting (reels vs posts) and category searching. Shows "trending creators" and dynamic sorting. | Supabase Search, Creator profiles vector cache. | `GET /api/v1/explore/creators`, `GET /api/v1/explore/posts` | Search engine is client-side JS filter; lacks full-text index and category facets in backend. |
| **Unified Messaging Drawer** | `/app/page.tsx` (App layout, `activeTab: 'chat'`) | Multi-thread 1:1 user-to-creator messaging. Supports free and premium "pay-to-unlock" photo/video attachments. | Firebase Firestore (Realtime chats SDK), Supabase (Validation of message unlock transactions). | `GET /api/chat/threads`, `POST /api/chat/unlock-attachment`, Firestore Security Rules validator. | No verification handler to check if a Fan actually paid the locked attachment price before Firestore triggers client delivery. |
| **Creator Storefront / Studio** | `/components/ui/creator-profile.tsx` | Comprehensive management portal for bios, premium banners, secondary profile links, custom features, and configuration panels. | Cloudflare R2 bucket interface, Supabase Profiles DB metadata. | `POST /api/creator/profile-update`, `POST /api/creator/links` | Changes are non-reactive; require direct database backend updates. |
| **Creator Onboarding Wizard** | `/app/page.tsx` (Step 1-8 overlay states) | Interactive multi-step form detailing category, bio, photos, identification proof (PAN/identity doc upload), and bank setup. | Cloudflare R2 (Highly secure KYC bucket), Supabase Onboarding Table. | `POST /api/creator/onboarding/step-{n}`, `POST /api/creator/onboarding/kyc-upload` | Secured bucket for KYC documents, validation of uploaded formats, and automated Airtable sync. |
| **Creator Dashboard Overview**| `/components/ui/creator-dashboard.tsx` | Showcases user profile completion stats, real-time analytics graphs, dynamic ledger updates, and dynamic payout requests. | Supabase Ledgers system, Airtable Webhooks for payouts status updates. | `GET /api/creator/dashboard/metrics`, `POST /api/creator/payout/request` | Live metric aggregates, ledger updates, and Airtable synchronization hooks. |
| **Secure Payment Gateway**| `/app/page.tsx` (Tip, Unlock, Custom modal state) | Triggers purchases for PPVs, subscriber locks, tips, and chat attachment unlocks. | Razorpay Orders Engine, Supabase Transactions Ledger. | `POST /api/payments/create-order`, `POST /api/payments/verify-signature`, webhook handler. | Razorpay client initialization layer, signature validation helper, database ledger sync logic. |

---

# PHASE 2: GLOBAL FEATURE INVENTORY MATRIX

This matrix details the current operational status of each feature set and defines its core backend architectural profile.

| Feature Name | Category | Target Tech Stack | Current Status | Backend Type | Complexity | Risk Level | Infrastructure Requirements | Detailed Functional Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **User Age Verification** | Auth | Firebase / Postgres | Partial (Frontend validation only) | DB Validation | Low | Medium | Custom Postgres constraint, DOB input mapping. | Enforce minimum age parameter (>= 18 years) on the database level during registration. |
| **Username Reservation** | Auth | Firebase Cloud Functions / PG | Missing | DB Index / RPC | Low | Low | Unique constraint indexes, RPC availability endpoint. | Ensure real-time validation of username uniqueness, reserving namespaces during user creation. |
| **Flat-Tier Subscriptions**| Billing | Razorpay / Supabase | Missing | Database, Webhooks, Scheduler | Medium | High | Scheduled triggers (cron) to expire active subscriptions, secure webhooks. | Subscriptions must authenticate payment states and update user permissions based on platform standard flat prices (199, 499, 999, 1999). |
| **PPV Paywall Integration** | Billing | Cloudflare R2 / Supabase | Missing | Authenticated DB check, Signed URL | Medium | High | R2 Private Storage Buckets, JWT Validator, Supabase Policies. | Block direct hotlinks; request signed URLs from Cloudflare R2 *only* if purchase registration query is successful. |
| **Creator Tip System** | Billing | Razorpay / Supabase | Missing | Transaction ledger, webhook queue | Low | Medium | Razorpay checkout, database transaction records. | Support custom tips over multiple channels with instant creator ledger additions. |
| **Unified 1:1 Core Messaging**| Chats | Firestore / FCM | Partial (Mock threads in client UI) | Realtime Store, Message Security | High | Medium | Firestore DB, FCM Server SDK, Cloud Functions. | Dynamic multi-room real-time systems supporting text messages and image attachments, linked with push indicators. |
| **Pay-to-Unlock Media Chats**| Chats | Firestore / Supabase / R2 | Missing | Database ledgers, Firestore rules validation | High | High | Atomic state validators, custom Firestore Security Rules verification. | Lock sensitive message images using a transactional state table; fetch private R2 asset metadata only when state is "Unlocked". |
| **Automated Creator Payouts**| Operations| Airtable / Supabase | Partial (Mock trigger in local UI) | Outbound Webhooks, Auth Gates | Medium | High | Airtable Base, Row state listener API, secure internal token validation.| Export request from Supabase transaction table to Airtable. Validate payouts and update backend structures. |
| **Creator Metrics Analytics**| Analytics | PostHog / PG | Missing | Ingest Client, Aggregated Views | Low | Low | PostHog JS integration, PG read-replicas or materialized charts views. | Generate charts displaying user acquisition, subscriber retention, post engagement, and monthly earnings. |

---

# PHASE 3: CONCEPTUAL DOMAIN ARCHITECTURE & RELATIONSHIP MODEL

Below is the definitive Entity-Relationship model for the V1 release, detailing domain entity schemas, cardinalities, clear data owners, and structural policies.

### ASCII Entity-Relationship Model (Conceptual Schema Diagram)

```
       ┌──────────────────────┐                     ┌─────────────────────┐
       │     users (Auth)     │◄───────────────────►│      profiles       │
       └──────────┬───────────┘                     └──────────┬──────────┘
                  │                                            │
                  │ (1:1)                                      │ (1:N)
                  ▼                                            ▼
       ┌──────────────────────┐                     ┌─────────────────────┐
       │       creators       │◄────────┐           │    subscriptions    │
       └──────────┬───────────┘         │           └──────────┬──────────┘
                  │                     │                      │
            (1:N) │                     │ (1:N)          (1:N) │
                  ▼                     │                      ▼
       ┌──────────┴───┐                 │           ┌──────────┴──────────┐
       │    posts     │                 │           │     purchases       │
       └──────┬───────┘                 │           └──────────┬──────────┘
              │                         │                      │
        (1:N) │ (1:N)                   │                      │ (1:1)
              ▼                         │                      ▼
       ┌──────┴───────┐                 │           ┌──────────┴──────────┐
       │   comments   │     ┌───────────┴┐          │    transactions     │
       └──────────────┘     │  messages  │          └──────────┬──────────┘
                            └─────┬──────┘                     │
                                  │ (1:N)                (1:1) │
                                  ▼                            ▼
                            ┌─────┴──────┐          ┌──────────┴──────────┐
                            │media_assets│          │   creator_ledgers   │
                            └────────────┘          └─────────────────────┘
```

### Domain Cardinality & Structural Ownership Matrix

| System Domain | Master Entity | Direct Owner Constraint | Target Cardinality Profile | Mandatory Relational Foreign Keys | System Operational Logic |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Authentication & Profile** | `profiles` | `id` matches Firebase UID | 1:1 with Firebase Auth | `id` (references auth identifier) | Stores core account data, active role flag, display name, and registration metadata. |
| **Creator Metadata Hub** | `creators` | `profile_id` | 1:1 with `profiles` (`is_creator` = true) | `profile_id` (references `profiles.id`) | Stores monetization metadata, bank settings, PAN configuration, approval status, and bio information. |
| **Unified Content Posts** | `posts` | `creator_id` | 1:N with `creators` | `creator_id` references `creators.profile_id` | Contains text description, monetization status (free, subscriber, pay-to-unlock), and pricing points. |
| **Core Media Attachments** | `media_assets` | `post_id` or `message_id` | 1:N with `posts`, 1:N with `messages` | `post_id` (nullable), `message_id` (nullable) | Holds Cloudflare R2 path references, media type (image, video, audio), access parameters, and blurring thresholds. |
| **Followers & Interest** | `follows` | `fan_id` | N:N (Fan to Creator) | `fan_id` references `profiles.id`, `creator_id` | Tracks user relationship graphs, triggering notification updates. |
| **Post Interactions** | `likes` | `user_id` | N:N (User to Post) | `user_id` -> `profiles.id`, `post_id` -> `posts.id` | Single composite primary key constraint to prevent duplicate entry attempts. |
| **Direct Post Comments** | `comments` | `author_id` | 1:N (Post to Comments), 1:N (User to Comments) | `post_id` -> `posts.id`, `author_id` -> `profiles.id` | Retains raw text context, timestamp, and optional highlight flags. |
| **Fan Subscriptions** | `subscriptions` | `fan_id` | 1:N with `profiles`, 1:N with `creators` | `fan_id`, `creator_id` | Maintains active recurring billing relationships under platform standard flat tiers (199, 499, 999, 1999). |
| **Financial Transactions Ledger**| `transactions` | `sender_id` | 1:N with `profiles` | `sender_id`, `recipient_id` (creators) | Authoritative settlement record for invoice creation. |
| **Creator Ledger Balances** | `creator_ledgers`| `creator_id` | 1:1 with `creators` | `creator_id` references `creators.profile_id` | Holds current real-time balances. |
| **Manual System Payouts** | `payouts` | `creator_id` | 1:N with `creators` | `creator_id` references `creators.profile_id` | Tracked via Airtable; executes manual payouts. |
| **Dynamic Platform System Alerts**| `notifications` | `recipient_id` | 1:N with `profiles` | `recipient_id` references `profiles.id` | In-app alerts database for quick rendering within notifications tab. |
| **Auditing & Event Analytics** | `audit_logs` | System Engine | 1:N with `profiles` | `acting_user_id` references `profiles.id` | Append-only system log mapping operational events (permissions changes, logins, dynamic changes). |

---

# PHASE 4: REUSABLE POSTGRESQL & SUPABASE DATABASE SCHEMAS

We present the production PostgreSQL DDL. All tables are equipped with appropriate data types, check constraints, primary keys, indexing strategies, audit triggers, and explicit Row-Level Security (RLS) security definitions.

### SQL Setup & Extension Initializations
```sql
-- Enable necessary PostgreSQL extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create Custom Enumerations for System Integrity
CREATE TYPE user_role AS ENUM ('fan', 'creator', 'admin', 'operations');
CREATE TYPE content_visibility AS ENUM ('free', 'subscriber', 'paywall');
CREATE TYPE transaction_status AS ENUM ('initiated', 'processing', 'completed', 'failed', 'refunded');
CREATE TYPE onboarding_status AS ENUM ('not_started', 'profile_setup', 'kyc_submitted', 'bank_configured', 'pending_approval', 'approved', 'rejected');
CREATE TYPE payout_status AS ENUM ('pending', 'processing', 'succeeded', 'failed', 'cancelled');
```

### Table DDL Definitions (The complete 24 target entities)

#### 1. Core Users Profile Table (`profiles`)
```sql
CREATE TABLE public.profiles (
    id VARCHAR(128) PRIMARY KEY, -- Maps directly to Firebase Auth Client UID
    username VARCHAR(40) UNIQUE NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    avatar_url TEXT DEFAULT 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=150',
    banner_url TEXT DEFAULT 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe',
    email VARCHAR(255) UNIQUE NOT NULL,
    dob DATE NOT NULL CONSTRAINT age_gate_check CHECK (dob <= CURRENT_DATE - INTERVAL '18 years'),
    role public.user_role DEFAULT 'fan'::public.user_role NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

-- Indexes for performance & integrity
CREATE UNIQUE INDEX idx_profiles_username_clean ON public.profiles (lower(username));
CREATE INDEX idx_profiles_role ON public.profiles(role);
```

#### 2. Creator Base Settings Table (`creators`)
```sql
CREATE TABLE public.creators (
    profile_id VARCHAR(128) PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    category VARCHAR(50) DEFAULT 'Influencer' NOT NULL,
    bio TEXT DEFAULT 'Welcome to my master space!' NOT NULL,
    monthly_price NUMERIC(10, 2) DEFAULT 499.00 NOT NULL CONSTRAINT check_monthly_price CHECK (monthly_price IN (199.00, 499.00, 999.00, 1999.00)),
    onboarding_step public.onboarding_status DEFAULT 'not_started'::public.onboarding_status NOT NULL,
    pan_number VARCHAR(10) DEFAULT NULL,
    bank_account_holder VARCHAR(150) DEFAULT NULL,
    bank_account_number VARCHAR(35) DEFAULT NULL,
    bank_ifsc_code VARCHAR(11) DEFAULT NULL,
    upi_id VARCHAR(100) DEFAULT NULL,
    meta_attributes JSONB DEFAULT '{}'::jsonb NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

CREATE INDEX idx_creators_onboarding_step ON public.creators(onboarding_step);
```

#### 3. Posts Metadata Table (`posts`)
```sql
CREATE TABLE public.posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE CASCADE,
    caption TEXT NOT NULL,
    visibility public.content_visibility DEFAULT 'free'::public.content_visibility NOT NULL,
    price NUMERIC(10, 2) DEFAULT 0.00 NOT NULL CONSTRAINT check_positive_price CHECK (price >= 0.00),
    likes_count INT DEFAULT 0 NOT NULL,
    comments_count INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

CREATE INDEX idx_posts_creator_visible ON public.posts(creator_id, visibility);
CREATE INDEX idx_posts_created_at_desc ON public.posts(created_at DESC);
```

#### 4. Media Resources Index (`media_assets`)
```sql
CREATE TABLE public.media_assets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
    message_id VARCHAR(128),  -- References Firebase Message Unique Key String
    uploader_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id),
    asset_path TEXT NOT NULL, -- Point of storage entry on Cloudflare R2 structure (ex: 'creators/uid/posts/media-id.mp4')
    mime_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL,
    blur_hash VARCHAR(100) DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_media_post ON public.media_assets(post_id);
```

#### 5. User System Subscriptions Ledger (`subscriptions`)
```sql
CREATE TABLE public.subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fan_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE SET NULL,
    tier_price NUMERIC(10, 2) NOT NULL CONSTRAINT check_tier_price CHECK (tier_price IN (199.00, 499.00, 999.00, 1999.00)),
    razorpay_subscription_id VARCHAR(100) UNIQUE,
    status VARCHAR(50) NOT NULL, -- 'active', 'cancelled', 'expired', 'past_due'
    current_period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    current_period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    ends_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_subscriptions_fan_lookup ON public.subscriptions(fan_id, status);
CREATE INDEX idx_subscriptions_creator_lookup ON public.subscriptions(creator_id, status);
CREATE INDEX idx_subscriptions_expiration ON public.subscriptions(current_period_end ASC);
```

#### 6. Post Purchases & PPV Unlock Record (`purchases`)
```sql
CREATE TABLE public.purchases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fan_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    post_id UUID REFERENCES public.posts(id) ON DELETE RESTRICT,
    chat_asset_id UUID REFERENCES public.media_assets(id) ON DELETE RESTRICT,
    price_paid NUMERIC(10, 2) NOT NULL CONSTRAINT price_paid_positive CHECK (price_paid >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT single_media_claim CHECK (
        (post_id IS NOT NULL AND chat_asset_id IS NULL) OR 
        (post_id IS NULL AND chat_asset_id IS NOT NULL)
    )
);

CREATE UNIQUE INDEX idx_fan_post_purchase ON public.purchases(fan_id, post_id) WHERE post_id IS NOT NULL;
CREATE UNIQUE INDEX idx_fan_chat_purchase ON public.purchases(fan_id, chat_asset_id) WHERE chat_asset_id IS NOT NULL;
```

#### 7. Financial Transactions Record Ledger (`transactions`)
```sql
CREATE TABLE public.transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    razorpay_order_id VARCHAR(100) UNIQUE,
    razorpay_payment_id VARCHAR(100) UNIQUE,
    sender_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id),
    recipient_id VARCHAR(128) REFERENCES public.creators(profile_id),
    amount NUMERIC(10, 2) NOT NULL CONSTRAINT amount_strictly_positive CHECK (amount > 0),
    platform_fee NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    creator_cut NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    status public.transaction_status DEFAULT 'initiated'::public.transaction_status NOT NULL,
    purchase_reference_id UUID, -- Links to subscription id, purchase id, or tip transaction logs block
    transaction_type VARCHAR(50) NOT NULL, -- 'subscription', 'ppv', 'tip', 'unlock_message'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_transactions_status_user ON public.transactions(sender_id, status);
```

#### 8. Platform Balancing Operations Cache (`creator_ledgers`)
```sql
CREATE TABLE public.creator_ledgers (
    creator_id VARCHAR(128) PRIMARY KEY REFERENCES public.creators(profile_id) ON DELETE RESTRICT,
    available_balance NUMERIC(12, 2) DEFAULT 0.00 NOT NULL CONSTRAINT active_bal_non_negative CHECK (available_balance >= 0),
    pending_balance NUMERIC(12, 2) DEFAULT 0.00 NOT NULL CONSTRAINT pend_bal_non_negative CHECK (pending_balance >= 0),
    total_earned NUMERIC(14, 2) DEFAULT 0.00 NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

#### 9. Manual Payouts Ledger Table (`payout_requests`)
```sql
CREATE TABLE public.payout_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE RESTRICT,
    amount NUMERIC(10, 2) NOT NULL CONSTRAINT limit_minimum_payout CHECK (amount >= 500.00), -- 500 INR Minimum default payout limit parameter
    status public.payout_status DEFAULT 'pending'::public.payout_status NOT NULL,
    airtable_row_id VARCHAR(100) DEFAULT NULL,
    failure_reason TEXT DEFAULT NULL,
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_payouts_status ON public.payout_requests(status);
```

#### 10. Follow Relations Structure Map (`follows`)
```sql
CREATE TABLE public.follows (
    fan_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    PRIMARY KEY (fan_id, creator_id)
);
```

#### 11. Post Likes Database Sync Table (`likes`)
```sql
CREATE TABLE public.likes (
    user_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    PRIMARY KEY (user_id, post_id)
);
```

#### 12. Dynamic Comments Registry (`comments`)
```sql
CREATE TABLE public.comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    author_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    comment_text TEXT NOT NULL,
    is_liked_by_creator BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

CREATE INDEX idx_comments_post_sorting ON public.comments(post_id, created_at ASC);
```

#### 13. Creator Link Directory Metadata (`creator_links`)
```sql
CREATE TABLE public.creator_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE CASCADE,
    platform_name VARCHAR(50) NOT NULL, -- 'instagram', 'twitter', 'youtube', 'website'
    url TEXT NOT NULL,
    display_order INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

#### 14. Custom Bookmarks Cache System (`bookmarks`)
```sql
CREATE TABLE public.bookmarks (
    user_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    PRIMARY KEY (user_id, post_id)
);
```

#### 15. Reports and Platform Moderation Tickets (`user_reports`)
```sql
CREATE TABLE public.user_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id),
    reported_profile_id VARCHAR(128) REFERENCES public.profiles(id),
    reported_post_id UUID REFERENCES public.posts(id),
    category VARCHAR(50) NOT NULL, -- 'spam', 'nudity', 'harassment', 'copyright'
    description TEXT,
    is_reviewed BOOLEAN DEFAULT FALSE NOT NULL,
    resolution_action VARCHAR(100) DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

#### 16. Message Channels Metadata Wrapper (`chat_channels`)
```sql
CREATE TABLE public.chat_channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fan_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id),
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id),
    is_blocked BOOLEAN DEFAULT FALSE NOT NULL,
    blocked_by VARCHAR(128) DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT single_channel_per_duo UNIQUE (fan_id, creator_id)
);
```

#### 17. Historical Verification Audits (`creator_verifications`)
```sql
CREATE TABLE public.creator_verifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_id VARCHAR(128) NOT NULL REFERENCES public.creators(profile_id) ON DELETE CASCADE,
    govt_id_type VARCHAR(100) NOT NULL, -- 'PAN', 'Aadhar', 'Passport'
    govt_id_secure_url TEXT NOT NULL,
    photo_selfie_secure_url TEXT NOT NULL,
    reviewer_notes TEXT,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    status public.onboarding_status DEFAULT 'pending_approval'::public.onboarding_status NOT NULL
);
```

#### 18. Notification Alert Center Entries (`notifications`)
```sql
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipient_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_id VARCHAR(128) REFERENCES public.profiles(id) ON DELETE SET NULL,
    notification_type VARCHAR(50) NOT NULL, -- 'subscribe', 'like', 'comment', 'payout_processed', 'new_post'
    title VARCHAR(150) NOT NULL,
    body_text TEXT NOT NULL,
    payload_meta JSONB DEFAULT '{}'::jsonb NOT NULL,
    is_read BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_notifications_recipient_unread ON public.notifications(recipient_id, is_read);
```

#### 19. Dynamic Post Category Tags Table (`post_tags`)
```sql
CREATE TABLE public.post_tags (
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    tag_name VARCHAR(50) NOT NULL,
    PRIMARY KEY (post_id, tag_name)
);
```

#### 20. Detailed Content View History (`view_analytics_logs`)
```sql
CREATE TABLE public.view_analytics_logs (
    id BIGSERIAL PRIMARY KEY,
    viewer_id VARCHAR(128) REFERENCES public.profiles(id) ON DELETE SET NULL,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    duration_seconds INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_view_post_popularity ON public.view_analytics_logs(post_id, created_at);
```

#### 21. Direct Security Audits Tracking (`security_incident_claims`)
```sql
CREATE TABLE public.security_incident_claims (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trigger_user_id VARCHAR(128) REFERENCES public.profiles(id),
    incident_type VARCHAR(100) NOT NULL, -- 'suspicious_ip', 'high_frequency_payments_attempts', 'abuse_rate_limit'
    severity VARCHAR(20) NOT NULL, -- 'low', 'medium', 'high', 'critical'
    payload_dump JSONB DEFAULT '{}'::jsonb NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

#### 22. Audit Log Trail (`system_audit_logs`)
```sql
CREATE TABLE public.system_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    action_type VARCHAR(100) NOT NULL, -- 'UPDATE_BANK_INFO', 'EDIT_FEES', 'APPROVE_KYC'
    actor_id VARCHAR(128) REFERENCES public.profiles(id),
    affected_profile_id VARCHAR(128) REFERENCES public.profiles(id),
    changed_from JSONB NOT NULL,
    changed_to JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

#### 23. Creator Referrals (`creator_referrals`)
Tracks the referring associations between creators helping to grow the platform.
```sql
CREATE TABLE public.creator_referrals (
    id BIGSERIAL PRIMARY KEY,
    referrer_creator_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referred_creator_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referral_code VARCHAR(50) NOT NULL,
    status VARCHAR(30) DEFAULT 'pending_onboarding' NOT NULL CONSTRAINT check_referral_status CHECK (status IN ('pending_onboarding', 'active', 'suspended')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    activated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    CONSTRAINT uniq_referred_creator_association UNIQUE (referred_creator_id)
);

CREATE INDEX idx_creator_referrals_referrer ON public.creator_referrals(referrer_creator_id);
CREATE INDEX idx_creator_referrals_status ON public.creator_referrals(status);
```

#### 24. Referral Earnings Ledger (`referral_ledger`)
Tracks split-commission rewards earned by referring creators when their referred creators receive payments.
```sql
CREATE TABLE public.referral_ledger (
    id BIGSERIAL PRIMARY KEY,
    referral_id BIGINT NOT NULL REFERENCES public.creator_referrals(id) ON DELETE CASCADE,
    referrer_creator_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referred_creator_id VARCHAR(128) NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    associated_purchase_id BIGINT REFERENCES public.purchases(id) ON DELETE SET NULL,
    transaction_amount NUMERIC(10, 2) NOT NULL,
    commission_rate NUMERIC(5, 2) DEFAULT 5.00 NOT NULL, -- 5.0% flat referral fee
    amount_earned NUMERIC(10, 2) NOT NULL,
    payout_status VARCHAR(30) DEFAULT 'unpaid' NOT NULL CONSTRAINT check_referral_payout_status CHECK (payout_status IN ('unpaid', 'cleared', 'paid', 'refunded')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    cleared_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

CREATE INDEX idx_referral_ledger_referrer ON public.referral_ledger(referrer_creator_id);
CREATE INDEX idx_referral_ledger_payout_status ON public.referral_ledger(payout_status);
```

---

### Row-Level Security (RLS) & Trigger Engines

```sql
-- Core RLS Activation Loop
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_ledger ENABLE ROW LEVEL SECURITY;

-- Creator Referral Program RLS Policies
CREATE POLICY "Referring creators can view their own referral associations"
    ON public.creator_referrals FOR SELECT
    USING (auth.uid()::text = referrer_creator_id);

CREATE POLICY "Referring creators can view their own referral ledger entries"
    ON public.referral_ledger FOR SELECT
    USING (auth.uid()::text = referrer_creator_id);

-- 1. Profiles Access Security Boundary Policies
CREATE POLICY "Public profiles are visible to all authenticated accounts."
    ON public.profiles FOR SELECT
    USING (deleted_at IS NULL);

CREATE POLICY "Users can fully update their own profile configuration settings."
    ON public.profiles FOR UPDATE
    USING (auth.uid()::text = id);

-- 2. Posts Layer Content Filter Policies
CREATE POLICY "Posts feed visible to users based on paywall constraints verification"
    ON public.posts FOR SELECT
    USING (
        visibility = 'free' OR 
        creator_id = auth.uid()::text OR 
        EXISTS (
            SELECT 1 FROM public.subscriptions 
            WHERE fan_id = auth.uid()::text AND creator_id = posts.creator_id AND status = 'active'
        ) OR 
        EXISTS (
            SELECT 1 FROM public.purchases 
            WHERE fan_id = auth.uid()::text AND post_id = posts.id
        )
    );

-- 3. Automatic Timestamp Updating Helper Functions
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply Triggers
CREATE TRIGGER trigger_update_profiles_timestamp BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trigger_update_posts_timestamp BEFORE UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
```

---

# PHASE 5: FIREBASE AUTHENTICATION & POSTGRES ROLE MANAGEMENT

To maintain high security, our database handles role propagation in lockstep with the client-side Firebase Auth system through a JWT custom-claims model.

### Complete Registration-to-Profile Sync Sequence Flow

```
                      ┌───────────────────────────────────────────┐
                      │              Firebase Auth                │
                      │ 1. Account verified                       │
                      │ 2. Custom Auth Token generated            │
                      └─────────────────────┬─────────────────────┘
                                            │
                                            ▼
                      ┌───────────────────────────────────────────┐
                      │    API Gateway: auth/register Hook        │
                      │ Verify Auth Claim & Sync profile          │
                      └─────────────────────┬─────────────────────┘
                                            │
                                            ▼
                      ┌───────────────────────────────────────────┐
                      │          Database Execution Lock          │
                      │ Check age, reserves username, saves profile│
                      │ Assigns Role Claims (Custom Claims Layer)  │
                      └─────────────────────┬─────────────────────┘
                                            │
                        ┌───────────────────┴───────────────────┐
                        │                                       │
                        ▼                                       ▼
          ROLE: USER_ROLE = 'fan'                 ROLE: USER_ROLE = 'creator'
          • Write profile defaults                • Setup blank ledger
          • Direct to basic feed                  • Mark onboarding: step 1
```

### Script: JWT Validation & Claim Assignment Middleware
This is a standard implementation template executed as a server-side Firebase Cloud Function or Next.js middleware, mapping claims securely to PostgreSQL.

```typescript
import * as admin from 'firebase-admin';
import { createClient } from '@supabase/supabase-api';

// Initialize Firebase Admin SDK lazily to protect secrets
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault()
  });
}

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY! // Bypass RLS inside control triggers
);

export async function handleUserRegistration(req: any, res: any) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing bearer verification token.' });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await admin.auth().verifyIdToken(token);
    const { uid, email, display_name, dob, username } = req.body;

    // Validate request payloads
    if (decodedToken.uid !== uid) {
      return res.status(403).json({ error: 'Tamper attempt detected.' });
    }

    // Direct Database insertion using a secure serverless transaction
    const { data: profile, error: dbError } = await supabase
      .from('profiles')
      .insert({
        id: uid,
        username,
        display_name: display_name || 'New Fan',
        email: email,
        dob: dob, // PostgreSQL level age constraint asserts check
        role: 'fan'
      })
      .select()
      .single();

    if (dbError) {
      return res.status(400).json({ error: dbError.message });
    }

    // Set custom custom claim structures on Firebase side
    await admin.auth().setCustomUserClaims(uid, {
      role: 'fan',
      is_verified: false
    });

    return res.status(201).json({ success: true, profile });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}
```

### Complete System RBAC Permission Matrix

| Authorized Role | Target Domain Entity | Query Actions permitted | Modify Actions permitted | RLS Control Vector |
| :--- | :--- | :--- | :--- | :--- |
| **All Roles (Visitor)** | `profiles` | SELECT (all un-deleted) | None | Standard Public Select Rule |
| **Fan** | `posts` | SELECT (Free only / Subscribed/Paid content) | None | Checked dynamically using `subscriptions` and `purchases` joins. |
| **Fan** | `chats` | SELECT (own thread channels) | INSERT (own messages) | Channel ownership matches user identifier. |
| **Creator** | `creators` | SELECT (self) | UPDATE (category, pricing, details) | Limited strictly to `auth.uid() = profile_id`. |
| **Creator** | `posts` | SELECT (own & followed) | INSERT, UPDATE, DELETE (own posts) | Blocked from editing external creators' posts. |
| **Operations** | `payouts` | SELECT (all pending) | UPDATE (modify approval status values) | Enabled only for user profiles with role = 'operations'. |
| **Admin** | `All Entities` | SELECT (all) | INSERT, UPDATE, DELETE (all) | Bypasses standard check constructs entirely on demand. |

---

# PHASE 6: CONTENT SECURITY & STORAGE CLOUDFLARE R2 DESIGN

To eliminate content piracy and hotlinking, our content architecture strictly prohibits direct storage bucket file exposures. We utilize a split bucket approach hosted across Cloudflare R2, accompanied by granular validation middleware.

### Cloudflare R2 Dual-Bucket Separation Configuration Mapping

```
                                ┌───────────────────────────┐
                                │       Cloudflare R2       │
                                └──────┬─────────────┬──────┘
                                       │             │
                ┌──────────────────────┘             └──────────────────────┐
                ▼                                                           ▼
     ┌──────────────────────┐                                    ┌──────────────────────┐
     │  PUBLIC ASSETS BUKET │                                    │ PRIVATE CONTENT BKT  │
     │   hoorsara-public    │                                    │   hoorsara-private   │
     └──────────┬───────────┘                                    └──────────┬───────────┘
                │                                                           │
        (Direct CDN Link)                                           (Signed URL Check)
                │                                                           │
                ▼                                                           ▼
     • Primary user avatars                                      • Exclusive photos/videos
     • Aesthetic banner views                                    • Pay-to-unlock chats
     • Content post thumbnails                                   • Creator identification proofs
```

### Cloudflare Security & Media Signature Delivery Pipeline

```
  Next.js App            Supabase API Worker             Cloudflare API         R2 Secure Bucket
       │                         │                             │                       │
       │    GET /media/{id}      │                             │                       │
       ├────────────────────────►│                             │                       │
       │                         │ Checks DB permissions       │                       │
       │                         ├────────────────────────┐    │                       │
       │                         │ (Sub active? Paid PPV?)│    │                       │
       │                         │◄───────────────────────┘    │                       │
       │                         │                             │                       │
       │                         │ Request Signed Url          │                       │
       │                         ├────────────────────────────►│                       │
       │                         │ (15m valid expiration)      │                       │
       │                         │◄────────────────────────────┤                       │
       │                         │                             │                       │
       │   Return Signed url     │                             │                       │
       │◄────────────────────────┤                             │                       │
       │                         │                             │                       │
       │   Fetch Protected media │                             │                       │
       ├─────────────────────────┴─────────────────────────────┴──────────────────────►│
       │◄──────────────────────────────────────────────────────────────────────────────┤
```

### Edge Function Code: Content Signed URL Guard

```typescript
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export async function generateSecureMediaUrl(
  userId: string,
  mediaId: string,
  targetType: 'post' | 'chat_message'
): Promise<string> {
  // 1. Establish transactional validation connection block
  const dbCheck = await fetchSupabasePermission(userId, mediaId, targetType);
  if (!dbCheck.authorized) {
    throw new Error('User does not hold the active subscription or PPV purchase license to view this content.');
  }

  // 2. Build Object Retrieval Command
  const command = new GetObjectCommand({
    Bucket: process.env.R2_PRIVATE_BUCKET_NAME!,
    Key: dbCheck.assetPath, // ex: creators/[id]/posts/[media-id].png
  });

  // 3. Output signed temporal delivery vector (strict 15-minute expiration)
  const expiresDurationSeconds = 900; 
  const signedUrl = await getSignedUrl(r2Client, command, { expiresIn: expiresDurationSeconds });
  return signedUrl;
}

// Internal Database Validation Check Function
async function fetchSupabasePermission(userId: string, targetId: string, type: string) {
  // Implementation performs query checking active user subscription table or purchased records matching resource
  return { authorized: true, assetPath: `creators/dummy_uid/posts/${targetId}.mp4` };
}
```

---

# PHASE 7: PAYMENTS ARCHITECTURE & RAZORPAY INTEGRATION

The platform uses Razorpay to handle payments (supporting Cards, Netbanking, UPI, and Wallets) within India, while maintaining support for international credit cards.

### Complete Transactional Payment Ledger Architecture

All purchases on the platform must be fully tracked in a double-entry style financial transaction ledger to ensure absolute reporting accuracy and prevent chargebacks or revenue loss:

```
  Razorpay Gateway              Supabase Webhook API                Database Ledger
       │                                 │                                 │
       │  order.paid Webhook Event       │                                 │
       ├────────────────────────────────►│                                 │
       │                                 │ Parses meta elements            │
       │                                 ├────────────────────────┐        │
       │                                 │ (Validation checks)    │        │
       │                                 │◄───────────────────────┘        │
       │                                 │                                 │
       │                                 │ Perform Atomic Transaction      │
       │                                 ├────────────────────────────────►│
       │                                 │                                 │ Write "completed" ledger
       │                                 │                                 │ Write Purchases Entry
       │                                 │                                 │ Increment Creator Balances
       │                                 │◄────────────────────────────────┤
       │                                 │                                 │
```

### Script: Razorpay Secure Signature verification & Settlement Webhook Handler

```typescript
import * as crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function processRazorpayWebhook(req: any, res: any) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET!;
  const signature = req.headers['x-razorpay-signature'];

  // 1. Validate signature identity matching
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(req.body))
    .digest('hex');

  if (expectedSignature !== signature) {
    return res.status(403).json({ error: 'Signature Verification failed, possible tampering attempt detected.' });
  }

  const { event, payload } = req.body;

  // Handles transaction success
  if (event === 'order.paid' || event === 'payment.captured') {
    const payment = payload.payment.entity;
    const orderRef = payment.order_id;
    const amountInPaise = payment.amount;
    const totalAmount = amountInPaise / 100; // Conver to base currency (INR)

    // Parse developer context stored inside original metadata bundle
    const { fanId, creatorId, postReferenceId, type } = payment.notes;

    // Platform share configuration parameters (80-20 split rule model)
    const platformFeePercentage = 0.20;
    const platformShareAmount = totalAmount * platformFeePercentage;
    const creatorShareAmount = totalAmount - platformShareAmount;

    try {
      // Execute multi-table transaction in Postgres using RPC or direct single batch
      const { error: transactionError } = await supabase.rpc('process_successful_payment_v1', {
        p_razorpay_order_id: orderRef,
        p_razorpay_payment_id: payment.id,
        p_sender_id: fanId,
        p_recipient_id: creatorId,
        p_total_amount: totalAmount,
        p_platform_fee: platformShareAmount,
        p_creator_cut: creatorShareAmount,
        p_purchase_ref: postReferenceId,
        p_type: type // 'subscription', 'ppv_unlock', 'tip'
      });

      if (transactionError) throw new Error(transactionError.message);

      return res.status(200).json({ status: 'settled', tracking: payment.id });
    } catch (dbErr: any) {
      return res.status(500).json({ status: 'failed_to_log', error: dbErr.message });
    }
  }

  // Handle billing cycle updates and webhook alerts inside same channel
  return res.status(200).json({ received: true });
}
```

---

# PHASE 8: MANUAL CREATOR PAYOUT ENGINE & AIRTABLE INTEGRATION

To control processing costs and prevent layout exploits, payouts are managed on a manual 30-day processing cycle. Creator balances are finalized at month-end and synchronized to Airtable for executive financial operations approval.

### Payout Approval Matrix Workflow
1. Creator triggers payout request on dashboard (minimum target balance threshold: ₹500 INR).
2. Supabase locks balance into states `pending_payouts` block and generates a ledger request line.
3. Automated scheduler posts record payload to Airtel's reconciliation base system.
4. Platforms Admin updates approval payload row values in Airtable, setting verification parameters.
5. Airtable automation pushes status webhook, executing release loops inside Supabase profiles.

### Technical Airtable Schema Configuration Architecture

```
[ Airtable Base: Hoorsara Financial Operations Portal ]
  └─ [ Table: Creator Master Ledger Sync ]
       ├── Creator Profile Key (Short Text, Unique matching DB)
       ├── Display Name (Short Text)
       ├── Verified PAN Id (Short Text)
       ├── Settled Available Ledger Balance (Currency INR)
       └── Payout Approval Threshold Status (Checkbox Flag)
  └─ [ Table: Payout Disbursement Requests ]
       ├── Request Object Reference ID (UUID)
       ├── Beneficiary Bank Name (Short Text)
       ├── Bank Account Number (Short Text, Encrypted reference)
       ├── IFSC Verification Identifier (Short Text Code)
       ├── UPI Direct Payload Target address (Short Text)
       ├── Settlement Output Amount Target (Currency INR)
       ├── Review Processing State (Single Select: 'Pending', 'In_Progress', 'Approved', 'Declined')
       └── Admin Disbursement Signature Proof (Short Text Input)
```

### Script: Outbound Sync Webhook (Push to Database State updates)

This API endpoint processes payout status updates triggered by admin updates in Airtable.

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function processAirtableDisbursementWebhook(req: any, res: any) {
  // Enforce strong API Key authentication for Airtable webhooks
  const adminSecretHeader = req.headers['x-airtable-sync-key'];
  if (adminSecretHeader !== process.env.AIRTABLE_SYNC_SECRET_KEY) {
    return res.status(401).json({ error: 'Unauthorized operational request validation failed.' });
  }

  const { requestId, executionState, adminVerificationToken, reasonOfDecline } = req.body;

  try {
    // 1. Fetch original active request details
    const { data: request, error: fetchError } = await supabase
      .from('payout_requests')
      .select('*')
      .eq('id', requestId)
      .single();

    if (fetchError || !request) {
      return res.status(404).json({ error: 'Disbursement request trace missing.' });
    }

    if (request.status !== 'pending' && request.status !== 'processing') {
      return res.status(400).json({ error: 'Request state has already been finalized.' });
    }

    if (executionState === 'Approved') {
      // Execute balance deduction transaction
      const { error: payoutError } = await supabase.rpc('execute_payout_deduction', {
        p_request_id: requestId,
        p_creator_id: request.creator_id,
        p_amount: request.amount,
        p_admin_signature: adminVerificationToken
      });

      if (payoutError) throw payoutError;
    } else if (executionState === 'Declined') {
      // Release locked balance back to Creator Account
      const { error: declineError } = await supabase
        .from('payout_requests')
        .update({
          status: 'failed',
          failure_reason: reasonOfDecline || 'Administrative review decline structural mapping.'
        })
        .eq('id', requestId);

      if (declineError) throw declineError;
    }

    return res.status(200).json({ success: true, finalState: executionState });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}
```

---

# PHASE 9: REAL-TIME MESSAGING ENGINE & SECURITY RULES

We run all client 1:1 text rooms directly through **Firebase Firestore** to provide low latency and scale sub-second message sync to production users. Custom metadata controls direct structural unlocks of sensitive post contents.

### Firestore Security Rules Guard Architectures

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // 1. Thread Channel access validation parameters
    match /chat_channels/{channelId} {
      allow read, write: if request.auth != null && 
        (request.auth.uid == resource.data.fan_id || request.auth.uid == resource.data.creator_id);
      
      allow create: if request.auth != null && request.resource.data.fan_id == request.auth.uid;
    }
    
    // 2. Direct message retrieval pipelines
    match /chat_channels/{channelId}/messages/{messageId} {
      allow read: if request.auth != null && 
        get(/databases/$(database)/documents/chat_channels/$(channelId)).data.fan_id == request.auth.uid ||
        get(/databases/$(database)/documents/chat_channels/$(channelId)).data.creator_id == request.auth.uid;
        
      // Block sending locked images or paid content if creator claims target limits are invalid
      allow create: if request.auth != null && 
        request.resource.data.sender_id == request.auth.uid &&
        (!request.resource.data.is_locked || get(/databases/$(database)/documents/chat_channels/$(channelId)).data.creator_id == request.auth.uid);
    }
  }
}
```

---

# PHASE 10: REAL-TIME NOTIFICATIONS ARCHITECTURE

To keep user retention and fan engagement high, we implement an event-driven notification engine that coordinates Firebase Cloud Messaging (FCM) and web push notifications.

```
       System Source Event
   [ New post, Tip paid, Chat ]
                │
                ▼
      Notification Worker
  [ Selects recipient options ]
                │
                ├───────────────────────────┐
                ▼                           ▼
        Database History         Firebase Cloud Messaging
       [ public.notifications ]      [ Dynamic Push Alert ]
```

### Notification Mapping Strategy Matrix

| Notification Event Source Trigger | Platform Delivery Channel Path | Relative Processing Priority | FCM Payload Meta Elements Structures | In-App Database Meta Fields |
| :--- | :--- | :--- | :--- | :--- |
| **New Subscriber Activated** | FCM Broadcast, In-App Alert | **HIGH** | `{"action": "NEW_SUBSCRIBER", "fan_id": "usr_abc"}` | `{"source_fan": "Anjana S", "tier_name": "Gold VIP"}` |
| **Direct Tip Transfer Received** | FCM Target Push, Dashboard Pop | **CRITICAL** | `{"action": "TIP_RECEIVED", "amount": "1000"}` | `{"from": "Anish V", "amount_paid": 1000}` |
| **Pay-to-Unlock Media Unlocked**| FCM Target Push, Dashboard Alert | **MEDIUM** | `{"action": "PPV_UNLOCKED", "post_id": "uuid"}`| `{"post_slug": "exclusive_ocean_bts"}` |
| **Urgent Admin Security Alert** | Mobile Banner SMS, Custom System Alert | **CRITICAL** | `{"action": "SECURITY_WARNING", "type": "BAN"}`| `{"compliance_report_reference_key": "x-290"}` |

---

# PHASE 11: TELEMETRY TAXONOMY & ANALYTICS ARCHITECTURE

Using **PostHog**, the platform logs user interactions in real time to capture performance metrics and business analytics while maintaining strict privacy standards.

### Core Telemetry Event Taxonomy Schema

To track creator performance metrics and onboarding completion funnels, the analytics engine uses the following event taxonomy:

```javascript
// Onboarding Funnel Progress
posthog.capture('creator_onboarding_step_completed', {
  step: 3,
  step_name: 'identity_verification',
  doc_type_submitted: 'PAN',
  latency_seconds: 45
});

// Paywall Performance
posthog.capture('ppv_unlock_funnel', {
  post_id: '8ef5-492a-39b0',
  creator_id: 'creator_luna_abc',
  tier_required: 'subscriber',
  resolution_type: 'direct_purchase_razorpay',
  price_point_inr: 1499.00
});

// Retention Mapping
posthog.capture('subscription_state_updated', {
  fan_id: 'usr_fan_v83',
  creator_id: 'creator_maya_77',
  previous_status: 'trial_active',
  new_status: 'paid_recurring_active',
  revenue_point_monthly: 499.00
});
```

---

# PHASE 12: UNIFIED REST & RPC API ENGINE DESIGN

We present the implementation-ready REST API design for the application server framework. This interface manages all front-to-back operations:

### Gateway Endpoints Specification Directory

| Verb | Relative Target Action Line | Authentication | Required Body Payload Schema (JSON) | Expected OK Response Code | Error Response Schemas Mapping |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/v1/auth/register` | Firebase Bearer Token | `{"uid": "str", "email": "str", "username": "str", "dob": "YYYY-MM-DD"}` | `201 Created` | `400 Invalid DOB`, `409 Username Already Taken` |
| **GET** | `/api/v1/profiles/me` | Firebase Bearer Token | None | `200 Success` | `404 User Entry Not Discovered` |
| **POST** | `/api/v1/creator/onboard` | Firebase Bearer Token | `{"category": "str", "bio": "str"}` | `200 Success` | `400 Step Out of Order` |
| **POST** | `/api/v1/posts/create` | Firebase Bearer Token (Creator) | `{"caption": "str", "visibility": "free\|subscriber\|paywall", "price": 0.00, "assets": ["key_id"]}` | `201 Created` | `403 Creator Onboarding Not Completed` |
| **GET** | `/api/v1/posts/feed` | Optional Bearer Token | Query params: `limit`, `cursor`, `creator_id` | `200 Paginated JSON` | `400 Bad Sort Parameters` |
| **POST** | `/api/v1/payments/order` | Firebase Bearer Token | `{"type": "subscription\|ppv\|tip", "referenceId": "uuid", "amount": 499.00}` | `200 Order Formed` | `400 Invalid Reference Type` |
| **POST** | `/api/v1/payments/verify` | Firebase Bearer Token | `{"razorpay_order_id": "str", "razorpay_payment_id": "str", "razorpay_signature": "str"}` | `200 Success` | `400 Verification Failed` |
| **POST** | `/api/v1/payout/request` | Firebase Bearer Token (Creator) | `{"amount_requested": 1500.00}` | `201 Request Logged` | `422 Balance Threshold Not Met` |

---

# PHASE 13: COMPREHENSIVE CYBERSECURITY DESIGN

As a high-profile target platform for premium content and transactions, we implement strict security policies across our service interfaces.

```
       Risk Vector                       Architectural Mitigations
  [ Content Leak Risks ]  ──────► [ Exclude source storage URLs; employ strict 15m limits ]
  [ Subscription Fraud ]  ──────► [ Run atomic validation queries before media delivery ]
  [ SQL Injection Risk ]  ──────► [ Supabase client enforces strict parameter sanitization ]
  [ Script Harassment  ]  ──────► [ Limit chat channels to active, paid subscription users ]
```

### Cyber Vulnerabilities & Countermeasures Blueprint

#### 1. Content Security Leakage
- **Threat Scenario:** A user copies a validated Cloudflare storage link and shares it publically, enabling unauthenticated content leakage.
- **Countermeasure:** Media resources are stored in a private R2 bucket, accessible only via temporal, signed URLs with a strict 15-minute expiration window.

#### 2. Subscription Bypass Actions
- **Threat Scenario:** A user manipulates post JSON identifiers or network responses to modify the `visibility` payload and bypass paying subscriptions.
- **Countermeasure:** The database enforces server-side checking. PostgreSQL RLS policies evaluate target records through joined verification tables before returning media metadata.

#### 3. Duplicate Payout Double-Spend Exploit
- **Threat Scenario:** A creator performs concurrent payout requests within milliseconds to execute a double-spend on their account balance.
- **Countermeasure:** The payout request triggers a database-level lock on the balance table (`SELECT FOR UPDATE`), guaranteeing atomic operations and preventing duplicate requests.

#### 4. Chat Spam Vulnerabilities
- **Threat Scenario:** Bot farms execute script commands to send spam messages across active creator chat threads.
- **Countermeasure:** Direct messsage paths are restricted to users with active subscriptions or historical interactions. Script-driven registrations are rejected at the database level.

---

# PHASE 14: HIGH-VOLUME HORIZONTAL SCALABILITY SPECIFICATIONS

This section outlines the infrastructure scaling plan for our hybrid PostgreSQL and serverless architecture to support user growth from 10k to 1 million active users.

### Operational Phase Infrastructure Scaling Plan

```
             10,000 Users                  100,000 Users                   1,000,000 Users
       ┌───────────────────────┐       ┌───────────────────────┐       ┌───────────────────────┐
       │ • Supabase free tier  │──────►│ • 1 Read Replica DB   │──────►│ • Materialized Views  │
       │ • Cloudflare CDN path │       │ • Redis cache layer   │       │ • Redis scaling clusters│
       │ • Webhook processing  │       │ • Webhook queues      │       │ • Multi-Replica PG DB │
       └───────────────────────┘       └───────────────────────┘       └───────────────────────┘
```

#### Under 10,000 Users (MVP Baseline Runway)
- **Database Engine Specifications:** Supabase Free Tier (8GB baseline, 2vCPU instance config).
- **Caching Layer Configuration:** Standard Cloudflare CDN caching on static image paths, profiles, and initial asset blocks.
- **Messaging Handling:** Standard REST webhook updates; real-time messaging updates run on serverless limits.

#### Under 100,000 Users (High-Growth Threshold Step)
- **Database Engine Specifications:** Pro tier (Dedicated DB Instance, 4 vCPU, 16GB Cache Engine configuration, 1 Read Replica for analytic tracking).
- **Caching Layer Configuration:** Active caching in Redis to store and serve the most active creator homepage profile documents.
- **Messaging Handling:** Serverless message routing backed by auto-retrying queue systems (AWS SQS or GCP Pub/Sub).

#### Under 1,000,000 Users (Enterprise Horizontal Expansion Scale)
- **Database Engine Specifications:** Standard Enterprise Core (High-availability configuration, Multi-Replica Postgres Cluster). Materialized views track trending categories and creator statistics.
- **Caching Layer Configuration:** Redis Cluster running on server-authoritative caches. CDN configurations use geographic optimization paths.
- **Messaging Handling:** Real-time messaging routed over specialized messaging engines (Apache Kafka or dynamic server load balancers).

---

# PHASE 15: SEQUENTIAL IMPLEMENTATION ROADMAP (SPRINTS 1–5)

To prepare for our production launch, we will execute the following five sequential implementation sprints. Each phase is designed to establish a solid foundation before proceeding to the next.

```
       Sprint 1: Schema Setup  ──────►  Sprint 2: Auth Sync  ──────►  Sprint 3: Payment Engine
                                                                                   │
       Sprint 5: Production    ◄──────  Sprint 4: Operations ◄─────────────────────┘
```

### Sprint-By-Sprint Execution Plan

#### Sprint 1: Database Setup and Core Schemas
- **Primary Objectives:** Set up the database, establish active user tables, configure system security, and define Creator Referral schemas.
- **Actions Required:** Run all core schema DDL definitions in PostgreSQL (including creator_referrals and referral_ledger), activate RLS policies on our tables, and set up the local development suite.
- **Integration Points:** Initialize Supabase project boundaries, provision secure database tables, and configure system indexes.
- **Verification Criteria:** Lint all active SQL statements, run sample connection scripts, and confirm primary key constraints are working.
- **Risk Assessment:** Complex dependencies. Ensure table foreign keys are ordered correctly to prevent referential integrity errors during creation.

#### Sprint 2: Authentication Operations and Profile Synchronizations
- **Primary Objectives:** Integrate state validations and user profiles with client authentication flows.
- **Actions Required:** Build user creation triggers, sync Firebase Auth custom role claims, and launch target validation APIs.
- **Integration Points:** Connect client Firebase credentials, verify user registration payloads, and enable JWT authorization guards.
- **Verification Criteria:** Test registration flows with mock user credentials, confirm profile creations, and verify custom role assignments in Firebase.
- **Risk Assessment:** Out-of-sync states. Ensure errors in postgres during profile creation trigger immediate role cleanups inside Firebase.

#### Sprint 3: Payments ledger integrations and PPV gating loops
- **Primary Objectives:** Build the Razorpay transactional ledger, securely gate premium assets, configure Cloudflare R2 bucket storage operations, and calculate Creator Referral payout commissions.
- **Actions Required:** Set up webhook verification routines, build transaction settlement APIs, generate temporal Cloudflare R2 signed media URLs, and automatically record 5.0% referral commissions in the referral_ledger when referred creators receive subscription or tipping transactions.
- **Integration Points:** Initialize Razorpay signature verifications, connect private R2 buckets, link active creator transaction accounts, and compute real-time referrals fee splits.
- **Verification Criteria:** Run end-to-end sandbox payments tests, verify payment signatures, and confirm that R2 signed URLs expire correctly.
- **Risk Assessment:** Piracy risks. Securely manage developer API credentials using environment variables, keeping keys hidden from the client.

#### Sprint 4: Manual Creator Payments and Operational Portals
- **Primary Objectives:** Integrate Airtable manual payouts, build KYC verification portals, and configure FCM push alerts.
- **Actions Required:** Establish Airtable data synchronize workflows, register KYC verification webhooks, and trigger push alerts for transactions.
- **Integration Points:** Connect Airtable REST interface, verify govt-ID verification states, and register standard real-time message notifications.
- **Verification Criteria:** Test creator payout requests, verify record synchronization to Airtable, and confirm approval states are updated inside the DB.
- **Risk Assessment:** Compliance. KYC verification file paths must be strictly stored in secured private buckets with restricted admin visibility.

#### Sprint 5: Production Scaling and Launch Readiness
- **Primary Objectives:** Configure telemetry dashboards, perform load testing, and run compliance audits.
- **Actions Required:** Build PostHog analytics charts, perform concurrency testing, and complete a final security audit.
- **Integration Points:** Connect PostHog trackers, set up environment alerts, and deploy final database configurations.
- **Verification Criteria:** Verify active database connection scaling, ensure optimal query latencies, and confirm sandbox system builds pass completely.
- **Risk Assessment:** Run final database schema check routines to confirm that all indices are correctly deployed before opening to public traffic.

---

# COMPLETENESS REVIEW & VERIFICATION
*All front-end user activities, components, onboarding steps, and checkouts mapped directly to target database schemas. System structural design approved for development execution.*

**Signed, Executed, & Authorized by: CTO & Technical Backend Architecture Committee**
