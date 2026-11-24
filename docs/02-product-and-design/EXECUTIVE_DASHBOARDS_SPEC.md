# Executive Dashboards Specification & Architecture
**Campus Crush: Multi-Role C-Suite & Admin Operations Portal**

---

## 1. Executive Summary

Campus Crush requires an institutional-grade, multi-role executive control center tailored for leadership and operational teams. Each role receives a dedicated, least-privilege view with real-time analytics, drill-down metrics, and governance controls.

```mermaid
graph TD
    A[Campus Crush Executive Portal] --> B[CEO: North Star & Campus Growth]
    A --> C[COO: Operational Velocity & Moderation SLA]
    A --> D[CFO: Revenue, Subscriptions & Razorpay Metrics]
    A --> E[CMO: Funnels, Viral Coefficient & Acquisition]
    A --> F[CISO: Security Posture, Audit Trails & Compliance]
    A --> G[Admin: System Controls, User Sanctions & Permissions]
```

---

## 2. Role-Based Access Control (RBAC) Matrix

| Feature / Domain | CEO | COO | CFO | CMO | CISO | Admin | Moderator | Support |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **High-level Executive Summary (DAU/MAU)** | View | View | View | View | View | View | — | — |
| **Financials & Revenue (MRR, Razorpay)** | View | View | Full | View | — | Full | — | — |
| **Marketing & Funnels (Onboarding drop-off)**| View | View | View | Full | — | Full | — | — |
| **Moderation Queue & Content Actions** | View | Full | — | — | View | Full | Full | View |
| **Security Audit Logs & Access Records** | View | View | — | — | Full | Full | — | — |
| **User Sanctions (Suspend / Ban / Restore)** | — | Full | — | — | Full | Full | Full | — |
| **Admin Account & Role Provisioning** | — | — | — | — | Full | Full | — | — |
| **Entitlement Grants & Compensations** | — | Full | Full | — | — | Full | — | Full |

---

## 3. Dedicated Dashboard Specifications

### 3.1 CEO Dashboard: North Star & Campus Health
**Objective**: Strategic pulse of the product, student adoption, and relationship health.
- **Top Metrics (KPIs)**:
  - **Verified Students**: Total onboarded students across active colleges.
  - **Active Duo Ratio**: % of matches actively engaging in Duo rooms.
  - **DAU / WAU / MAU**: Engagement velocity and sticky ratio.
  - **Match Velocity**: Daily mutual matches created vs. likes given.
- **Visualizations**:
  - Growth curve of registered colleges and college-level density heatmaps.
  - Retention Cohort Matrix (Day 1, 7, 30 retention).
  - Health scorecard of student sentiment (report rates vs. love interactions).

---

### 3.2 COO Dashboard: Operations & Moderation SLA
**Objective**: Day-to-day operational execution, moderation throughput, and college coverage.
- **Top Metrics (KPIs)**:
  - **Median Time to Resolution (MTTR)**: Average minutes from report creation to moderation decision (Target < 15 mins).
  - **Auto-Hide Trigger Rate**: Frequency of 3-report auto-hide activations (Decision D8).
  - **Case Queue Depth**: Open cases by severity (Harassment, Doxxing, Inappropriate, Impersonation).
  - **Media Processing Queue**: Latency of photo rekognition and liveness verification.
- **Operational Controls**:
  - Live moderation case feed with quick-action approvals.
  - Automated worker health monitoring (`MEDIA_WORKER`, `OUTBOX_WORKER`).
  - College onboarding tracker (domains, whitelist status, campus ambassador contacts).

---

### 3.3 CFO Dashboard: Financials & Subscription Analytics
**Objective**: Monetization velocity, Razorpay transaction health, and unit economics.
- **Top Metrics (KPIs)**:
  - **Monthly Recurring Revenue (MRR)**: Breakdown of ₹29/week (`plus`) vs. ₹99/month (`plus_monthly`).
  - **Payment Success Rate**: % of successful Razorpay Checkout authorizations vs. drop-offs.
  - **Churn & Renewal Rate**: Auto-debit renewal rate vs. `cancel_at_period_end`.
  - **Refund Volume**: Chargebacks and manual refunds issued.
- **Financial Controls & Reports**:
  - Real-time Razorpay webhook event stream (`payment.captured`, `subscription.charged`).
  - CSV export for reconciliations with GST / tax compliance tagging.
  - Plan quota consumption analysis (average likes consumed per paid tier).

---

### 3.4 CMO Dashboard: Marketing, Growth & Viral Mechanics
**Objective**: Campus virality, acquisition cost, and conversion funnel optimization.
- **Top Metrics (KPIs)**:
  - **Campus Penetration Rate**: % of student population enrolled per target college.
  - **Onboarding Funnel Drop-off**:
    - Stage 1: Email verification (`OtpStep`).
    - Stage 2: Face liveness verification (`CameraStep`).
    - Stage 3: Profile creation (Photos, prompts, campus rhythm).
    - Stage 4: First Discover like.
  - **Viral Loop Coefficient (K-Factor)**: Room invitation sharing rate (`duo_invitations`).
  - **Wall Engagement**: Confessions created, read, and loved per active user.
- **Marketing Controls**:
  - UTM campaign attribution for orientation weeks and campus fest drives.
  - Ambassador referral performance and engagement milestones.

---

### 3.5 CISO Dashboard: Trust, Safety & Cryptographic Auditing
**Objective**: Zero-trust security enforcement, privacy compliance, and attack mitigation.
- **Top Metrics (KPIs)**:
  - **Field Decryption Audit Count**: Total inspections of private fields and encrypted chat messages.
  - **Auth Anomaly Score**: Rate of failed OTP attempts, IP brute-force lockouts, and OTP resend floods.
  - **Liveness Spoof Rejections**: Failed face verification attempts (photos of screens, masks).
  - **Session Expiry Violations**: Rate of rejected stale admin sessions (> 30 min idle).
- **Security Controls**:
  - Real-time `audit_logs` security incident stream with actor IP and user-agent forensics.
  - Global emergency session purge (instant revocation of suspicious session tokens).
  - Key rotation tracker for `FIELD_ENCRYPTION_KEYS` and HMAC secrets.

---

### 3.6 Super Admin Console: System Controls & Governance
**Objective**: Technical configuration, entity overrides, and system provisioning.
- **System Controls**:
  - Admin account provisioning with TOTP key generation and role upgrades/demotions.
  - College registry management: Add/edit campus names, domain suffixes, and boundaries.
  - User state manipulation: Instant ban/suspension with cascading token revocation.
  - Manual plan override: Audited entitlement grants with custom duration and justification.

---

## 4. UI/UX Design System for Executive Dashboards

### 4.1 Aesthetic Principles
- **Theme**: Sleek modern dark mode (`#0F0D15` background) with high-contrast glowing accents:
  - Primary Rose: `hsl(350, 78%, 60%)`
  - Emerald Green (Financial/Health): `hsl(150, 70%, 48%)`
  - Amber/Gold (Operations/Warnings): `hsl(38, 90%, 55%)`
  - Cyan (CISO/Security): `hsl(190, 85%, 52%)`
- **Typography**:
  - Headlines: Inter Tight / Fraunces (numbers and currency).
  - Metrics / Tables: Monospace JetBrains Mono for figures, dates, and hashes.
- **Glassmorphism**: Translucent cards (`bg-card/75 backdrop-blur-xl ring-1 ring-white/10`).

---

## 5. Implementation Roadmap

### Phase A: Analytics Data Aggregation (Backend)
- Add specialized read-replica aggregation queries under `app/modules/admin/analytics.py`:
  - `GET /v1/admin/analytics/overview` (CEO)
  - `GET /v1/admin/analytics/operations` (COO)
  - `GET /v1/admin/analytics/financials` (CFO)
  - `GET /v1/admin/analytics/growth` (CMO)
  - `GET /v1/admin/analytics/security` (CISO)

### Phase B: Frontend Portal Architecture (`/admin`)
- Standalone SPA entrypoint or route group in `frontend/src/admin/`:
  - `AdminLayout`: Sidebar with dynamic navigation filtered by current user's `AdminRole`.
  - `RoleSwitcher`: Available to `AdminRole.ADMIN` for previewing any department dashboard.
  - `MetricCard`: Standardized widget displaying value, delta comparison (+14% vs. last week), and trend sparklines.
  - `LiveAuditStream`: WebSocket or SSE real-time security and operations event ticker.
