export default function CatalogHeader() {
  return (
    <div className="flex flex-col gap-6 border-b border-border pb-8 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
          All products
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
          Browse groceries and compare their latest available prices across
          participating stores.
        </p>
      </div>
    </div>
  );
}
