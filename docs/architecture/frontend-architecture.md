# Frontend architecture

Each portal is a React + TypeScript application built by Vite. React Router owns navigation,
TanStack Query will own server state, Zustand holds small client-only application state, and React
Hook Form plus Zod will provide typed form validation. Axios clients centralize API behavior and
read their base URL from `VITE_API_BASE_URL`.

Shared components live in `packages/ui`; cross-application contracts and schemas live in
`packages/types` and `packages/validation`. Each app is prepared for shadcn/ui through its
`components.json` and Tailwind configuration.

Future features should be cohesive rather than layered globally:

```text
features/farms/
├── api/
├── components/
├── hooks/
├── pages/
├── schemas/
└── types/
```

Application providers compose TanStack Query, React Router, and the future authentication provider.
An error boundary prevents an unhandled render failure from leaving a blank page.
