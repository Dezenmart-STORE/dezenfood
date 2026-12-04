import { useState } from "react";
import { Link } from "react-router-dom";
import { FiEdit2, FiTrash2, FiPlus } from "react-icons/fi";
import { useAuth } from "../../../../context/AuthContext";
import { useSnackbar } from "../../../../context/SnackbarContext";
import { useDeleteProductMutation, useGetProductsBySellerQuery } from "../../../../store/api";
import { formatNaira } from "../../../../utils/food";
import { getErrorMessage } from "../../../../utils/errors";
import type { Product } from "../../../../utils/types";
import LoadingSpinner from "../../../common/LoadingSpinner";
import Modal from "../../../common/Modal";
import EditProductModal from "./EditProductModal";

/** The vendor's own listings, hidden ones included, with edit and delete. */
export default function MyProducts({ onCreate }: { onCreate: () => void }) {
  const { user } = useAuth();
  const { data: products = [], isLoading, isError, refetch } = useGetProductsBySellerQuery(user?._id ?? "", {
    skip: !user?._id,
  });
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="py-10 text-center text-sm">
        <p className="text-red-400" role="alert">We couldn't load your listings.</p>
        <button onClick={() => refetch()} className="mt-3 text-brand hover:underline">Try again</button>
      </div>
    );
  }
  if (products.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-gray-400">You haven't listed anything yet.</p>
        <button onClick={onCreate} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white">
          <FiPlus /> List a product
        </button>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-3">
        {products.map((p) => (
          <li key={p._id} className="flex gap-3 rounded-2xl bg-[#292B30] p-3">
            <Link to={`/product/${p._id}`} className="flex-shrink-0">
              <img
                src={p.images?.[0] || "https://placehold.co/96x96?text=No+Image"}
                alt=""
                className="h-20 w-20 rounded-xl object-cover"
              />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/product/${p._id}`} className="truncate text-sm font-semibold text-white hover:underline">
                  {p.name}
                </Link>
                {p.isActive === false && (
                  <span className="flex-shrink-0 rounded-full bg-[#3A3C41] px-2 py-0.5 text-[10px] font-medium text-gray-300">Hidden</span>
                )}
              </div>
              <p className="mt-0.5 text-sm font-bold text-white">{formatNaira(p.price)}</p>
              <p className="text-xs text-gray-400">{Number(p.stock)} available</p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => setEditing(p)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3A3C41] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#45474d]"
                >
                  <FiEdit2 size={12} /> Edit
                </button>
                <button
                  onClick={() => setDeleting(p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-900/50 bg-red-900/20 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-900/30"
                >
                  <FiTrash2 size={12} /> Delete
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {editing && <EditProductModal product={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteProductModal product={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}

function DeleteProductModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [deleteProduct, { isLoading }] = useDeleteProductMutation();
  const { showSnackbar } = useSnackbar();
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setError(null);
    try {
      await deleteProduct(product._id).unwrap();
      showSnackbar(`"${product.name}" deleted`, "success");
      onClose();
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Delete listing?">
      <div className="space-y-4 px-1">
        <p className="text-sm text-gray-300">
          <span className="font-semibold text-white">{product.name}</span> will be removed from your menu permanently.
          This can't be undone.
        </p>
        <p className="text-xs text-gray-500">Only want to pause it? Edit the listing and turn off "Visible to buyers" instead.</p>
        {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl bg-[#3A3C41] py-3 text-sm font-semibold text-white">Cancel</button>
          <button
            onClick={confirm}
            disabled={isLoading}
            className="flex-1 rounded-xl bg-red-700 py-3 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50"
          >
            {isLoading ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
