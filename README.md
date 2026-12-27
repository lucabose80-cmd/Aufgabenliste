# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Firebase und Server-Funktionen

- **Zugriffsregeln:** `firestore.rules` wird nicht automatisch veröffentlicht. Nach einer Änderung in der Firebase-Konsole einfügen oder `npx firebase-tools deploy --only firestore:rules` ausführen.
- **`CRON_SECRET`:** Diese Umgebungsvariable muss in Vercel gesetzt sein. `/api/cron` antwortet nur auf Anfragen mit `Authorization: Bearer <CRON_SECRET>`.
- **Tests:** `npm run test:firebase` prüft Regeln und Server-Funktionen gegen lokale Emulatoren (Java 21 nötig). Die echte Cloud wird dabei nicht berührt.
