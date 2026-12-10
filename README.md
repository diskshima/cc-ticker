# Google Assistant -> Crypto Currency Prices

## Getting Started

1. Install command line tools necessary for development.
    ```bash
    npm install -g firebase-tools ts-node
    ```
1. Install the Node.js version pinned in `.node-version` (24.24.0) and install Node modules
    ```bash
    cd functions
    npm ci
    ```
1. Build, lint and run the handler checks
    ```bash
    cd functions
    npm test
    ```

## Configuration

The LINE channel secret and access token are read from Secret Manager, because
`firebase-functions` v7 no longer exposes `functions.config()`:

```bash
firebase functions:secrets:set LINE_CHANNEL_SECRET
firebase functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN
```

## Deploying

The function is 2nd gen, so it runs on Cloud Run and its URL changes. Before
the first deploy of this version:

1. Delete the 1st gen function, because a 1st and 2nd gen function cannot share
   a name in a region.
    ```bash
    firebase functions:delete quote
    ```
1. Set the two secrets above.
1. Deploy and point the LINE webhook URL and the Dialogflow fulfillment URL at
   the new function URL that the deploy prints.
    ```bash
    cd functions
    npm run deploy
    ```

## Running

The scripts under `scripts/` are for trying out some of the scripts.

```bash
ts-node scripts/tickersRunner.ts bitflyer BTC/JPY
```
