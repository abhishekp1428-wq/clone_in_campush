import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { PlanId } from "@/types";
import type {
  Checkout,
  OrderStatus,
  PaymentRecord,
  PaymentService,
  Refund,
  Subscription,
  SwapPack,
} from "./PaymentService";

type Schemas = components["schemas"];

const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

function toRefund(dto: Schemas["RefundOut"] | null | undefined): Refund | null {
  if (!dto) return null;
  return {
    status: dto.status,
    amount: dto.amount,
    currency: dto.currency,
    createdAt: Date.parse(dto.createdAt),
    processedAt: time(dto.processedAt),
  };
}

export class HttpPaymentService implements PaymentService {
  async startCheckout(planId: PlanId, idempotencyKey: string): Promise<Checkout> {
    return this.#open({ planId }, idempotencyKey);
  }

  async startPackCheckout(packId: string, idempotencyKey: string): Promise<Checkout> {
    return this.#open({ packId }, idempotencyKey);
  }

  async #open(wanted: { planId?: PlanId; packId?: string }, idempotencyKey: string) {
    // The same key gets the same order back, so a retry after a dropped
    // connection never makes a second one.
    const body: Schemas["CheckoutIn"] = { ...wanted, idempotencyKey };
    const dto = await api.post<Schemas["CheckoutOut"]>("/v1/payments/checkout", body, {
      idempotencyKey,
      retries: 2,
    });
    return {
      orderId: dto.orderId,
      payUrl: dto.payUrl,
      expiresAt: Date.parse(dto.expiresAt),
      name: dto.name,
      amount: dto.amount,
      currency: dto.currency,
      planId: dto.planId ?? null,
      packId: dto.packId ?? null,
    };
  }

  async orderStatus(orderId: string, signal?: AbortSignal): Promise<OrderStatus> {
    const dto = await api.get<Schemas["OrderStatusOut"]>(
      `/v1/payments/orders/${encodeURIComponent(orderId)}`,
      { signal },
    );
    return {
      orderId: dto.orderId,
      state: dto.state,
      failureCode: dto.failureCode ?? null,
      refundedBecause: dto.refundedBecause ?? null,
      name: dto.name,
      planId: dto.planId ?? null,
      packId: dto.packId ?? null,
      amount: dto.amount,
      currency: dto.currency,
      paidAt: time(dto.paidAt),
      validUntil: time(dto.validUntil),
      swapsAdded: dto.swapsAdded ?? null,
    };
  }

  async history(signal?: AbortSignal): Promise<PaymentRecord[]> {
    const dto = await api.get<Schemas["PaymentRecordOut"][]>("/v1/payments/history", { signal });
    return dto.map((line) => ({
      orderId: line.orderId,
      name: line.name,
      state: line.state,
      amount: line.amount,
      currency: line.currency,
      createdAt: Date.parse(line.createdAt),
      paidAt: time(line.paidAt),
      paymentId: line.paymentId ?? null,
      refund: toRefund(line.refund),
    }));
  }

  async sendReceipt(orderId: string): Promise<void> {
    await api.post<undefined>(`/v1/payments/orders/${encodeURIComponent(orderId)}/receipt`);
  }

  async swapPacks(signal?: AbortSignal): Promise<SwapPack[]> {
    const dto = await api.get<Schemas["SwapPackOut"][]>("/v1/payments/swap-packs", { signal });
    return dto.map((pack) => ({
      id: pack.id,
      name: pack.name,
      swaps: pack.swaps,
      pricePaise: pack.pricePaise,
      currency: pack.currency,
    }));
  }

  async current(signal?: AbortSignal): Promise<Subscription> {
    const dto = await api.get<Schemas["SubscriptionOut"]>("/v1/payments/subscription", { signal });
    return {
      active: dto.active,
      planId: dto.planId ?? null,
      planName: dto.planName ?? null,
      validUntil: time(dto.validUntil),
    };
  }
}
