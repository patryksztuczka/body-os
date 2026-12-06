# Identity

Who is calling. Identity owns the people who can sign in, how they prove who they are, and how long that proof lasts. Other contexts reference a User by id and learn the caller from Identity's middleware.

## Language

**User**:
A person who can sign in. body-os has one, its owner. Every other context refers to a User by id only.
_Avoid_: Account, member, customer, profile

**Sign-in**:
Proving to the system that you are a User, which starts a Session. The starter offers email and password (Identity ADR 0001) and Social sign-in.
_Avoid_: Login, log in, authenticate (as a noun)

**Sign-up**:
Becoming a User. Only the owner does it, from the command line; no page and no Social sign-in creates a User (root ADR 0017).
_Avoid_: Register, create account

**Password change**:
The owner replacing a User's password from the command line. There is no reset link and no mail (root ADR 0017).
_Avoid_: Password reset, password recovery, forgot password (as a noun)

**Social sign-in**:
Sign-in through GitHub or Google instead of a password, offered only when the deployment configures that provider. It signs in an existing User and never creates one.
_Avoid_: OAuth login, SSO

**Session**:
The period during which the system accepts a signed-in User's requests without asking again. It ends at sign-out or when it expires.
_Avoid_: Token, cookie, login

**Current User**:
The User a request acts for, known only after Identity has checked the Session. A request without one is refused before any other context sees it.
_Avoid_: Viewer, me, principal

**MCP client**:
An AI assistant or tool that calls the MCP endpoint for a User, such as Claude or Cursor. It registers itself with Identity, and acts only for a User who gave it Consent.
_Avoid_: Agent, integration, connected app, OAuth client (outside the auth package)

**Consent**:
A User's permission for one MCP client to act for them. The User gives it once on the consent screen, after Sign-in; the MCP client then holds an access token bound to the MCP endpoint.
_Avoid_: Authorization, grant, approval
