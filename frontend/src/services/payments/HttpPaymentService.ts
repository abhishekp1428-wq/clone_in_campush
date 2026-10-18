import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { PlanId } from "@/types";
import type {
  Checkout,
  CheckoutResult,
  PaymentService,
  Subscription,
} from "./PaymentService";

type Schemas = components["schemas"];

const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

function toSubscription(dto: Schemas["SubscriptionOut"]): Subscription {
  return {
    active: dto.active,
    planId: dto.planId ?? null,
    planName: dto.planName ?? null,
    status: dto.status ?? null,
    validUntil: time(dto.validUntil),
    cancelAtPeriodEnd: dto.cancelAtPeriodEnd,
  };
}

export class HttpPaymentService implements PaymentService {
  async startCheckout(planId: PlanId, idempotencyKey?: string): Promise<Checkout> {
    const body: Schemas["CheckoutIn"] = {
      planId,
      // The server returns the same order for a repeated key, so a student who
      // taps twice, or retries after a dropped connection, is not charged for
      // two periods.
      idempotencyKey: idempotencyKey ?? null,
    };
    const dto = await api.post<Schemas["CheckoutOut"]>("/v1/payments/checkout", body);
    return {
      keyId: dto.keyId,
      orderId: dto.orderId ?? null,
      subscriptionId: dto.subscriptionId ?? null,
      amount: dto.amount,
      currency: dto.currency,
      planId: dto.planId,
      name: dto.name,
    };
  }

  async confirm(result: CheckoutResult): Promise<Subscription> {
    const body: Schemas["VerifyPaymentIn"] = {
      paymentId: result.paymentId,
      signature: result.signature,
      orderId: result.orderId ?? null,
      subscriptionId: result.subscriptionId ?? null,
    };
    // Not retried blindly: the server grants the entitlement here, and a repeat
    // after a success would ask it to grant again. The caller re-reads
    // `current()` instead if the answer never arrives.
    const dto = await api.post<Schemas["VerifyPaymentOut"]>("/v1/payments/verify", body);
    return {
      active: dto.success,
      planId: dto.planId,
      planName: null,
      status: dto.status,
      validUntil: Date.parse(dto.validUntil),
      cancelAtPeriodEnd: false,
    };
  }

  async current(signal?: AbortSignal): Promise<Subscription> {
    const dto = await api.get<Schemas["SubscriptionOut"]>("/v1/payments/subscription", { signal });
    return toSubscription(dto);
  }

  async cancel(): Promise<Subscription> {
    await api.post<Schemas["CancelSubscriptionOut"]>("/v1/payments/subscription/cancel");
    // The server decides what "cancelled" leaves the student holding until the
    // period ends, so the new state is read back rather than assumed.
    return this.current();
  }
}
