import fs from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import {
  adminApi,
  baseApi,
  ordersApi,
  paymentsApi,
  userApi,
  vendorsApi,
} from '../../store/api';

/**
 * Live suite: the frontend's real RTK Query endpoints against the backend
 * running on localhost:3000 and the REAL Pandascrow sandbox (bank list,
 * account lookup, virtual accounts, confirm-payment, transfers). Only the
 * deposit itself is simulated, because the sandbox has no way to pay into a
 * virtual account and its webhook cannot reach localhost. See README.md.
 */
const env = JSON.parse(fs.readFileSync(process.env.E2E_FILE as string, 'utf8')) as {
  api: string;
  control: string;
  users: Record<'vendor' | 'buyer' | 'admin' | 'stranger', { id: string; token: string }>;
};

const store = configureStore({
  reducer: { [baseApi.reducerPath]: baseApi.reducer },
  middleware: (gdm) => gdm().concat(baseApi.middleware),
});

const as = (who: keyof typeof env.users | null) =>
  who ? localStorage.setItem('auth_token', env.users[who].token) : localStorage.removeItem('auth_token');

const mutate = async <T>(who: keyof typeof env.users, thunk: unknown): Promise<T> => {
  as(who);
  try {
    return await (store.dispatch as (a: unknown) => { unwrap: () => Promise<T> })(thunk).unwrap();
  } catch (e) {
    const err = e as { status?: number; data?: unknown };
    throw Object.assign(new Error(`HTTP ${err.status}: ${JSON.stringify(err.data)}`), err);
  }
};
const query = async <T>(who: keyof typeof env.users | null, thunk: unknown): Promise<T> => {
  as(who);
  const res = (await (store.dispatch as (a: unknown) => Promise<{ data?: T; error?: unknown }>)(thunk)) as {
    data?: T;
    error?: unknown;
  };
  if (res.error) throw Object.assign(new Error(`query failed: ${JSON.stringify(res.error)}`), res.error);
  return res.data as T;
};
const fresh = { forceRefetch: true, subscribe: false };
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as { status?: number; data?: { message?: string } };
  }
  throw new Error('expected the request to fail');
};
const control = (path: string, body: unknown = {}) =>
  fetch(env.control + path, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());

// Pandascrow's documented sandbox test account.
const TEST_BANK = '044';
const TEST_ACCOUNT = '0690000031';
const RETURN_URL = 'http://localhost:5173/payment/callback';

let vendorId = '';
let productId = '';

const placeOrder = (quantity = 1) =>
  mutate<any>('buyer', ordersApi.endpoints.createFoodOrder.initiate({
    vertical: 'food', items: [{ product: productId, quantity }], fulfilment: 'pickup',
  }));
const startPayment = (orderId: string) =>
  mutate<any>('buyer', paymentsApi.endpoints.initializeFiatPayment.initiate({
    orderId, provider: 'pandascrow', email: 'buyer@dezenfood.test', returnUrl: RETURN_URL,
  }));

describe('DezenFoods frontend ↔ local backend ↔ Pandascrow sandbox', () => {
  beforeAll(async () => {
    // The backend must be up before anything else is worth reporting.
    const res = await fetch(`${env.api}/payments/methods?product=dezenfood`).catch(() => undefined);
    if (!res?.ok) throw new Error(`Backend not reachable at ${env.api}. Start it with \`npm run dev\` in dezenmart-backend.`);
  });
  afterAll(async () => {
    await control('/cleanup');
  });

  it('bank list comes from Pandascrow, clean', async () => {
    const banks = await query<any[]>('vendor', vendorsApi.endpoints.getBanks.initiate(undefined, fresh));
    expect(banks.length).toBeGreaterThan(100);
    expect(banks).toContainEqual({ code: TEST_BANK, name: 'Access Bank' });
    // Pandascrow returns some codes with trailing newlines; the backend must strip them.
    expect(banks.filter((b) => b.code !== b.code.trim() || b.name !== b.name.trim())).toEqual([]);
  });

  it('account lookup is verified by Pandascrow, and rejects nonsense', async () => {
    const resolved = await mutate<any>('vendor', vendorsApi.endpoints.resolveBankAccount.initiate({ bankCode: TEST_BANK, accountNumber: TEST_ACCOUNT }));
    expect(resolved.accountName).toEqual(expect.any(String));
    expect(resolved.accountName.length).toBeGreaterThan(0);
    const bad = await failure(mutate('vendor', vendorsApi.endpoints.resolveBankAccount.initiate({ bankCode: TEST_BANK, accountNumber: '12' })));
    expect(bad.status).toBe(422);
  });

  it('vendor onboarding: apply with a verified payout account, admin approves', async () => {
    as('vendor');
    const none: any = await store.dispatch(vendorsApi.endpoints.getMyVendor.initiate(undefined, fresh));
    expect(none.error?.status).toBe(404);

    const applied = await mutate<any>('vendor', vendorsApi.endpoints.applyAsVendor.initiate({
      businessName: 'E2E Live Kitchen', description: 'Cooked fresh for the live e2e suite',
      categories: ['Rice & Rice Meals'], phone: '08012345678', state: 'Lagos', lga: 'Ikeja', address: '1 Allen Avenue',
      openingHours: { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], open: '00:00', close: '23:59' },
      payout: { bankCode: TEST_BANK, accountNumber: TEST_ACCOUNT },
    }));
    vendorId = applied._id;
    expect(applied).toMatchObject({ status: 'pending', payoutAccount: { bankName: 'Access Bank', accountNumberMasked: '******0031' } });
    expect(JSON.stringify(applied)).not.toContain(TEST_ACCOUNT);

    expect((await failure(mutate('vendor', adminApi.endpoints.reviewVendor.initiate({ id: vendorId, status: 'approved' })))).status).toBe(403);
    expect((await mutate<any>('admin', adminApi.endpoints.reviewVendor.initiate({ id: vendorId, status: 'approved' }))).status).toBe('approved');
    expect((await query<any>('vendor', userApi.endpoints.getUserProfile.initiate(undefined, fresh))).role).toBe('vendor');

    productId = (await control('/seed-product', {
      name: 'E2E Live Jollof', description: 'Smoky party jollof for the live suite', category: 'Rice & Rice Meals',
      price: 1500, stock: 20, prepTimeMinutes: 30, minOrderQty: 1, seller: env.users.vendor.id, vendor: vendorId,
    })).id;
    const listing = await query<any[]>(null, vendorsApi.endpoints.getVendorProducts.initiate(vendorId, fresh));
    expect(listing.map((p) => p._id)).toEqual([productId]);
  });

  it('payment methods offer bank transfer', async () => {
    const methods = await query<any[]>('buyer', paymentsApi.endpoints.getPaymentMethods.initiate(undefined, fresh));
    expect(methods.filter((m) => m.enabled).map((m) => m.provider)).toEqual(['pandascrow']);
  });

  it('happy path: real virtual account, verified payment, vendor works it, buyer confirms, payout is attempted', async () => {
    const order = await placeOrder(2);
    expect(order).toMatchObject({ status: 'awaiting_payment', currency: 'NGN' });
    const total = order.totals.total;
    expect(order.totals.subtotal).toBe(3000);

    const pay = await startPayment(order._id);
    expect(pay).toMatchObject({ provider: 'pandascrow', amount: total, currency: 'NGN' });
    expect(pay.reference).toMatch(/^DVA_/); // issued by Pandascrow, not by us
    expect(pay.virtualAccount.accountNumber).toMatch(/^\d{10}$/);
    expect(pay.virtualAccount.bankName).toBeTruthy();
    // Opening the payment again re-uses the same account instead of minting another.
    expect((await startPayment(order._id)).virtualAccount.accountNumber).toBe(pay.virtualAccount.accountNumber);

    // Polling asks Pandascrow (confirm-payment); nothing has been transferred, so still pending.
    const pending = await query<any>('buyer', paymentsApi.endpoints.getPaymentStatus.initiate(pay.reference, fresh));
    expect(pending).toMatchObject({ status: 'pending', orderStatus: 'awaiting_payment' });
    expect((await control('/payment', { reference: pay.reference })).confirmCheckedAt).toBeTruthy();
    expect((await failure(query('stranger', paymentsApi.endpoints.getPaymentStatus.initiate(pay.reference, fresh)))).status).toBe(404);

    // An underpayment does not pay the order.
    expect((await control('/deposit', { reference: pay.reference, amount: total - 100 })).status).toBe(200);
    expect((await query<any>('buyer', paymentsApi.endpoints.getPaymentStatus.initiate(pay.reference, fresh))).status).toBe('pending');

    expect((await control('/deposit', { reference: pay.reference, amount: total })).status).toBe(200);
    const paid = await query<any>('buyer', paymentsApi.endpoints.getPaymentStatus.initiate(pay.reference, fresh));
    expect(paid).toMatchObject({ status: 'success', orderStatus: 'paid', orderId: order._id });

    for (const action of ['preparing', 'ready', 'delivered'] as const) {
      const next = await mutate<any>('vendor', ordersApi.endpoints.advanceFoodOrder.initiate({ orderId: order._id, action }));
      expect(next.status).toBe(action);
    }
    const done = await mutate<any>('buyer', ordersApi.endpoints.confirmFiatDelivery.initiate({ orderId: order._id }));
    expect(done.status).toBe('completed');

    // The vendor payout is a real sandbox transfer. Report what Pandascrow did with it.
    const after = await control('/order', { orderId: order._id });
    console.info('[live] vendor payout after completion:', JSON.stringify(after.payout));
    expect(after.payout.attempts).toBeGreaterThanOrEqual(1);
    expect(['sent', 'processing', 'failed']).toContain(after.payout.status);
    // Accepted by Pandascrow: it handed back its own transfer reference.
    if (after.payout.status !== 'failed') expect(after.payout.transactionRef).toMatch(/^PS_/);
  });

  it('decline: buyer gets a refund to a Pandascrow-verified account', async () => {
    const order = await placeOrder();
    const pay = await startPayment(order._id);
    await control('/deposit', { reference: pay.reference, amount: pay.amount });
    const rejected = await mutate<any>('vendor', ordersApi.endpoints.advanceFoodOrder.initiate({ orderId: order._id, action: 'reject', reason: 'Out of rice' }));
    expect(rejected).toMatchObject({ status: 'rejected', refund: { status: 'awaiting_account', amount: pay.amount } });

    const bad = await failure(mutate('buyer', ordersApi.endpoints.submitRefundAccount.initiate({ orderId: order._id, bankCode: TEST_BANK, accountNumber: '12' })));
    expect(bad.status).toBe(422);
    const after = await mutate<any>('buyer', ordersApi.endpoints.submitRefundAccount.initiate({ orderId: order._id, bankCode: TEST_BANK, accountNumber: TEST_ACCOUNT }));
    console.info('[live] buyer refund after account submitted:', JSON.stringify(after.refund));
    expect(['sent', 'processing', 'failed']).toContain(after.refund.status);
  });

  it('access: strangers cannot read orders, food orders stay out of the marketplace', async () => {
    const order = await placeOrder();
    expect((await failure(query('stranger', ordersApi.endpoints.getOrderById.initiate(order._id, fresh)))).status).toBe(404);
    const res = await fetch(`${env.api}/orders?type=buyer`, { headers: { Authorization: `Bearer ${env.users.buyer.token}` } });
    expect((await res.json()).data.orders).toEqual([]);
  });
});
