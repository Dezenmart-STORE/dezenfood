import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { FiArrowLeft, FiTrash2 } from "react-icons/fi";
import Container from "../components/common/Container";
import LoadingSpinner from "../components/common/LoadingSpinner";
import Modal from "../components/common/Modal";
import VendorStatusBadge from "../components/admin/VendorStatusBadge";
import { useAuth } from "../context/AuthContext";
import { useSnackbar } from "../context/SnackbarContext";
import {
  useGetAdminVendorProductsQuery,
  useGetAdminVendorQuery,
  useRemoveProductAsAdminMutation,
} from "../store/api";
import { formatNaira } from "../utils/food";
import { getErrorMessage } from "../utils/errors";
import type { Product } from "../utils/types";

const REASON_MIN = 5;
const REASON_MAX = 500;

/**
 * One vendor in the back office: profile, owner contact, and every listing,
 * hidden ones included. Admins can remove a listing with a reason, which the
 * backend sends to the vendor in-app and by email.
 */
export default function AdminVendor() {
  const { user, isLoading } = useAuth();
  const { vendorId = "" } = useParams<{ vendorId: string }>();
  const isAdmin = (user as { role?: string } | null)?.role === "admin";

  if (isLoading) return null;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <VendorDetail vendorId={vendorId} />;
}

function VendorDetail({ vendorId }: { vendorId: string }) {
  const { data: vendor, isLoading, isError, error } = useGetAdminVendorQuery(vendorId);
  const products = useGetAdminVendorProductsQuery(vendorId);
  const [removing, setRemoving] = useState<Product | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the list the admin came from (keeps its filter); a direct link falls back to /admin.
  const goBack = () => (location.key !== "default" ? navigate(-1) : navigate("/admin"));

  if (isLoading) {
    return <div className="flex min-h-[50vh] items-center justify-center bg-Dark"><LoadingSpinner size="lg" /></div>;
  }
  if (isError || !vendor) {
    const notFound = (error as { status?: number })?.status === 404;
    return (
      <Container className="py-16 text-center">
        <p className="text-gray-300">{notFound ? "Vendor not found." : "We couldn't load this vendor."}</p>
        <Link to="/admin" className="mt-4 inline-block text-sm text-brand hover:underline">Back to admin</Link>
      </Container>
    );
  }

  const owner = typeof vendor.user === "object" ? vendor.user : null;
  const list = products.data ?? [];

  return (
    <div className="bg-Dark min-h-screen">
      <Container className="max-w-4xl py-6">
        <button onClick={goBack} className="inline-flex items-center gap-1 text-sm text-gray-400 hover:text-white">
          <FiArrowLeft /> Admin
        </button>

        <section className="mt-3 rounded-2xl bg-[#292B30] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {vendor.logo && <img src={vendor.logo} alt="" className="h-12 w-12 rounded-full object-cover" />}
              <div>
                <h1 className="text-xl font-bold text-white">{vendor.businessName}</h1>
                <p className="text-xs text-gray-400">Vendor since {new Date(vendor.createdAt).toLocaleDateString()}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <VendorStatusBadge status={vendor.status} />
              {vendor.status === "approved" && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${vendor.isOpen ? "bg-green-900/40 text-green-300" : "bg-[#3A3C41] text-gray-300"}`}>
                  {vendor.isOpen ? "Open" : "Closed"}
                </span>
              )}
            </div>
          </div>

          {vendor.description && <p className="mt-3 text-sm text-gray-300">{vendor.description}</p>}
          {vendor.rejectionReason && vendor.status !== "approved" && (
            <p className="mt-3 rounded-lg bg-[#212428] p-2 text-sm text-amber-200">Reason on file: {vendor.rejectionReason}</p>
          )}

          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Detail label="Owner" value={owner?.name} />
            <Detail label="Email" value={owner?.email && <a href={`mailto:${owner.email}`} className="text-brand hover:underline">{owner.email}</a>} />
            <Detail label="Phone" value={vendor.phone && <a href={`tel:${vendor.phone}`} className="text-brand hover:underline">{vendor.phone}</a>} />
            <Detail label="Location" value={[vendor.address, vendor.lga, vendor.state].filter(Boolean).join(", ")} />
            <Detail label="Categories" value={vendor.categories?.join(", ")} />
            <Detail
              label="Opening hours"
              value={vendor.openingHours && `${vendor.openingHours.days.join(", ")} · ${vendor.openingHours.open}–${vendor.openingHours.close}`}
            />
            <Detail
              label="Payout account"
              value={vendor.payoutAccount && `${vendor.payoutAccount.bankName ?? "Bank"} · ${vendor.payoutAccount.accountName} · ${vendor.payoutAccount.accountNumberMasked}`}
            />
          </dl>
          {vendor.status === "approved" && (
            <Link to={`/vendors/${vendor._id}`} className="mt-4 inline-block text-xs text-brand hover:underline">View public storefront</Link>
          )}
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-semibold text-white">
            Products {products.data && <span className="text-sm font-normal text-gray-400">({list.length})</span>}
          </h2>
          {products.isLoading ? (
            <LoadingSpinner />
          ) : products.isError ? (
            <p className="py-6 text-sm text-red-400" role="alert">Couldn't load products. {getErrorMessage(products.error)}</p>
          ) : list.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-500">This vendor has no listings.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {list.map((p) => (
                <li key={p._id} className="flex gap-3 rounded-2xl bg-[#292B30] p-3">
                  <img src={p.images?.[0] || "https://placehold.co/96x96?text=No+Image"} alt="" className="h-20 w-20 flex-shrink-0 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/product/${p._id}`} className="truncate text-sm font-semibold text-white hover:underline">{p.name}</Link>
                      {p.isActive === false && <span className="flex-shrink-0 rounded-full bg-[#3A3C41] px-2 py-0.5 text-[10px] text-gray-300">Hidden by vendor</span>}
                    </div>
                    <p className="text-xs text-gray-400">{p.category} · {Number(p.stock)} in stock · listed {new Date(p.createdAt).toLocaleDateString()}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-gray-400">{p.description}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{formatNaira(p.price)}</span>
                      <button
                        onClick={() => setRemoving(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-900/50 bg-red-900/20 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-900/30"
                      >
                        <FiTrash2 size={12} /> Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Container>

      {removing && (
        <RemoveProductModal
          product={removing}
          vendorId={vendorId}
          vendorName={vendor.businessName}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-gray-200">{value || <span className="text-gray-600">-</span>}</dd>
    </div>
  );
}

function RemoveProductModal({
  product,
  vendorId,
  vendorName,
  onClose,
}: {
  product: Product;
  vendorId: string;
  vendorName: string;
  onClose: () => void;
}) {
  const [remove, { isLoading }] = useRemoveProductAsAdminMutation();
  const { showSnackbar } = useSnackbar();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const trimmed = reason.trim();
  const valid = trimmed.length >= REASON_MIN;

  const submit = async () => {
    if (!valid) {
      setError(`Give the vendor a reason (at least ${REASON_MIN} characters).`);
      return;
    }
    setError(null);
    try {
      await remove({ productId: product._id, vendorId, reason: trimmed }).unwrap();
      showSnackbar(`Removed "${product.name}". ${vendorName} has been notified.`, "success");
      onClose();
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Remove listing">
      <div className="space-y-4 px-1">
        <p className="text-sm text-gray-300">
          <span className="font-semibold text-white">{product.name}</span> will be deleted from {vendorName}'s menu.
          The vendor gets an in-app notification and an email with the reason below. This can't be undone.
        </p>
        <div>
          <label htmlFor="remove-reason" className="mb-1 block text-xs font-medium text-gray-300">Reason (sent to the vendor)</label>
          <textarea
            id="remove-reason"
            rows={4}
            value={reason}
            maxLength={REASON_MAX}
            onChange={(e) => { setReason(e.target.value); setError(null); }}
            placeholder="e.g. Photos don't match the item described. Please relist with photos of the actual dish."
            className="w-full rounded-xl bg-[#3A3C41] px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-brand"
          />
          <p className="mt-1 text-right text-[11px] text-gray-500">{trimmed.length}/{REASON_MAX}</p>
        </div>
        {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl bg-[#3A3C41] py-3 text-sm font-semibold text-white">Cancel</button>
          <button
            onClick={submit}
            disabled={isLoading || !valid}
            className="flex-1 rounded-xl bg-red-700 py-3 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50"
          >
            {isLoading ? "Removing…" : "Remove & notify vendor"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
