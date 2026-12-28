-- Accounts, written by the website's sign-in library (Better Auth); column names are the library's own.
CREATE TABLE auth_users (
    "id"             text PRIMARY KEY,
    "name"           text NOT NULL,
    "email"          text NOT NULL UNIQUE,
    "emailVerified"  boolean NOT NULL,
    "image"          text,
    "createdAt"      timestamptz NOT NULL DEFAULT now(),
    "updatedAt"      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_sessions (
    "id"         text PRIMARY KEY,
    "expiresAt"  timestamptz NOT NULL,
    "token"      text NOT NULL UNIQUE,
    "createdAt"  timestamptz NOT NULL DEFAULT now(),
    "updatedAt"  timestamptz NOT NULL,
    "ipAddress"  text,
    "userAgent"  text,
    "userId"     text NOT NULL REFERENCES auth_users ("id") ON DELETE CASCADE
);
CREATE INDEX auth_sessions_user ON auth_sessions ("userId");
CREATE TABLE auth_accounts (
    "id"                     text PRIMARY KEY,
    "accountId"              text NOT NULL,
    "providerId"             text NOT NULL,
    "userId"                 text NOT NULL REFERENCES auth_users ("id") ON DELETE CASCADE,
    "accessToken"            text,
    "refreshToken"           text,
    "idToken"                text,
    "accessTokenExpiresAt"   timestamptz,
    "refreshTokenExpiresAt"  timestamptz,
    "scope"                  text,
    "password"               text,
    "createdAt"              timestamptz NOT NULL DEFAULT now(),
    "updatedAt"              timestamptz NOT NULL
);
CREATE INDEX auth_accounts_user ON auth_accounts ("userId");
CREATE TABLE auth_verifications (
    "id"          text PRIMARY KEY,
    "identifier"  text NOT NULL,
    "value"       text NOT NULL,
    "expiresAt"   timestamptz NOT NULL,
    "createdAt"   timestamptz NOT NULL DEFAULT now(),
    "updatedAt"   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_verifications_identifier ON auth_verifications ("identifier");

-- A keyed hash of a guest's internet address, kept for one day to cap guests who clear their cookies.
ALTER TABLE requests ADD COLUMN address_hash text;
CREATE INDEX requests_address ON requests (address_hash, created_at) WHERE address_hash IS NOT NULL;
