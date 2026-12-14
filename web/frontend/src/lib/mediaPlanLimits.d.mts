export const MEDIA_PLAN_LIMITS: {
  readonly GUEST: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
  readonly FREE: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
  readonly STARTER: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
  readonly PLUS: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
  readonly PRO: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
  readonly BUSINESS: { readonly fileSizeLimitMB: number; readonly batchLimit: number };
};
export function formatMediaSize(mb: number): string;
export function mediaSizeSentence(tr: boolean, limits?: Record<string, { fileSizeLimitMB: number; batchLimit: number }>): string;
export const MEDIA_MOBILE_INPUT_MB: number;
