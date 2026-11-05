# End-to-end suite (frontend ↔ real backend)

Drives the frontend's actual RTK Query endpoints (`src/store/api/*`, including
their response unwrapping) against the real DezenMart backend, so a contract
drift on either side fails here.

One command (starts and stops the backend harness for you):

```bash
BACKEND_DIR=/path/to/dezenmart-backend npm run test:e2e:full
```

Or by hand:

```bash
# 1. In the backend repo: real server + in-memory Mongo + stub Pandascrow
E2E_OUT=/tmp/dezenfoods-e2e.json npx ts-node --transpile-only scripts/e2e/harness.ts
# wait for E2E_READY, then in this repo:
E2E_FILE=/tmp/dezenfoods-e2e.json npm run test:e2e
```

Not covered: image upload (Cloudinary), the Google sign-in redirect, browser
rendering. Pandascrow is a stub, so its real request/response behaviour is not
exercised.

## Live suite (your running backend + the real Pandascrow sandbox)

`food-live.e2e.ts` drives the same endpoints against the backend you already
run (`npm run dev` in dezenmart-backend, port 3000) with nothing stubbed: the
bank list, account-name lookup, virtual accounts, `confirm-payment` and payouts
all hit `sandbox.pandascrow.io`.

```bash
npm run test:e2e:live                                      # backend on :3000
E2E_API=http://localhost:3001/api/v1 npm run test:e2e:live # another port
```

`scripts/e2e/live.ts` (backend repo) creates throwaway `e2e-live-*@dezenfood.test`
users in the local database and deletes everything they created when the run
ends. It refuses a non-local `MONGODB_URI` or a non-sandbox Pandascrow URL.

The one simulated step is the deposit: the sandbox cannot pay into a virtual
account, and its webhook cannot reach localhost. The helper sends the exact
`wallet.deposit.success` webhook Pandascrow would, signed with the real secret.
While a payment is pending, status polling also asks Pandascrow
(`/dva/confirm-payment`), so a real transfer is picked up even without a webhook.
