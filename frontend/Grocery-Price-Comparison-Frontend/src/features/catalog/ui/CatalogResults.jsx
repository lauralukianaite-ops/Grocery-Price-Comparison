import { PackageSearch } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import { Card, CardContent } from "../../../components/ui/card";
import { useDiscountChecks } from "../model/useDiscountChecks";
import DiscountCheckNotice from "./DiscountCheckNotice";
import ProductCard from "./ProductCard";
import ProductGridSkeleton from "./ProductGridSkeleton";

export default function CatalogResults({
  items,
  hasSearchOrFilters,
  isLoading,
  error,
  onRetry,
  onClearSearchAndFilters,
  renderProductActions,
}) {
  const checks = useDiscountChecks(error || isLoading ? [] : items, { includeGenuine: true });

  if (isLoading) {
    return <ProductGridSkeleton />;
  }

  if (error) {
    return (
      <Alert className="py-4">
        <PackageSearch aria-hidden="true" />
        <AlertTitle>Could not load products</AlertTitle>
        <AlertDescription>Please try again to load current store prices.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <>
      <DiscountCheckNotice checks={checks} />
      {items.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              discountCheck={checks.getCheck(product.id)}
              actions={renderProductActions?.(product)}
            />
          ))}
        </div>
      ) : (
        <Card className="border-dashed py-16 text-center">
          <CardContent>
            <PackageSearch className="mx-auto size-10 text-muted-foreground" />
            <h2 className="mt-4 text-lg font-semibold">No products found</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Try another search, choose different stores, or widen your price range.
            </p>
            {hasSearchOrFilters && (
              <Button className="mt-5" variant="outline" onClick={onClearSearchAndFilters}>
                Clear search and filters
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
