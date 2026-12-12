/** Genel sürücünün tek başına çalıştıramadığı araçlar için ön hazırlık adımları. */
import type { Page } from "@playwright/test";

export const RECIPES: Record<string, (page: Page) => Promise<void>> = {};
