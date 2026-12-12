"use client";

import { Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  CATEGORY_LABEL,
  KG,
  PRODUCT_CATEGORIES,
  UNIT_LABEL,
  productSchema,
  type ProductDTO,
  type UnitCode,
} from "@arrox/shared";
import { AdminTitle } from "@/components/admin/admin-title";
import { Badge, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, SubmitButton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { apiFieldErrors, validate } from "@/lib/forms";
import { useApi } from "@/lib/use-api";

const UNITS = Object.keys(KG) as UnitCode[];

export default function AdminProductos() {
  const q = useApi("admin-products", api.admin.products);
  const [editing, setEditing] = useState<ProductDTO | "new" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <>
      <AdminTitle kicker="Catálogo" title="Productos">
        <button type="button" className="btn btn-primario" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-5" /> Nuevo producto
        </button>
      </AdminTitle>
      {msg && (
        <Notice tone="exito" className="mb-4">
          {msg}
        </Notice>
      )}
      {q.loading && !q.data ? (
        <LoadingBlock rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !q.data?.length ? (
        <EmptyState
          title="Aún no hay productos"
          action={
            <button type="button" className="btn btn-primario" onClick={() => setEditing("new")}>
              Crear el primero
            </button>
          }
        >
          Crea los productos (bulto corriente, excelso, marcas, paddy…) para empezar a cargar precios.
        </EmptyState>
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Orden</th>
                <th scope="col">Producto</th>
                <th scope="col">Categoría</th>
                <th scope="col">Unidad</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className="sr-only">Editar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...q.data]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((p) => (
                  <tr key={p.id}>
                    <td className="num">{p.sortOrder}</td>
                    <td>
                      <p className="font-bold">{p.name}</p>
                      <p className="text-sm text-tinta-2">
                        <code>{p.slug}</code>
                        {p.brand ? ` · ${p.brand}` : ""}
                      </p>
                    </td>
                    <td className="text-sm">{CATEGORY_LABEL[p.category]}</td>
                    <td className="text-sm">{UNIT_LABEL[p.unit]}</td>
                    <td>
                      {p.active ? (
                        <Badge className="border-baja/30 bg-baja-50 text-baja">Activo</Badge>
                      ) : (
                        <Badge className="border-linea bg-papel-2 text-tinta-2">Inactivo</Badge>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-suave btn-sm"
                        onClick={() => setEditing(p)}
                        aria-label={`Editar ${p.name}`}
                      >
                        <Pencil aria-hidden="true" className="size-4" /> Editar
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Nuevo producto" : "Editar producto"}
        wide
      >
        {editing !== null && (
          <ProductForm
            product={editing === "new" ? null : editing}
            nextOrder={(q.data?.reduce((m, p) => Math.max(m, p.sortOrder), 0) ?? 0) + 10}
            onSaved={(p) => {
              q.setData((prev) => {
                const list = prev ?? [];
                return list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p];
              });
              setMsg(`Guardado: ${p.name}.`);
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function ProductForm({
  product,
  nextOrder,
  onSaved,
}: {
  product: ProductDTO | null;
  nextOrder: number;
  onSaved: (p: ProductDTO) => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(productSchema, {
      slug: String(fd.get("slug") ?? "").trim(),
      name: fd.get("name"),
      category: fd.get("category"),
      brand: String(fd.get("brand") ?? "").trim() || null,
      unit: fd.get("unit"),
      active: fd.get("active") === "on",
      isReference: fd.get("isReference") === "on",
      sortOrder: Number(fd.get("sortOrder") ?? 0),
    });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setLoading(true);
    try {
      const saved = product ? await api.admin.updateProduct(product.id, v.data) : await api.admin.createProduct(v.data);
      onSaved(saved);
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setFormError(errorMessage(err));
      setLoading(false);
    }
  }

  const d = (k: string, hint?: boolean) => (errors[k] ? `${k}-error` : hint ? `${k}-hint` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Notice tone="error">{formError}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Nombre" error={errors.name}>
          <input
            id="name"
            name="name"
            defaultValue={product?.name}
            className="campo"
            aria-invalid={!!errors.name}
            aria-describedby={d("name")}
          />
        </Field>
        <Field id="slug" label="Slug (para el CSV)" error={errors.slug} hint="minúsculas, números y guiones">
          <input
            id="slug"
            name="slug"
            defaultValue={product?.slug}
            className="campo font-mono"
            aria-invalid={!!errors.slug}
            aria-describedby={d("slug", true)}
          />
        </Field>
        <Field id="category" label="Categoría" error={errors.category}>
          <select id="category" name="category" defaultValue={product?.category ?? "CORRIENTE"} className="campo">
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="brand" label="Marca (opcional)" error={errors.brand}>
          <input
            id="brand"
            name="brand"
            defaultValue={product?.brand ?? ""}
            placeholder="Diana, Roa, Florhuila…"
            className="campo"
          />
        </Field>
        <Field id="unit" label="Unidad de precio" error={errors.unit}>
          <select id="unit" name="unit" defaultValue={product?.unit ?? "BULTO_50KG"} className="campo">
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABEL[u]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="sortOrder" label="Orden" error={errors.sortOrder}>
          <input
            id="sortOrder"
            name="sortOrder"
            type="number"
            min={0}
            max={999}
            defaultValue={product?.sortOrder ?? nextOrder}
            className="campo num"
          />
        </Field>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="active"
          defaultChecked={product?.active ?? true}
          className="size-6 accent-[#1d4a2c]"
        />
        <span className="font-bold">Activo (visible para los tenderos)</span>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="isReference"
          defaultChecked={product?.isReference ?? false}
          className="size-6 accent-[#1d4a2c]"
        />
        <span className="font-bold">
          Producto de referencia (se muestra gratis en la página pública; solo puede haber uno)
        </span>
      </label>
      <div className="flex justify-end">
        <SubmitButton loading={loading}>{product ? "Guardar cambios" : "Crear producto"}</SubmitButton>
      </div>
    </form>
  );
}
