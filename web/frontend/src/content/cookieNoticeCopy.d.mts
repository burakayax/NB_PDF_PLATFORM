export type CookieNoticeCopy = {
  title: string;
  description: string;
  /** Bantta görünen kısa özet; yoksa description kullanılır. */
  summary?: string;
  accept: string;
  learnMore: string;
};
export const cookieNoticeCopy: { en: CookieNoticeCopy; tr: CookieNoticeCopy };
