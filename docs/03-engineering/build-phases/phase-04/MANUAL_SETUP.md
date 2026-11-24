# Phase 4 manual setup

Nothing here is needed for local development: email goes to Mailpit, and Google sign-in stays hidden without a client id. Full rows, with how to verify each one, are in [MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md).

| ID | What | Blocks |
|---|---|---|
| MW-010 | SES **domain** identity: DKIM, custom MAIL FROM (SPF), DMARC; set `EMAIL_FROM`, `EMAIL_TRANSPORT=ses`, `SES_REGION` | Sign-in in staging |
| MW-011 | SES production access (leave the sandbox); configuration set with Bounce, Complaint and Reject events; suppression list on | Production launch |
| MW-012 | ECS **task role** policy: `ses:SendEmail` for that identity and configuration set, `ses:FromAddress` condition. No access keys | Sign-in in staging |
| MW-013 | Google Cloud OAuth consent screen + **Web** client; JavaScript origins = the app domains; set `GOOGLE_CLIENT_ID`. No client secret, no redirect URIs | Google sign-in only |
| MW-014 | `FORWARDED_ALLOW_IPS=<VPC CIDR>` in the task definition; API tasks reachable only from the ALB security group | Staging deploy |
| MW-015 | Generate `AUTH_SECRET` (48+ random characters), store it in Secrets Manager per environment, reference it from the task definition | Staging deploy |
| MW-016 | CloudFront response-headers policy with a CSP that allows Google Identity Services | Production launch |

Order for staging: MW-015 → MW-014 → MW-010 → MW-012, then (optionally) MW-013. Then check:

1. Join with a real college inbox.
2. The code arrives and signs you in.
3. `/v1/auth/session` shows you.
4. Log out and back in.
