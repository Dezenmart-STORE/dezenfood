import { baseApi } from './baseApi';
import type { Order, Product } from '../../utils/types';
import type { VendorProfile, VendorStatus } from './vendorsApi';

const list = <T,>(res: unknown, key: string): T[] => {
  const r = res as Record<string, unknown>;
  const d = (r?.data ?? r) as Record<string, unknown> | T[];
  if (Array.isArray(d)) return d;
  const v = (d as Record<string, unknown>)?.[key];
  return Array.isArray(v) ? (v as T[]) : [];
};

/** { data: { [key]: T } } -> T, tolerating a bare object. */
const one = <T,>(res: unknown, key: string): T => {
  const r = res as Record<string, unknown>;
  const d = (r?.data ?? r) as Record<string, unknown>;
  return (d?.[key] ?? d) as T;
};

export type DisputeResolution = 'release_to_vendor' | 'refund_buyer';

/** Admin responses populate the owning user, so the back office can contact them. */
export type AdminVendor = Omit<VendorProfile, 'user'> & {
  user: { _id: string; name?: string; email?: string } | string;
};

export const adminApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAdminVendors: builder.query<AdminVendor[], { status?: VendorStatus } | void>({
      query: (arg) => `/admin/vendors${arg?.status ? `?status=${arg.status}` : ''}`,
      transformResponse: (res: unknown) => list<AdminVendor>(res, 'vendors'),
      providesTags: [{ type: 'Admin', id: 'VENDORS' }],
    }),
    getAdminVendor: builder.query<AdminVendor, string>({
      query: (id) => `/admin/vendors/${id}`,
      transformResponse: (res: unknown) => one<AdminVendor>(res, 'vendor'),
      providesTags: (_r, _e, id) => [{ type: 'Admin', id: `VENDOR-${id}` }],
    }),
    /** All of a vendor's listings, including ones they have hidden. */
    getAdminVendorProducts: builder.query<Product[], string>({
      query: (id) => `/admin/vendors/${id}/products`,
      transformResponse: (res: unknown) => list<Product>(res, 'products'),
      providesTags: (_r, _e, id) => [{ type: 'Admin', id: `VENDOR-PRODUCTS-${id}` }],
    }),
    /** Deletes the listing; the backend notifies the vendor in-app and by email. */
    removeProductAsAdmin: builder.mutation<{ productId: string; productName: string }, { productId: string; vendorId: string; reason: string }>({
      query: ({ productId, reason }) => ({
        url: `/admin/products/${productId}/remove`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { reason },
      }),
      transformResponse: (res: unknown) =>
        ((res as { data?: unknown })?.data ?? res) as { productId: string; productName: string },
      invalidatesTags: (_r, _e, { productId, vendorId }) => [
        { type: 'Admin', id: `VENDOR-PRODUCTS-${vendorId}` },
        { type: 'Product', id: productId },
        { type: 'Products', id: 'LIST' },
        { type: 'Products', id: 'SELLER' },
      ],
    }),
    reviewVendor: builder.mutation<VendorProfile, { id: string; status: Extract<VendorStatus, 'approved' | 'rejected' | 'suspended'>; reason?: string }>({
      query: ({ id, ...body }) => ({
        url: `/admin/vendors/${id}/review`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
      transformResponse: (res: unknown) => one<VendorProfile>(res, 'vendor'),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Admin', id: 'VENDORS' }, { type: 'Admin', id: `VENDOR-${id}` }],
    }),

    getAdminDisputes: builder.query<Order[], void>({
      query: () => '/admin/disputes',
      transformResponse: (res: unknown) => list<Order>(res, 'orders'),
      providesTags: [{ type: 'Admin', id: 'DISPUTES' }],
    }),
    resolveDispute: builder.mutation<Order, { orderId: string; resolution: DisputeResolution; note?: string }>({
      query: ({ orderId, ...body }) => ({
        url: `/admin/disputes/${orderId}/resolve`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
      transformResponse: (res: unknown) => one<Order>(res, 'order'),
      invalidatesTags: [{ type: 'Admin', id: 'DISPUTES' }, { type: 'Orders', id: 'LIST' }],
    }),

    getAdminOrders: builder.query<Order[], { status?: string } | void>({
      query: (arg) => `/admin/orders${arg?.status ? `?status=${arg.status}` : ''}`,
      transformResponse: (res: unknown) => list<Order>(res, 'orders'),
      providesTags: [{ type: 'Admin', id: 'ORDERS' }],
    }),
  }),
});

export const {
  useGetAdminVendorsQuery,
  useGetAdminVendorQuery,
  useGetAdminVendorProductsQuery,
  useRemoveProductAsAdminMutation,
  useReviewVendorMutation,
  useGetAdminDisputesQuery,
  useResolveDisputeMutation,
  useGetAdminOrdersQuery,
} = adminApi;
