import { notFound } from "next/navigation";
import { getOrder, getReplacementOrder, listEvents } from "@/lib/orders/repo";
import { listProducts, orderableProducts } from "@/lib/cms/repo";
import OrderDetail from "@/components/admin/OrderDetail";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const [events, replacementOrder, originalOrder, cmsProducts] = await Promise.all([
    listEvents(id),
    getReplacementOrder(id),
    order.replacesOrderId ? getOrder(order.replacesOrderId) : null,
    listProducts(),
  ]);

  return (
    <OrderDetail
      order={order}
      events={events}
      replacementOrder={replacementOrder}
      originalOrder={originalOrder}
      products={orderableProducts(cmsProducts)}
    />
  );
}
