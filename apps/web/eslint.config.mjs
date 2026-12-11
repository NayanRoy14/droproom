import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  globalIgnores([".next/**", "next-env.d.ts", "node_modules/**"]),
  ...nextCoreWebVitals,
  {
    // These rules target the optional React Compiler, which this app does not use.
    // The flagged patterns (reading browser state after mount, refs for drafts and
    // sockets) are deliberate and correct without it.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
    },
  },
]);
