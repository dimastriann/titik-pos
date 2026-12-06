export type SearchableProduct = {
  name: string;
  default_code: string;
  barcode: string;
  category_names?: string[];
};

export function productsInCategory<T extends SearchableProduct>(
  products: T[],
  category: string | null,
): T[] {
  if (!category) {
    return products;
  }
  return products.filter((product) => product.category_names?.includes(category));
}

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
