# Recorded answers of the official services

These files are **recordings of real answers**, not made-up data. The end-to-end tests (`npm run test:e2e`) play them
back so that they do not depend on the network or load public services. A request that is not recorded makes the test
fail.

- `index.json`: each request (method, address, form), with its status, type and file.
- `*.gz`: the body of each answer as the service sent it, compressed.

They only cover plots of the municipality of Xove (Lugo) used as public examples in this project, without data about
owners, which the public services do not give.

Aerial photos and maps are not recorded one by one: a single real tile of each kind is repeated in every place, so the
background of the screenshots of these tests is not the one of the plot.

## Renewing them

```sh
node scripts/record-fixtures.mjs
```

The script builds the app, runs every test against the real services, one by one, then again with the new recordings, and replaces the
old ones only if everything passes and they take less than 3 MB. If a plot or a model has changed, the figures in
`tests/helpers/expected.ts` have to be worked out again with a tool other than the app.

To add the requests of a new test to the current ones: `E2E_RECORD=1 npx playwright test new.spec.ts --workers=1`.

## Sources

Dirección General del Catastro; Instituto Geográfico Nacional and CNIG (CC BY 4.0); Xunta de Galicia; FEGA (SIGPAC);
IGME-CSIC; MITECO; European Environment Agency; Copernicus Land Monitoring Service; OpenStreetMap contributors (ODbL).
The conditions of each one are in the app, next to the data.
