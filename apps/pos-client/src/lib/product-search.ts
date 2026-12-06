export type SearchableProduct = {
  name: string;
  default_code: string;
  barcode: string;
};

export function findExactMatches<T extends SearchableProduct>(products: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [];
  }
  return products.filter((product) =>
    [product.default_code, product.barcode].some((value) => value.trim().toLowerCase() === needle),
  );
}

export function filterProducts<T extends SearchableProduct>(products: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return products;
  }
  const exact = findExactMatches(products, query);
  if (exact.length > 0) {
    return exact;
  }
  return products.filter((product) =>
    [product.name, product.default_code, product.barcode].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  );
}
