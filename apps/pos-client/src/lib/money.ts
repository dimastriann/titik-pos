export type CurrencyInfo = {
  name: string;
  decimal_places: number;
};

export function formatMoney(minor: number, currency: CurrencyInfo): string {
  const value = minor / 10 ** currency.decimal_places;

  try {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: currency.name,
      minimumFractionDigits: currency.decimal_places,
      maximumFractionDigits: currency.decimal_places,
    }).format(value);
  } catch {
    return `${currency.name} ${value.toLocaleString("id-ID", {
      minimumFractionDigits: currency.decimal_places,
      maximumFractionDigits: currency.decimal_places,
    })}`;
  }
}
