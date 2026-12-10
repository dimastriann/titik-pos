import type { Currency, Product } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type ProductGridProps = {
  products: Product[];
  currency: Currency;
  onAdd: (product: Product) => void;
};

export function ProductGrid({ products, currency, onAdd }: ProductGridProps) {
  return (
    <div className="product-grid">
      {products.map((product) => (
        <button
          key={product.id}
          type="button"
          className="product-card"
          onClick={() => onAdd(product)}
          aria-label={strings.pos.addProduct(product.name)}
        >
          {product.image ? (
            <span className="product-image">
              <img src={product.image} alt="" loading="lazy" />
            </span>
          ) : null}
          <span className="product-name">{product.name}</span>
          <span className="product-code">
            {product.default_code || product.barcode || `#${product.id}`}
          </span>
          <span className="product-price">{formatMoney(product.price, currency)}</span>
        </button>
      ))}
    </div>
  );
}
