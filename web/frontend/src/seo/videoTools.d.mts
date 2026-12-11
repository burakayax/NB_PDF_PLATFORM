import type { Language } from "../i18n/landing";
export const VIDEO_GROUPS: { id: string; tr: string; en: string; items: string[] }[];
export const VIDEO_TOOL_SEO_RAW: Record<string, Record<Language, { title: string; description: string; h1: string; intro: string; keywords: string[]; faq: { q: string; a: string }[] }>>;
export const VIDEO_TOOL_SLUGS: string[];
export const VIDEO_TOOL_EN_SLUGS: Record<string, string>;
export const VIDEO_TOOL_STEPS: Record<string, Record<Language, { title: string; detail: string }[]>>;
export const VIDEO_TOOL_RELATED: Record<string, string[]>;
export const VIDEO_TOOL_META: { slug: string; icon: string; grad: string; trName: string; enName: string; trDesc: string; enDesc: string }[];
