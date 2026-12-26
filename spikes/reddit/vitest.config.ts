import { configDefaults, defineConfig } from "vitest/config";

// The tests in browser/ are Playwright's.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, "browser/**"] } });
