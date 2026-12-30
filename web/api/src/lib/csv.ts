/**
 * Excel "=", "+", "-", "@" ile başlayan metni formül sanıp çalıştırabilir; ad ve e-posta gibi alanlar
 * kullanıcıdan gelir. Başına tek tırnak konur; sayılar ("-12,50") olduğu gibi kalır.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) && !/^[+-]?\d+(?:[.,]\d+)*$/.test(value) ? `'${value}` : value;
}
