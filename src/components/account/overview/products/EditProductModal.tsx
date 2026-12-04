import { FormEvent, useCallback, useEffect, useState } from "react";
import Modal from "../../../common/Modal";
import MediaUpload, { MediaFile } from "./MediaUpload";
import { useUpdateProductMutation } from "../../../../store/api";
import { useSnackbar } from "../../../../context/SnackbarContext";
import { getErrorMessage } from "../../../../utils/errors";
import { WEEKDAYS, formatNaira, type Weekday } from "../../../../utils/food";
import type { Product } from "../../../../utils/types";

// Same limits the backend enforces on an update.
const NAME_MIN = 3;
const NAME_MAX = 100;
const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 1000;

const inputCls = (hasError?: boolean) =>
  `w-full bg-[#3A3C41] text-white px-3 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand placeholder-gray-600 disabled:opacity-50 ${
    hasError ? "ring-1 ring-red-500" : ""
  }`;

type Errors = Partial<Record<"name" | "description" | "price" | "stock" | "minOrder" | "prepTime" | "submit", string>>;

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-gray-300">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-[11px] text-gray-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-400" role="alert">{error}</p>}
    </div>
  );
}

interface Props {
  product: Product;
  onClose: () => void;
}

/** Edits the fields vendors change most often. Everything else stays as listed. */
export default function EditProductModal({ product, onClose }: Props) {
  const [updateProduct, { isLoading }] = useUpdateProductMutation();
  const { showSnackbar } = useSnackbar();

  // Options (variants) carry their own quantities that must add up to stock,
  // so stock is locked for those listings rather than silently going out of sync.
  const hasVariants = (product.type ?? []).length > 0;

  const [form, setForm] = useState({
    name: product.name ?? "",
    description: product.description ?? "",
    price: String(product.price ?? ""),
    stock: String(product.stock ?? ""),
    minOrder: String(product.minOrderQty ?? 1),
    prepTime: product.prepTimeMinutes != null ? String(product.prepTimeMinutes) : "",
  });
  const [days, setDays] = useState<Weekday[]>(product.availableDays?.length ? product.availableDays : [...WEEKDAYS]);
  const [isActive, setIsActive] = useState(product.isActive !== false);
  const [newImages, setNewImages] = useState<MediaFile[]>([]);
  const [errors, setErrors] = useState<Errors>({});

  const set = (field: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, submit: undefined }));
  };

  const addImages = useCallback((incoming: MediaFile[]) => setNewImages((p) => [...p, ...incoming].slice(0, 5)), []);
  const removeImage = useCallback((i: number) => {
    setNewImages((p) => {
      URL.revokeObjectURL(p[i].preview);
      return p.filter((_, idx) => idx !== i);
    });
  }, []);
  useEffect(() => () => newImages.forEach((m) => URL.revokeObjectURL(m.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const validate = (): boolean => {
    const e: Errors = {};
    const name = form.name.trim();
    const description = form.description.trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX) e.name = `Name must be ${NAME_MIN}-${NAME_MAX} characters`;
    if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX)
      e.description = `Description must be ${DESCRIPTION_MIN}-${DESCRIPTION_MAX} characters`;

    const price = Number(form.price);
    if (!form.price.trim() || !Number.isFinite(price) || price <= 0) e.price = "Enter a price greater than zero";

    const stock = Number(form.stock);
    if (!Number.isInteger(stock) || stock < 1)
      e.stock = "Enter a whole number of at least 1. To pause sales, turn off \"Visible to buyers\".";

    const minOrder = Number(form.minOrder);
    if (!Number.isInteger(minOrder) || minOrder < 1) e.minOrder = "Minimum order must be at least 1";
    else if (!e.stock && minOrder > stock) e.minOrder = "Minimum order can't be more than the quantity available";

    const prep = Number(form.prepTime);
    if (!form.prepTime.trim() || !Number.isInteger(prep) || prep < 1) e.prepTime = "Enter the preparation time in minutes";

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;

    const data = new FormData();
    data.append("name", form.name.trim());
    data.append("description", form.description.trim());
    data.append("price", Number(form.price).toFixed(2));
    if (!hasVariants) data.append("stock", form.stock);
    data.append("minOrderQty", form.minOrder);
    data.append("prepTimeMinutes", form.prepTime);
    data.append("availableDays", JSON.stringify(days));
    data.append("isActive", String(isActive));
    newImages.forEach((m) => data.append("images", m.file));

    try {
      await updateProduct({ id: product._id, data }).unwrap();
      showSnackbar("Listing updated", "success");
      onClose();
    } catch (err) {
      setErrors({ submit: getErrorMessage(err) });
    }
  };

  const toggleDay = (d: Weekday) => setDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]));

  return (
    <Modal isOpen onClose={onClose} title="Edit listing" maxWidth="md:max-w-lg">
      <form onSubmit={submit} className="space-y-4 px-1" noValidate>
        <label className="flex items-center justify-between gap-3 rounded-xl bg-[#292B30] px-3 py-3">
          <span>
            <span className="block text-sm font-medium text-white">Visible to buyers</span>
            <span className="block text-[11px] text-gray-500">Turn off to hide it from your menu without deleting it.</span>
          </span>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-5 w-5 accent-orange-500"
          />
        </label>

        <Field label="Name" error={errors.name}>
          <input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={NAME_MAX} className={inputCls(!!errors.name)} />
        </Field>

        <Field label="Description" error={errors.description} hint={`${form.description.trim().length}/${DESCRIPTION_MAX}`}>
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={DESCRIPTION_MAX}
            className={inputCls(!!errors.description)}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Price per portion (₦)"
            error={errors.price}
            hint={Number(form.price) > 0 ? `Buyers see ${formatNaira(Number(form.price))}` : undefined}
          >
            <input type="number" min="0" step="50" inputMode="decimal" value={form.price} onChange={(e) => set("price", e.target.value)} className={inputCls(!!errors.price)} />
          </Field>
          <Field
            label="Quantity available"
            error={errors.stock}
            hint={hasVariants ? "Set by this item's options" : undefined}
          >
            <input type="number" min="1" inputMode="numeric" value={form.stock} disabled={hasVariants} onChange={(e) => set("stock", e.target.value)} className={inputCls(!!errors.stock)} />
          </Field>
          <Field label="Minimum order" error={errors.minOrder}>
            <input type="number" min="1" inputMode="numeric" value={form.minOrder} onChange={(e) => set("minOrder", e.target.value)} className={inputCls(!!errors.minOrder)} />
          </Field>
          <Field label="Prep time (minutes)" error={errors.prepTime}>
            <input type="number" min="1" inputMode="numeric" value={form.prepTime} onChange={(e) => set("prepTime", e.target.value)} className={inputCls(!!errors.prepTime)} />
          </Field>
        </div>

        <Field label="Days you can fulfil">
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                onClick={() => toggleDay(d)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${days.includes(d) ? "bg-brand text-white" : "bg-[#3A3C41] text-gray-300 hover:text-white"}`}
              >
                {d}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Photos">
          {newImages.length === 0 && product.images?.length > 0 && (
            <div className="mb-2 flex gap-2 overflow-x-auto">
              {product.images.map((src) => (
                <img key={src} src={src} alt="" className="h-16 w-16 flex-shrink-0 rounded-lg object-cover" />
              ))}
            </div>
          )}
          <MediaUpload files={newImages} onAdd={addImages} onRemove={removeImage} />
          <p className="mt-1 text-[11px] text-gray-500">
            {newImages.length > 0 ? "These photos will replace the current ones." : "Add photos only if you want to replace the current ones."}
          </p>
        </Field>

        {errors.submit && <p className="text-center text-sm text-red-400" role="alert">{errors.submit}</p>}

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl bg-[#3A3C41] py-3 text-sm font-semibold text-white">
            Cancel
          </button>
          <button type="submit" disabled={isLoading} className="flex-1 rounded-xl bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50">
            {isLoading ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
