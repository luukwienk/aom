# Saldering Transition Calculator (Example)

This repository is a **sample implementation** of the calculation as it is also done in the spreadsheet. It is meant as inspiration and a reference to help find and solve issues in the production app.

## What it does

- Splits yearly volumes into 2026/2027 using daily fractions.
- Applies the 2026 netting (saldering) rules.
- Calculates costs with the provided tariffs and staffel.
- Returns a detailed breakdown for inspection.

## Quick start

```bash
npm start
```

Open the UI in your browser:

```text
http://localhost:3000/
```

## API

- `GET /` ? simple frontend
- `GET /health` ? `{ "ok": true }`
- `GET /example` ? example input payload
- `POST /calculate` ? calculate costs

Example request:

```bash
curl -s http://localhost:3000/calculate \
  -H "Content-Type: application/json" \
  -d "{\"leveringNormaal\":2000,\"leveringDal\":0,\"terugleveringNormaal\":1000,\"terugleveringDal\":0,\"startdatum\":\"2026-03-01\"}"
```

## Local test script

```bash
npm run test:curl
```

## Project layout

```
C:\Projects\aom\
+-- server.mjs
+-- index.html
+-- test-input.json
+-- test.ps1
+-- fracties.json
+-- staffel.json
+-- tarieven.json
+-- SPEC.md
```

## Notes

- Data files are loaded from the repository root as provided.
- This is a minimal, local test service (no database, no auth).
- The UI is intended for quick scenario comparisons, not production use.

## License

MIT (or choose your preferred license).
