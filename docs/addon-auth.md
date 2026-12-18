# Ciel addon authentication

Desktop pairs with [ciel-addon](https://github.com/diimhaze/ciel-addon)
using a one-time code issued by the addon operator. Enter it in Settings →
Addons → Pair Ciel device. The desktop stores its P-256 key using the OS
keychain and refuses pairing if secure storage is unavailable. Pairing
requires access to `https://addon-auth.ciel.party`. Verified addon endpoints
require HTTPS, except for loopback development servers.

The main process signs a fresh pairing challenge, obtains a one-hour token,
and sends `X-Ciel-Token` and a host-bound `X-Ciel-Proof` to addons that
declare `cielAuth` or request Ciel authentication. It refreshes an expired
token once. Keys and tokens stay in the main process. Artist signature
requests to `signature.ciel.party` also use the pairing service.

For local or staging deployments, set `CIEL_PAIR_AUTH_URL` at build time.
The default is the public service. Never commit pairing codes or keys.
Pairing authorizes a device key and does not attest application identity.

The protocol was checked against
[ciel-addon revision acec88d](https://github.com/diimhaze/ciel-addon/tree/acec88d043e6be01caf791f345dbb477cd5483b2).
The desktop contract test covers challenge signing, host binding and token
refresh. A local integration check also ran the desktop client against the
referenced authentication Worker and addon verifier with an in-memory
database. Live pairing requires an operator-issued code.
