import PriceReportIndicator from "../../price-reports/ui/PriceReportIndicator";

export default function OfferPriceReports({ product, offer }) {
  if (!offer) return null;

  return (
    <PriceReportIndicator
      itemId={product.id}
      itemName={product.name}
      storeId={offer.storeId}
      storeName={offer.storeName}
      unitPrice={offer.cost}
      priceReportCount={offer.priceReportCount}
    />
  );
}
