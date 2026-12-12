import { useId } from "react";
import { UNIT_LABEL, type ProductDTO } from "@arrox/shared";

export function ProductPicker({
  products,
  value,
  onChange,
  label = "Producto",
}: {
  products: ProductDTO[];
  value: string | null;
  onChange: (id: string) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="etiqueta">
        {label}
      </label>
      <select id={id} className="campo" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.brand ? ` (${p.brand})` : ""} · {UNIT_LABEL[p.unit]}
          </option>
        ))}
      </select>
    </div>
  );
}
