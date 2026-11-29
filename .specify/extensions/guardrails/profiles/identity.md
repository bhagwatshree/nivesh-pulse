# Profile: identity (authentication, authorization, sessions, redirects)

**Baseline**: OAuth 2.0 Security Best Current Practice (RFC 9700) · PKCE (RFC 7636) · OAuth for Native Apps (RFC 8252) · OpenID Connect Core · JWT BCP (RFC 8725) · DPoP (RFC 9449) where sender-constrained tokens are needed · NIST SP 800-63B (authenticators) · OWASP ASVS authentication, session and access-control chapters · OWASP Authentication, Session Management and Authorization cheat sheets.

## Constitution rules

- Use a proven identity provider or framework; do not build custom auth protocols or crypto.
- OAuth flows: authorization code + PKCE for all clients (web, SPA, mobile); no implicit or password grants. Exact redirect URI matching; `state` and `nonce` always validated.
- Tokens: short-lived access tokens, rotating refresh tokens with reuse detection; validate `iss`, `aud`, `exp`, `nbf`, signature and algorithm on every request (no `alg: none`, no algorithm confusion).
- Browser apps keep tokens out of JavaScript-readable storage (backend-for-frontend or httpOnly, `Secure`, `SameSite` cookies). Mobile apps use Keychain/Keystore.
- Authorization is enforced on the server, per request and per object, deny by default. Roles/permissions are data, not scattered `if` checks.
- Sessions: regenerate on login and privilege change; idle and absolute timeouts; logout revokes server-side state and refresh tokens.
- Credential endpoints are rate-limited and monitored; MFA available for users and required for admins.
- **Redirects**: only to allowlisted destinations; no open redirects; parameters carried across redirects are integrity-protected.
- **Header enrichment** (when `identity.header_enrichment: true`): identity headers injected by a carrier or proxy are trusted **only** when the request comes through the known enrichment hop. The edge strips any client-supplied copy before the trusted hop adds its own, and the value is treated as one signal, not sole proof of identity, for high-risk actions.

## Spec must answer

- Actors and roles; permissions matrix (role × action × resource).
- Authentication methods (password, passkeys/WebAuthn, OTP, social, enterprise SSO, header enrichment) and assurance level needed per action.
- Session lifetime, idle timeout, remember-me, concurrent sessions, step-up authentication for sensitive actions.
- Account lifecycle: registration, verification, recovery, lockout, deletion.
- **Redirect journey**: every hop from start to finish (client → edge → IdP → callback → app), what each hop adds or removes, and what happens if a hop fails or the user abandons mid-flow.
- **If header enrichment**: which network(s) inject headers, header names, how the backend knows a request came via the enrichment hop, fallback when enrichment is absent (Wi-Fi, roaming, other carriers).

## Plan must include

- Sequence diagram of each auth flow, including all redirects and header changes, with TLS termination points marked.
- Token design: types, lifetimes, storage location per client, signing keys and rotation, revocation.
- Authorization model (RBAC/ABAC/ReBAC) and where it is enforced.
- Threat model for the flows: CSRF, open redirect, code interception, token replay/theft, session fixation, credential stuffing, account enumeration, header spoofing/injection (if enrichment).
- Audit events: login success/failure, MFA, recovery, permission changes, admin actions.

## Required tasks

- Negative tests: tampered `state`/`nonce`, wrong `aud`/`iss`, expired/replayed tokens, refresh token reuse, open-redirect attempts, IDOR attempts per endpoint.
- If header enrichment: tests that client-supplied enrichment headers are stripped at the edge; tests for missing-header fallback; spoofing test from outside the trusted network.
- Rate limiting and lockout tests on credential endpoints.
- Audit logging for identity events (without secrets or full tokens).

## Review checks

- Authorization check present and tested on every new endpoint/resolver/handler.
- No tokens in URLs, logs or web storage; cookies `Secure`, `HttpOnly`, `SameSite`.
- Redirect targets allowlisted; `state`/`nonce` validated.
- Trusted-hop logic for enrichment headers present (when enabled).
